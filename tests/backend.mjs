// Pruebas de permisos, validación y publicación contra un Supabase LOCAL recién iniciado.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { PDFDocument } from "pdf-lib";

const { SUPABASE_URL: URL_, SUPABASE_PUBLISHABLE_KEY: KEY, SUPABASE_SECRET_KEY: SECRET } = process.env;
assert.match(URL_, /127\.0\.0\.1|localhost/, "Estas pruebas modifican datos: solo se ejecutan en local.");
const opts = { auth: { persistSession: false } };
const root = createClient(URL_, SECRET, opts);
const anon = createClient(URL_, KEY, opts);
const staff = createClient(URL_, KEY, opts);
const outsider = createClient(URL_, KEY, opts);
const password = randomBytes(12).toString("hex");

async function account(client, email) {
  const { data, error } = await root.auth.admin.createUser({ email, password, email_confirm: true });
  assert.ifError(error);
  assert.ifError((await client.auth.signInWithPassword({ email, password })).error);
  return data.user.id;
}
const tag = Date.now();
const staffId = await account(staff, `personal-${tag}@example.com`);
const outsiderId = await account(outsider, `ajeno-${tag}@example.com`);
assert.ifError((await root.from("staff").insert({ user_id: staffId, email: `personal-${tag}@example.com` })).error);

const pdf = async (pages, padding = 0) => {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage();
  if (padding) await doc.attach(randomBytes(padding), "relleno.bin");
  return Buffer.from(await doc.save());
};
async function publish(client, uid, bytes, menu = "clos", lang = "es") {
  const draft = `drafts/${uid}/${crypto.randomUUID()}.pdf`;
  const up = await client.storage.from("menus").upload(draft, bytes, { contentType: "application/pdf" });
  if (up.error) return { stage: "upload", message: up.error.message };
  const res = await client.functions.invoke("staff-publish", { body: { draft, menu, lang, fileName: "prueba.pdf" } });
  return res.error ? { stage: "publish", status: res.error.context.status, ...(await res.error.context.json()) } : { ok: res.data.id };
}
const view = (lang = "es", menu = "clos", headers = {}) => fetch(`${URL_}/functions/v1/menu-pdf/${lang}/${menu}`, { headers });
const body = async (res) => Buffer.from(await res.arrayBuffer());
const all = async () => {
  const out = {};
  for (const l of ["ca", "es", "en"]) for (const m of ["clos", "pairing", "carte", "calcotada"]) {
    const r = await view(l, m); out[`${l}-${m}`] = `${r.status}:${r.headers.get("etag")}`; await r.arrayBuffer();
  }
  return out;
};

let passed = 0, failed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log(`✓ ${name}`); }
  catch (e) { failed++; console.log(`✗ ${name}\n  ${e.message}`); }
}

const v1 = readFileSync("originals/pdf/es-clos.pdf"), v2 = await pdf(2);
let first, second;

await test("el registro público está cerrado", async () => {
  assert.ok((await anon.auth.signUp({ email: `x${tag}@example.com`, password })).error);
});
await test("publicar un PDF original y servir exactamente sus bytes", async () => {
  first = (await publish(staff, staffId, v1)).ok; assert.ok(first);
  const res = await view();
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "application/pdf");
  assert.equal(res.headers.get("cache-control"), "no-cache");
  assert.ok((await body(res)).equals(v1));
});
await test("sustituirlo cambia la misma URL y solo ese documento", async () => {
  const before = await all();
  const etag = (await view()).headers.get("etag");
  assert.equal((await view("es", "clos", { "If-None-Match": etag })).status, 304);
  second = (await publish(staff, staffId, v2)).ok; assert.ok(second);
  const res = await view("es", "clos", { "If-None-Match": etag });
  assert.equal(res.status, 200);
  assert.ok((await body(res)).equals(v2));
  const after = await all();
  assert.deepEqual(Object.keys(after).filter((k) => after[k] !== before[k]), ["es-clos"]);
});
await test("rechaza archivos falsos, truncados y demasiado grandes sin tocar lo publicado", async () => {
  const cut = Buffer.concat([v1.subarray(0, 40000), Buffer.from("\n%%EOF")]);
  for (const bad of [Buffer.from("<html>no soy un pdf</html>"), Buffer.from("%PDF-1.7\nbasura\n%%EOF"), v1.subarray(0, 40000), cut])
    assert.equal((await publish(staff, staffId, bad)).error, "invalid_pdf");
  assert.equal((await publish(staff, staffId, await pdf(1, 21 * 1024 * 1024))).stage, "upload");
  assert.ok((await body(await view())).equals(v2));
});
await test("acepta un PDF cercano al límite (19 MB)", async () => {
  const big = await pdf(1, 19 * 1024 * 1024);
  const start = performance.now();
  const result = await publish(staff, staffId, big, "carte", "en");
  assert.ok(result.ok, JSON.stringify(result));
  console.log(`  ${(big.length / 1048576).toFixed(1)} MB en ${Math.round(performance.now() - start)} ms`);
  assert.equal((await body(await view("en", "carte"))).length, big.length);
});
await test("no quedan borradores tras publicar o fallar", async () => {
  assert.equal((await staff.storage.from("menus").list(`drafts/${staffId}`)).data.length, 0);
});
await test("restaurar una versión anterior", async () => {
  assert.ifError((await staff.rpc("restore_version", { p_version: first })).error);
  assert.ok((await body(await view())).equals(v1));
});
await test("eliminar retira el PDF, conserva el historial y permite recuperarlo", async () => {
  assert.ifError((await staff.rpc("unpublish_document", { p_menu: "clos", p_lang: "es" })).error);
  assert.equal((await view()).status, 404);
  const { data } = await staff.from("document_versions").select("id").in("id", [first, second]);
  assert.equal(data.length, 2);
  assert.ifError((await staff.rpc("restore_version", { p_version: first })).error);
  assert.equal((await view()).status, 200);
});
await test("los cuatro estados se aplican también al enlace directo", async () => {
  for (const [status, code, listed] of [["available", 200, true], ["seasonal", 200, true], ["unavailable", 404, true], ["hidden", 404, false]]) {
    assert.ifError((await staff.rpc("set_menu_status", { p_menu: "clos", p_status: status })).error);
    assert.equal((await view()).status, code, status);
    const { data } = await anon.rpc("get_public_menus");
    const menu = data.find((m) => m.id === "clos");
    assert.equal(Boolean(menu), listed, status);
    if (status === "unavailable") assert.deepEqual(menu.documents, {});
  }
  const { data } = await staff.from("menus").select("active_status").eq("id", "clos").single();
  assert.equal(data.active_status, "seasonal");
  assert.ifError((await staff.rpc("set_menu_status", { p_menu: "clos", p_status: "available" })).error);
});

