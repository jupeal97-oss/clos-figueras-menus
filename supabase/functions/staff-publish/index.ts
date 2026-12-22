// Valida en el servidor un borrador ya subido y lo publica. Si algo falla, la versión
// publicada no cambia.
import { PDFDocument } from "npm:pdf-lib@1.17.1";
import { admin, BUCKET, cors, json } from "../_shared/common.ts";

const MAX_BYTES = 20 * 1024 * 1024;
const MENUS = ["clos", "pairing", "carte", "calcotada"];
const LANGS = ["ca", "es", "en"];
const db = admin();

/** Devuelve el número de páginas o null si el contenido no es un PDF legible. */
async function countPages(bytes: Uint8Array): Promise<number | null> {
  const text = (part: Uint8Array) => new TextDecoder("latin1").decode(part);
  if (!text(bytes.subarray(0, 1024)).includes("%PDF-")) return null;
  if (!text(bytes.subarray(-2048)).includes("%%EOF")) return null;
  try {
    const pdf = await PDFDocument.load(bytes, { updateMetadata: false, parseSpeed: Infinity });
    return pdf.getPageCount() || null;
  } catch {
    return null; // Dañado o protegido con contraseña.
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });

  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return json(401, { error: "not_authorized" });
  const { data: { user } } = await db.auth.getUser(token);
  if (!user) return json(401, { error: "not_authorized" });
  const { data: member } = await db.from("staff").select("user_id")
    .eq("user_id", user.id).eq("active", true).maybeSingle();
  if (!member) return json(403, { error: "not_authorized" });

  const body = await req.json().catch(() => null);
  const { draft, menu, lang, fileName } = body ?? {};
  if (
    !MENUS.includes(menu) || !LANGS.includes(lang) || typeof fileName !== "string" ||
    typeof draft !== "string" || !new RegExp(`^drafts/${user.id}/[0-9a-f-]{36}\\.pdf$`).test(draft)
  ) return json(400, { error: "bad_request" });

  const bucket = db.storage.from(BUCKET);
  try {
    const file = await bucket.download(draft);
    if (file.error) return json(400, { error: "draft_not_found" });
    if (file.data.size > MAX_BYTES) return json(413, { error: "too_large" });

    const bytes = new Uint8Array(await file.data.arrayBuffer());
    const pages = await countPages(bytes);
    if (!pages) return json(422, { error: "invalid_pdf" });

    // Se guardan los mismos bytes validados, con un nombre nuevo que nunca se sobrescribe.
    const id = crypto.randomUUID();
    const path = `versions/${menu}/${lang}/${id}.pdf`;
    const saved = await bucket.upload(path, bytes, { contentType: "application/pdf", upsert: false });
    if (saved.error) throw saved.error;

    const { error } = await db.rpc("publish_version", {
      p_user: user.id, p_id: id, p_menu: menu, p_lang: lang, p_path: path,
      p_file_name: fileName.trim().slice(0, 200) || "menu.pdf", p_size: bytes.length, p_pages: pages,
    });
    if (error) {
      await bucket.remove([path]);
      throw error;
    }
    return json(200, { id });
  } catch (error) {
    console.error(error);
    return json(500, { error: "publish_failed" });
  } finally {
    await bucket.remove([draft]);
  }
});
