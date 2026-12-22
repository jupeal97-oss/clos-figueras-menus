import type { Lang, MenuId, MenuStatus } from "../content";

export const SUPABASE_URL: string = import.meta.env.VITE_SUPABASE_URL ?? "";
export const SUPABASE_KEY: string = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "";
export const SITE_URL: string = (import.meta.env.VITE_PUBLIC_SITE_URL || location.origin).replace(/\/$/, "");

/** `documents` contiene la versión publicada por idioma; un idioma ausente está pendiente. */
export type PublicMenu = { id: MenuId; status: Exclude<MenuStatus, "hidden">; documents: Partial<Record<Lang, string>> };

export async function fetchPublicMenus(): Promise<PublicMenu[]> {
  if (!SUPABASE_URL || !SUPABASE_KEY) throw new Error("Falta configurar Supabase (véase README).");
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/get_public_menus`, {
    headers: { apikey: SUPABASE_KEY },
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`get_public_menus: ${response.status}`);
  return response.json();
}

/** URL permanente: no depende del nombre del archivo ni de la versión. */
export const pdfUrl = (menu: MenuId, lang: Lang) => `${SUPABASE_URL}/functions/v1/menu-pdf/${lang}/${menu}`;
export const pageUrl = (menu: MenuId, lang: Lang) => `${SITE_URL}/#${lang}/${menu}`;
