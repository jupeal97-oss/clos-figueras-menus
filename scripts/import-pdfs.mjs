// Importa PDF por el mismo circuito que el portal (validación en servidor incluida).
// Uso: npm run import:pdfs [-- carpeta]   Archivos: <idioma>-<menú>.pdf (es-clos.pdf…)
// Solo rellena documentos sin versiones previas; no sustituye nada publicado desde el portal.
import { existsSync, readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const folder = process.argv[2] ?? "originals/pdf";
const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, STAFF_EMAIL, STAFF_PASSWORD } = process.env;
if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY || !STAFF_EMAIL || !STAFF_PASSWORD) {
  console.error("Completa .env.admin (URL, clave pública, STAFF_EMAIL y STAFF_PASSWORD).");
  process.exit(1);
}
const db = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
const { data: auth, error } = await db.auth.signInWithPassword({ email: STAFF_EMAIL, password: STAFF_PASSWORD });
if (error) throw error;

let failures = 0;
for (const menu of ["clos", "pairing", "carte", "calcotada"]) for (const lang of ["ca", "es", "en"]) {
  const fileName = `${lang}-${menu}.pdf`;
  const path = `${folder}/${fileName}`;
  if (!existsSync(path)) { console.log(`${fileName}: no existe, queda pendiente`); continue; }
  const existing = await db.from("document_versions").select("id").eq("menu_id", menu).eq("lang", lang).limit(1);
  if (existing.error) throw existing.error;
  if (existing.data.length) { console.log(`${fileName}: ya tiene versiones, se omite`); continue; }

  const draft = `drafts/${auth.user.id}/${crypto.randomUUID()}.pdf`;
  const upload = await db.storage.from("menus").upload(draft, readFileSync(path), { contentType: "application/pdf" });
  const result = upload.error ? upload
    : await db.functions.invoke("staff-publish", { body: { draft, menu, lang, fileName } });
  if (result.error) { failures++; console.error(`${fileName}: ERROR`, await result.error.context?.text?.() ?? result.error.message); }
  else console.log(`${fileName}: publicado`);
}
process.exit(failures ? 1 : 0);
