// URL pública y permanente de cada PDF: /functions/v1/menu-pdf/<idioma>/<menú>
import { admin, BUCKET, cors, json } from "../_shared/common.ts";

const db = admin();

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "GET" && req.method !== "HEAD") return json(405, { error: "method_not_allowed" });

  const match = new URL(req.url).pathname.match(/\/menu-pdf\/([a-z]+)\/([a-z]+)$/);
  if (!match) return json(404, { error: "not_found" });
  const [, lang, menu] = match;

  const { data, error } = await db.rpc("get_public_pdf", { p_menu: menu, p_lang: lang }).maybeSingle();
  if (error) {
    console.error(error);
    return json(503, { error: "temporarily_unavailable" });
  }
  const doc = data as { version_id: string; storage_path: string } | null;
  if (!doc) return json(404, { error: "not_found" });

  // «no-cache» obliga al navegador a preguntar siempre; si no ha cambiado, responde 304 sin descargar.
  const etag = `"${doc.version_id}"`;
  const headers: Record<string, string> = { ...cors, ETag: etag, "Cache-Control": "no-cache" };
  if (req.headers.get("if-none-match")?.replace(/^W\//, "") === etag) {
    return new Response(null, { status: 304, headers });
  }
  headers["Content-Type"] = "application/pdf";
  headers["Content-Disposition"] = `inline; filename="clos-figueras-${menu}-${lang}.pdf"`;
  headers["X-Content-Type-Options"] = "nosniff";
  if (req.method === "HEAD") return new Response(null, { headers });

  const file = await db.storage.from(BUCKET).download(doc.storage_path);
  if (file.error) {
    console.error(file.error);
    return json(503, { error: "temporarily_unavailable" });
  }
  headers["Content-Length"] = String(file.data.size);
  return new Response(file.data.stream(), { headers });
});
