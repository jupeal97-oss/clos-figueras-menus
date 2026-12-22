// Recorrido completo en navegador contra un Supabase LOCAL vacío (npx supabase db reset).
// Requiere Playwright instalado y la web en marcha en SITE.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { PDFDocument, StandardFonts } from "pdf-lib";

const { chromium, devices } = createRequire(import.meta.url)("playwright");
const env = process.env, { SITE, MAILPIT_URL } = env;
assert.match(env.SUPABASE_URL, /127\.0\.0\.1/);
const run = (script, extra) => promisify(execFile)("node", [script, ...extra.args ?? []], { env: { ...env, ...extra.env } });
const out = join(tmpdir(), "clos-e2e"); mkdirSync(out, { recursive: true });
const shots = env.SHOTS ?? out; mkdirSync(shots, { recursive: true });
const email = `admin-${Date.now()}@example.com`, password = randomBytes(9).toString("hex");
const LANGS = ["ca", "es", "en"], MENUS = ["clos", "pairing", "carte", "calcotada"];

const doc = await PDFDocument.create();
doc.addPage().drawText("PDF DE PRUEBA", { x: 60, y: 700, size: 40, font: await doc.embedFont(StandardFonts.Helvetica) });
const NEW = join(out, "menu-nuevo.pdf"); writeFileSync(NEW, await doc.save());
const FAKE = join(out, "falso.pdf"); writeFileSync(FAKE, "esto no es un pdf");
const BROKEN = join(out, "roto.pdf"); writeFileSync(BROKEN, "%PDF-1.7\nroto\n%%EOF");
const BIG = join(out, "grande.pdf"); writeFileSync(BIG, Buffer.concat([Buffer.from("%PDF-1.7\n"), randomBytes(21 * 1024 * 1024)]));

const browser = await chromium.launch();
const staff = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true })).newPage();
const phone = await (await browser.newContext({ ...devices["iPhone 13"], defaultBrowserType: undefined })).newPage();
const desk = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
const errors = [];
for (const p of [staff, phone, desk]) { p.setDefaultTimeout(12000); p.on("pageerror", (e) => errors.push(e.message)); }

let passed = 0, failed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log(`✓ ${name}`); }
  catch (e) { failed++; console.log(`✗ ${name}\n  ${e.message.slice(0, 600)}`); await staff.screenshot({ path: `${shots}/fallo-${failed}.png` }); }
}
const mailLink = async (to) => {
  for (let i = 0; i < 20; i++) {
    const { messages } = await (await fetch(`${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`)).json();
    if (messages.length) {
      const mail = await (await fetch(`${MAILPIT_URL}/api/v1/message/${messages[0].ID}`)).json();
      await fetch(`${MAILPIT_URL}/api/v1/messages`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ IDs: [messages[0].ID] }) });
      return mail.HTML.match(/href="([^"]+verify[^"]+)"/)[1].replaceAll("&amp;", "&");
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error("No ha llegado el correo");
};
const row = (id) => staff.locator(`[data-doc="${id}"]`);
const pick = (id, file) => row(id).locator("input[type=file]").setInputFiles(file);
const button = (name) => staff.getByRole("button", { name });
const notice = (text) => staff.locator(".notice", { hasText: text }).waitFor();
const go = async (page, hash) => { await page.goto("about:blank"); await page.goto(`${SITE}/${hash}`); };
const etag = async (l, m) => { const r = await fetch(`${env.SUPABASE_URL}/functions/v1/menu-pdf/${l}/${m}`); await r.arrayBuffer(); return `${r.status} ${r.headers.get("etag")}`; };
const allTags = async () => Object.fromEntries(await Promise.all(LANGS.flatMap((l) => MENUS.map(async (m) => [`${l}-${m}`, await etag(l, m)]))));

