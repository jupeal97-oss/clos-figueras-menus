import { createClient, FunctionsHttpError } from "@supabase/supabase-js";
import type { Lang, MenuId, MenuStatus } from "../content";
import { SUPABASE_KEY, SUPABASE_URL } from "../lib/api";

// Se lee antes de crear el cliente, que limpia la URL al procesar el enlace del correo.
const params = new URLSearchParams(location.hash.slice(1));
export const arrivedToSetPassword = ["invite", "recovery"].includes(params.get("type") ?? "");
export const linkError = params.has("error");

export const configured = Boolean(SUPABASE_URL && SUPABASE_KEY);
export const supabase = createClient(SUPABASE_URL || "http://sin-configurar.invalid", SUPABASE_KEY || "sin-configurar");

const bucket = supabase.storage.from("menus");
export const MAX_BYTES = 20 * 1024 * 1024;

export type Version = {
  id: string; menu_id: MenuId; lang: Lang; storage_path: string; file_name: string;
  size_bytes: number; page_count: number; created_at: string; created_by_email: string;
};
export type Doc = { menu_id: MenuId; lang: Lang; updated_at: string | null; updated_by_email: string | null; current: Version | null };
export type Menu = { id: MenuId; status: MenuStatus; active_status: MenuStatus; updated_at: string | null; updated_by_email: string | null };

const MESSAGES: Record<string, string> = {
  not_authorized: "Tu sesión ha caducado o tu cuenta no está autorizada. Vuelve a iniciar sesión.",
  invalid_pdf: "El archivo no es un PDF válido, está dañado o tiene contraseña.",
  too_large: "El archivo supera el límite de 20 MB.",
  draft_not_found: "La subida no se ha completado. Vuelve a intentarlo.",
  document_not_found: "Este documento ya no estaba publicado.",
  version_not_found: "No se ha encontrado esa versión.",
};
const explain = (code: string | undefined, fallback: string) =>
  new Error(Object.entries(MESSAGES).find(([key]) => code?.includes(key))?.[1] ?? fallback);

export async function loadPanel(): Promise<{ menus: Menu[]; docs: Doc[] }> {
  const [menus, docs] = await Promise.all([
    supabase.from("menus").select("id,status,active_status,updated_at,updated_by_email").order("position"),
    supabase.from("documents")
      .select("menu_id,lang,updated_at,updated_by_email,current:document_versions!documents_current_version_id_menu_id_lang_fkey(*)"),
  ]);
  if (menus.error || docs.error) {
    console.error(menus.error ?? docs.error);
    throw new Error("No se han podido cargar los datos. Comprueba la conexión.");
  }
  return { menus: menus.data as Menu[], docs: docs.data as unknown as Doc[] };
}

export async function loadVersions(menu: MenuId, lang: Lang): Promise<Version[]> {
  const { data, error } = await supabase.from("document_versions").select("*")
    .eq("menu_id", menu).eq("lang", lang).order("created_at", { ascending: false });
  if (error) throw new Error("No se ha podido cargar el historial.");
  return data as Version[];
}

/** Comprobación rápida en el navegador; la definitiva la hace el servidor al publicar. */
export async function checkFile(file: File): Promise<string | null> {
  if (file.size > MAX_BYTES) return MESSAGES.too_large;
  const start = new TextDecoder("latin1").decode(await file.slice(0, 1024).arrayBuffer());
  return start.includes("%PDF-") ? null : "El archivo seleccionado no es un PDF.";
}

export async function publish(menu: MenuId, lang: Lang, file: File) {
  const failed = "No se ha podido publicar. La versión anterior sigue visible en la web.";
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw explain("not_authorized", failed);
  const draft = `drafts/${session.user.id}/${crypto.randomUUID()}.pdf`;
  const upload = await bucket.upload(draft, file, { contentType: "application/pdf" });
  if (upload.error) {
    console.error(upload.error);
    throw new Error(failed);
  }
  const { error } = await supabase.functions.invoke("staff-publish", { body: { draft, menu, lang, fileName: file.name } });
  if (!error) return;
  console.error(error);
  if (error instanceof FunctionsHttpError) {
    const body = await error.context.json().catch(() => ({}));
    throw explain(body.error, failed);
  }
  // Sin respuesta del servidor no se sabe si llegó a publicarse.
  await bucket.remove([draft]);
  throw new Error("Se ha perdido la conexión al publicar. Comprueba en el panel qué versión aparece antes de repetirlo.");
}

async function call(name: string, args: Record<string, string>, fallback: string) {
  const { error } = await supabase.rpc(name, args);
  if (!error) return;
  console.error(error);
  throw explain(error.message, fallback);
}
export const unpublish = (menu: MenuId, lang: Lang) =>
  call("unpublish_document", { p_menu: menu, p_lang: lang }, "No se ha podido eliminar. El documento sigue publicado.");
export const restore = (version: string) =>
  call("restore_version", { p_version: version }, "No se ha podido restaurar. La versión publicada no ha cambiado.");
export const setStatus = (menu: MenuId, status: MenuStatus) =>
  call("set_menu_status", { p_menu: menu, p_status: status }, "No se ha podido cambiar la disponibilidad.");

export async function downloadVersion(version: Version): Promise<Blob> {
  const { data, error } = await bucket.download(version.storage_path);
  if (error) throw new Error("No se ha podido descargar el archivo.");
  return data;
}

export function saveAs(url: string, name: string) {
  const link = Object.assign(document.createElement("a"), { href: url, download: name });
  link.click();
}
