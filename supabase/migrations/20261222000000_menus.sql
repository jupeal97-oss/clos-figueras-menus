-- Clos Figueras · Menús: esquema, permisos (RLS), funciones y almacenamiento.

create type public.menu_status as enum ('available', 'unavailable', 'seasonal', 'hidden');

create table public.languages (
  code text primary key,
  name text not null,
  position smallint not null
);

create table public.menus (
  id text primary key,
  position smallint not null,
  status public.menu_status not null default 'available',
  -- Estado que se recupera al volver a activar el menú.
  active_status public.menu_status not null default 'available'
    check (active_status in ('available', 'seasonal')),
  updated_at timestamptz,
  updated_by uuid references auth.users (id) on delete set null,
  updated_by_email text
);

-- Personal autorizado. Tener una cuenta en Auth no basta: hace falta una fila activa aquí.
create table public.staff (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Cada PDF publicado alguna vez. Las filas no se modifican ni se borran.
create table public.document_versions (
  id uuid primary key,
  menu_id text not null references public.menus (id),
  lang text not null references public.languages (code),
  storage_path text not null unique,
  file_name text not null,
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 20971520),
  page_count integer not null check (page_count > 0),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  created_by_email text not null,
  unique (id, menu_id, lang)
);
create index on public.document_versions (menu_id, lang, created_at desc);

-- Las 12 posiciones fijas. current_version_id nulo = «Pendiente».
create table public.documents (
  menu_id text not null references public.menus (id),
  lang text not null references public.languages (code),
  current_version_id uuid,
  updated_at timestamptz,
  updated_by uuid references auth.users (id) on delete set null,
  updated_by_email text,
  primary key (menu_id, lang),
  -- Impide que un documento apunte a una versión de otro menú o idioma.
  foreign key (current_version_id, menu_id, lang)
    references public.document_versions (id, menu_id, lang)
);

insert into public.languages values ('ca', 'Català', 1), ('es', 'Español', 2), ('en', 'English', 3);
insert into public.menus (id, position, status, active_status) values
  ('clos', 1, 'available', 'available'),
  ('pairing', 2, 'available', 'available'),
  ('carte', 3, 'available', 'available'),
  ('calcotada', 4, 'seasonal', 'seasonal');
insert into public.documents (menu_id, lang)
  select m.id, l.code from public.menus m cross join public.languages l;

-- ---------------------------------------------------------------- Permisos

create function public.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff where user_id = (select auth.uid()) and active);
$$;

alter table public.languages enable row level security;
alter table public.menus enable row level security;
alter table public.staff enable row level security;
alter table public.document_versions enable row level security;
alter table public.documents enable row level security;

revoke all on public.languages, public.menus, public.staff, public.document_versions, public.documents
  from anon, authenticated;
grant select on public.languages, public.menus, public.staff, public.document_versions, public.documents
  to authenticated;
grant all on public.languages, public.menus, public.staff, public.document_versions, public.documents
  to service_role;

-- Solo lectura y solo para el personal. Toda escritura pasa por las funciones de más abajo.
create policy "personal lee idiomas" on public.languages for select to authenticated using ((select public.is_staff()));
create policy "personal lee menús" on public.menus for select to authenticated using ((select public.is_staff()));
create policy "cada uno lee su ficha" on public.staff for select to authenticated using (user_id = (select auth.uid()));
create policy "personal lee versiones" on public.document_versions for select to authenticated using ((select public.is_staff()));
create policy "personal lee documentos" on public.documents for select to authenticated using ((select public.is_staff()));

-- --------------------------------------------------------- Lectura pública

-- Lo único que ve un visitante: menús no ocultos y qué idiomas tienen PDF consultable.
create function public.get_public_menus() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', m.id,
    'status', m.status,
    'documents', case when m.status in ('available', 'seasonal') then
      coalesce((select jsonb_object_agg(d.lang, d.current_version_id)
                from public.documents d
                where d.menu_id = m.id and d.current_version_id is not null), '{}'::jsonb)
      else '{}'::jsonb end
  ) order by m.position), '[]'::jsonb)
  from public.menus m where m.status <> 'hidden';
$$;