await test("primer administrador: invitación, contraseña propia y acceso", async () => {
  await run("scripts/add-staff.mjs", { args: [email] });
  await staff.goto(await mailLink(email));
  await staff.getByLabel(/Contraseña nueva/).fill(password);
  await staff.getByLabel(/Repite/).fill(password);
  await button("Guardar contraseña").click();
  await staff.getByRole("heading", { name: "Menú calçotada" }).waitFor();
  assert.equal(await staff.locator(".pill.off").count(), 12);
});
await test("documentos pendientes: aviso traducido y sin enlace roto", async () => {
  for (const [l, text] of [["ca", "encara no està disponible"], ["es", "todavía no está disponible"], ["en", "not available yet"]]) {
    await go(phone, `#${l}/clos`);
    await phone.locator(".pending", { hasText: text }).waitFor();
    assert.equal(await phone.locator('a[href*="menu-pdf"]').count(), 0);
  }
});
await test("importación de los 12 PDF originales", async () => {
  const { stdout } = await run("scripts/import-pdfs.mjs", { env: { STAFF_EMAIL: email, STAFF_PASSWORD: password } });
  assert.equal(stdout.match(/publicado/g).length, 12);
  await staff.reload();
  await row("es-clos").getByText("Publicado").waitFor();
  assert.equal(await staff.locator(".pill:not(.off)").count(), 12);
});
await test("12 combinaciones: ruta directa, título, visor, PDF correcto y reservas", async () => {
  const seen = new Set();
  await Promise.all(LANGS.map(async (l) => {
    const page = await (await browser.newContext({ ...devices["iPhone 13"], defaultBrowserType: undefined })).newPage();
    for (const m of MENUS) {
      await go(page, `#${l}/${m}`);
      await page.locator("canvas.menu-page").first().waitFor();
      const h1 = await page.locator("h1").textContent();
      assert.equal(await page.title(), `Clos Figueras · ${h1}`);
      assert.equal(await page.locator("html").getAttribute("lang"), l);
      const pdf = page.locator('a[href*="menu-pdf"]');
      assert.equal(await pdf.getAttribute("target"), "_blank");
      const bytes = Buffer.from(await (await fetch(await pdf.getAttribute("href"))).arrayBuffer());
      assert.ok(bytes.equals(readFileSync(`originals/pdf/${l}-${m}.pdf`)), `${l}-${m}`);
      const [wa, mail] = await page.locator(".actions a").evaluateAll((a) => a.map((x) => x.href));
      const text = new URL(wa).searchParams.get("text");
      assert.ok(wa.startsWith("https://wa.me/34671491081?text="));
      assert.equal(text.split("\n").length, 7);
      assert.ok(text.includes(`: ${h1}\n`));
      const m2 = new URL(mail);
      assert.equal(m2.pathname, "closfigueras@gmail.com");
      assert.equal(m2.searchParams.get("body").replaceAll("\r\n", "\n"), text);
      assert.match(m2.searchParams.get("subject"), / · Clos Figueras$/);
      if (l === "es" && m === "pairing") assert.equal(text, "¡Hola! Quisiera consultar disponibilidad para reservar una mesa.\n\nMenú: Menú maridaje\nFecha:\nHora:\nPersonas:\nNombre:");
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(overflow <= 0, "desborda en horizontal");
      seen.add(`${l}-${m}`);
    }
  }));
  assert.equal(seen.size, 12);
});
await test("navegación: teclado, tarjetas, volver, atrás/adelante e Idiomas", async () => {
  await desk.goto(`${SITE}/`);
  assert.equal(await desk.title(), "Clos Figueras · Menús");
  assert.equal(await desk.locator('a[href*="staff"]').count(), 0);
  await desk.getByRole("link", { name: "Español" }).focus();
  await desk.keyboard.press("Enter");
  const cards = desk.locator(".choice");
  await cards.first().waitFor();
  assert.deepEqual(await cards.locator("strong").allTextContents(), ["Menú Clos Figueras", "Menú maridaje", "Carta", "Menú calçotada"]);
  assert.equal(await cards.nth(3).locator(".season").textContent(), "Disponible en temporada de calçots");
  await cards.nth(1).focus(); await desk.keyboard.press("Enter");
  await desk.waitForURL(/#es\/pairing$/);
  await desk.goBack(); await desk.waitForFunction(() => document.querySelector("h1").textContent === "¿Qué te apetece?");
  await desk.goForward(); await desk.waitForFunction(() => document.title === "Clos Figueras · Menú maridaje");
  await desk.locator(".back").click(); await desk.waitForURL(/#es$/);
  await desk.locator(".language").click();
  await desk.getByText("Benvinguts.").waitFor();
});
await test("capturas de portada, listado y detalle", async () => {
  for (const [name, w, h] of [["d", 1280, 900], ["t", 820, 1180], ["m", 390, 844]]) {
    const p = await browser.newPage({ viewport: { width: w, height: h } });
    for (const r of ["", "#es", "#es/clos", "#es/calcotada"]) {
      await go(p, r); await p.waitForLoadState("networkidle");
      if (r === "#es") await p.locator(".choice").first().waitFor();
      if (r.includes("/")) await p.locator("canvas").first().waitFor();
      await p.screenshot({ path: `${shots}/${name}${r.replace(/\W/g, "_")}.png`, fullPage: true });
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}${r} desborda`);
      console.log("  ", name, r, await p.evaluate(() => JSON.stringify(Object.fromEntries(["header", ".brand img", "main", "h1", ".choice, .language-grid a", ".arrow", "footer", ".eyebrow"].map((s) => { const e = document.querySelector(s)?.getBoundingClientRect(); return [s, e && [e.x, e.y, e.width, e.height].map(Math.round).join()]; })))));
    }
    await p.close();
  }
});
const before = await allTags();
await test("cancelar la subida no publica nada", async () => {
  await pick("es-clos", NEW);
  await staff.locator("dialog canvas").waitFor();
  assert.match(await staff.locator("dialog").textContent(), /Menú Clos Figueras · Español.*menu-nuevo\.pdf/s);
  await staff.screenshot({ path: `${shots}/staff-publicar.png` });
  await button("Cancelar").click();
  assert.deepEqual(await allTags(), before);
});
await test("archivos no válidos o demasiado grandes: error claro y versión previa intacta", async () => {
  await pick("es-clos", FAKE); await notice("no es un PDF");
  await pick("es-clos", BIG); await notice("20 MB");
  await pick("es-clos", BROKEN); await button("Guardar y publicar").click(); await notice("no es un PDF válido");
  await button("Cancelar").click();
  assert.deepEqual(await allTags(), before);
});
await test("publicar arrastrando: otra sesión ve el cambio en la misma URL y solo cambia ese documento", async () => {
  await go(phone, "#es/clos"); await phone.locator("canvas").waitFor();
  const b64 = readFileSync(NEW).toString("base64");
  const dt = await staff.evaluateHandle((data) => {
    const t = new DataTransfer();
    t.items.add(new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], "menu-nuevo.pdf", { type: "application/pdf" }));
    return t;
  }, b64);
  await row("es-clos").dispatchEvent("drop", { dataTransfer: dt });
  await button("Guardar y publicar").click();
  await notice("ya está publicado");
  await row("es-clos").getByText("menu-nuevo.pdf").waitFor();
  assert.ok((await row("es-clos").textContent()).includes(email));
  await phone.reload(); await phone.locator("canvas").waitFor();
  const res = await phone.evaluate(async (u) => (await (await fetch(u)).arrayBuffer()).byteLength, await phone.locator('a[href*="menu-pdf"]').getAttribute("href"));
  assert.equal(res, readFileSync(NEW).length);
  const after = await allTags();
  assert.deepEqual(Object.keys(after).filter((k) => after[k] !== before[k]), ["es-clos"]);
});
await test("historial y restauración de la versión anterior", async () => {
  await row("es-clos").getByRole("button", { name: "Historial" }).click();
  assert.equal(await staff.locator(".versions li").count().then(async () => { await staff.locator(".versions li").nth(1).waitFor(); return staff.locator(".versions li").count(); }), 2);
  await staff.screenshot({ path: `${shots}/staff-historial.png` });
  await button("Restaurar y publicar").click();
  await notice("se ha restaurado");
  assert.deepEqual(await allTags(), before);
});
await test("previsualizar, descargar y QR", async () => {
  await row("ca-pairing").getByRole("button", { name: "Previsualizar" }).click();
  await staff.locator("dialog canvas").waitFor(); await button("Cerrar").last().click();
  const [file] = await Promise.all([staff.waitForEvent("download"), row("ca-pairing").getByRole("button", { name: "Descargar" }).click()]);
  assert.ok(readFileSync(await file.path()).equals(readFileSync("originals/pdf/ca-pairing.pdf")));
  await row("ca-pairing").getByRole("button", { name: "Enlace y QR" }).click();
  await staff.getByRole("link", { name: `${SITE}/#ca/pairing` }).waitFor();
  const [qr] = await Promise.all([staff.waitForEvent("download"), button("Descargar QR").click()]);
  assert.equal(qr.suggestedFilename(), "qr-ca-pairing.png");
  await qr.saveAs(`${shots}/qr-ca-pairing.png`);
  await staff.locator("dialog").getByRole("button", { name: "Cerrar" }).click();
});
await test("eliminar pide confirmación con menú e idioma; se puede cancelar", async () => {
  const del = () => row("en-pairing").getByRole("button", { name: "Eliminar" }).click();
  await del();
  const text = await staff.locator("dialog").textContent();
  assert.ok(text.includes("Menú maridaje") && text.includes("English"));
  await button("Cancelar").click();
  assert.deepEqual(await allTags(), before);
  await del(); await button("Eliminar documento").click(); await notice("eliminado");
  await row("en-pairing").getByText("Pendiente").waitFor();
  const after = await allTags();
  assert.deepEqual(Object.keys(after).filter((k) => after[k] !== before[k]), ["en-pairing"]);
  await row("en-pairing").getByRole("button", { name: "Historial" }).click();
  await button("Restaurar y publicar").click(); await notice("se ha restaurado");
});
await test("cuatro estados en los tres idiomas y en los enlaces directos", async () => {
  const select = staff.getByLabel("Disponibilidad de Menú calçotada");
  for (const [status, label] of [["unavailable", "No disponible"], ["hidden", "Oculto"], ["available", "Disponible"], ["seasonal", "Disponible en temporada"]]) {
    await select.selectOption(status); await notice(`«${label}»`);
    for (const l of LANGS) {
      await go(desk, `#${l}`); await desk.locator(".choice").first().waitFor();
      assert.equal(await desk.locator(".choice").count(), status === "hidden" ? 3 : 4);
      assert.equal(await desk.locator(".choice .season").count(), ["unavailable", "seasonal"].includes(status) ? 1 : 0);
      await go(desk, `#${l}/calcotada`);
      const open = ["available", "seasonal"].includes(status);
      await desk.locator(open ? "canvas" : ".pending").first().waitFor();
      assert.equal(await desk.locator('a[href*="menu-pdf"]').count(), open ? 1 : 0);
      assert.ok((await etag(l, "calcotada")).startsWith(open ? "200" : "404"));
    }
  }
});
await test("el interruptor «Activo» recupera el estado anterior", async () => {
  const section = staff.locator(".admin-menu", { hasText: "Menú calçotada" }), box = section.getByRole("checkbox");
  await box.click(); await notice("«No disponible»");
  await staff.waitForFunction(() => !document.querySelectorAll(".availability input")[3].checked);
  await box.click(); await notice("«Disponible en temporada»");
});
await test("si falla la conexión, la web avisa y no inventa contenido", async () => {
  const p = await browser.newPage(); await p.route("**/rest/v1/**", (r) => r.abort());
  await go(p, "#en/clos"); await p.getByText("could not be loaded").waitFor();
  await p.close();
});
await test("persistencia, cierre de sesión y recuperación de contraseña", async () => {
  await staff.evaluate(() => scrollTo(0, 0));
  await staff.reload(); await row("es-clos").getByText("Publicado").waitFor();
  await staff.screenshot({ path: `${shots}/staff.png`, fullPage: true });
  await staff.setViewportSize({ width: 390, height: 844 });
  assert.ok(await staff.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await staff.screenshot({ path: `${shots}/staff-m.png` });
  await button("Cerrar sesión").click();
  await staff.getByLabel("Correo").fill(email); await staff.getByLabel("Contraseña").fill("incorrecta-123");
  await button("Iniciar sesión").click(); await notice("no son correctos");
  await button("He olvidado mi contraseña").click();
  await staff.getByLabel("Correo").fill(email); await button("Enviar enlace").click(); await notice("recibirás un correo");
  await staff.goto(await mailLink(email));
  await staff.getByLabel(/Contraseña nueva/).fill(password + "X"); await staff.getByLabel(/Repite/).fill(password + "X");
  await button("Guardar contraseña").click(); await row("es-clos").waitFor();
  await button("Cerrar sesión").click();
  await staff.getByLabel("Correo").fill(email); await staff.getByLabel("Contraseña").fill(password + "X");
  await button("Iniciar sesión").click(); await row("es-clos").waitFor();
});
await test("sin errores de JavaScript", async () => assert.deepEqual(errors, []));

await browser.close();
console.log(`\n${passed} correctas, ${failed} fallidas`);
process.exit(failed ? 1 : 0);