const { data: secret } = await root.from("document_versions").select("storage_path").eq("id", second).single();
for (const [who, client, uid] of [["visitante", anon, outsiderId], ["cuenta sin autorizar", outsider, outsiderId]]) {
  await test(`${who}: no lee tablas, versiones ni archivos privados`, async () => {
    for (const table of ["menus", "documents", "document_versions", "staff", "languages"]) {
      const { data, error } = await client.from(table).select("*");
      assert.ok(error || data.length === 0, table);
    }
    assert.ok((await client.storage.from("menus").download(secret.storage_path)).error);
    assert.ok((await client.storage.from("menus").createSignedUrl(secret.storage_path, 60)).error);
    const list = await client.storage.from("menus").list("versions/clos/es");
    assert.ok(list.error || list.data.length === 0);
    assert.equal((await fetch(`${URL_}/storage/v1/object/public/menus/${secret.storage_path}`)).ok, false);
    assert.ok((await client.rpc("get_public_pdf", { p_menu: "clos", p_lang: "es" })).error);
  });
  await test(`${who}: no puede escribir por ninguna vía`, async () => {
    assert.ok((await client.rpc("set_menu_status", { p_menu: "clos", p_status: "hidden" })).error);
    assert.ok((await client.rpc("unpublish_document", { p_menu: "clos", p_lang: "es" })).error);
    assert.ok((await client.rpc("restore_version", { p_version: second })).error);
    assert.ok((await client.rpc("publish_version", { p_user: staffId, p_id: crypto.randomUUID(), p_menu: "clos", p_lang: "es", p_path: "x", p_file_name: "x", p_size: 1, p_pages: 1 })).error);
    assert.ok((await client.from("staff").insert({ user_id: uid, email: "x" })).error);
    assert.ok((await client.from("menus").update({ status: "hidden" }).eq("id", "clos").select()).error);
    assert.equal((await publish(client, uid, v2)).stage, "upload");
    const direct = await client.functions.invoke("staff-publish", { body: { draft: `drafts/${uid}/${crypto.randomUUID()}.pdf`, menu: "clos", lang: "es", fileName: "x" } });
    assert.ok([401, 403].includes(direct.error?.context.status));
    await client.storage.from("menus").remove([secret.storage_path]);
    assert.ifError((await root.storage.from("menus").download(secret.storage_path)).error);
    assert.ok((await body(await view())).equals(v1));
  });
}
await test("personal: no puede escribir tablas ni versiones saltándose la validación", async () => {
  assert.ok((await staff.from("documents").update({ current_version_id: null }).eq("menu_id", "clos").select()).error);
  assert.ok((await staff.storage.from("menus").upload("versions/clos/es/x.pdf", v2, { contentType: "application/pdf" })).error);
  assert.ok((await staff.storage.from("menus").upload(`drafts/${outsiderId}/x.pdf`, v2, { contentType: "application/pdf" })).error);
  await staff.storage.from("menus").remove([secret.storage_path]);
  assert.ifError((await root.storage.from("menus").download(secret.storage_path)).error);
});
await test("personal desactivado: pierde el acceso con la sesión abierta", async () => {
  await root.from("staff").update({ active: false }).eq("user_id", staffId);
  assert.ok((await staff.rpc("set_menu_status", { p_menu: "clos", p_status: "hidden" })).error);
  assert.equal((await staff.from("document_versions").select("id")).data.length, 0);
  assert.equal((await publish(staff, staffId, v2)).stage, "upload");
});

console.log(`\n${passed} correctas, ${failed} fallidas`);
process.exit(failed ? 1 : 0);