-- Ruta interna del PDF público. Sin filas = no hay acceso. Solo la usa la función menu-pdf.
create function public.get_public_pdf(p_menu text, p_lang text)
returns table (version_id uuid, storage_path text)
language sql stable security definer set search_path = '' as $$
  select v.id, v.storage_path
  from public.documents d
  join public.menus m on m.id = d.menu_id
  join public.document_versions v on v.id = d.current_version_id
  where d.menu_id = p_menu and d.lang = p_lang and m.status in ('available', 'seasonal');
$$;

-- ----------------------------------------------------- Operaciones internas

create function public.staff_email() returns text
language plpgsql stable security definer set search_path = '' as $$
declare v_email text;
begin
  select email into v_email from public.staff where user_id = auth.uid() and active;
  if v_email is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  return v_email;
end $$;

-- Registra la versión y la publica en una sola transacción. Solo la llama staff-publish,
-- después de validar el PDF y guardarlo.
create function public.publish_version(
  p_user uuid, p_id uuid, p_menu text, p_lang text, p_path text,
  p_file_name text, p_size integer, p_pages integer
) returns void
language plpgsql security definer set search_path = '' as $$
declare v_email text;
begin
  select email into v_email from public.staff where user_id = p_user and active;
  if v_email is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  insert into public.document_versions
    (id, menu_id, lang, storage_path, file_name, size_bytes, page_count, created_by, created_by_email)
  values (p_id, p_menu, p_lang, p_path, p_file_name, p_size, p_pages, p_user, v_email);
  update public.documents
    set current_version_id = p_id, updated_at = now(), updated_by = p_user, updated_by_email = v_email
    where menu_id = p_menu and lang = p_lang;
end $$;

-- Retira el PDF de la web. La versión queda en el historial privado.
create function public.unpublish_document(p_menu text, p_lang text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_email text := public.staff_email();
begin
  update public.documents
    set current_version_id = null, updated_at = now(), updated_by = auth.uid(), updated_by_email = v_email
    where menu_id = p_menu and lang = p_lang and current_version_id is not null;
  if not found then
    raise exception 'document_not_found' using errcode = 'P0002';
  end if;
end $$;

create function public.restore_version(p_version uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_email text := public.staff_email();
begin
  update public.documents d
    set current_version_id = v.id, updated_at = now(), updated_by = auth.uid(), updated_by_email = v_email
    from public.document_versions v
    where v.id = p_version and d.menu_id = v.menu_id and d.lang = v.lang;
  if not found then
    raise exception 'version_not_found' using errcode = 'P0002';
  end if;
end $$;

create function public.set_menu_status(p_menu text, p_status public.menu_status) returns void
language plpgsql security definer set search_path = '' as $$
declare v_email text := public.staff_email();
begin
  update public.menus
    set status = p_status,
        active_status = case when p_status in ('available', 'seasonal') then p_status else active_status end,
        updated_at = now(), updated_by = auth.uid(), updated_by_email = v_email
    where id = p_menu;
  if not found then
    raise exception 'menu_not_found' using errcode = 'P0002';
  end if;
end $$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.get_public_menus() to anon, authenticated, service_role;
grant execute on function public.get_public_pdf(text, text) to service_role;
grant execute on function public.publish_version(uuid, uuid, text, text, text, text, integer, integer) to service_role;
grant execute on function public.is_staff() to authenticated;
grant execute on function public.unpublish_document(text, text) to authenticated;
grant execute on function public.restore_version(uuid) to authenticated;
grant execute on function public.set_menu_status(text, public.menu_status) to authenticated;

-- ---------------------------------------------------------- Almacenamiento

-- Bucket privado. drafts/<usuario>/… = subidas sin validar; versions/… = PDF validados.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('menus', 'menus', false, 20971520, array['application/pdf']);

create policy "personal lee los PDF" on storage.objects for select to authenticated
  using (bucket_id = 'menus' and (select public.is_staff()));
create policy "personal sube borradores propios" on storage.objects for insert to authenticated
  with check (bucket_id = 'menus' and (select public.is_staff())
    and (storage.foldername(name))[1] = 'drafts'
    and (storage.foldername(name))[2] = (select auth.uid())::text);
create policy "personal borra borradores propios" on storage.objects for delete to authenticated
  using (bucket_id = 'menus' and (select public.is_staff())
    and (storage.foldername(name))[1] = 'drafts'
    and (storage.foldername(name))[2] = (select auth.uid())::text);
