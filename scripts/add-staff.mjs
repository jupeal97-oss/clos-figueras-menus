// Autoriza a una persona en el portal. Uso: npm run staff:add -- correo@ejemplo.com
// Envía una invitación para que esa persona cree su propia contraseña.
import { createClient } from "@supabase/supabase-js";

const email = process.argv[2]?.trim().toLowerCase();
const { SUPABASE_URL, SUPABASE_SECRET_KEY, STAFF_URL } = process.env;
if (!email?.includes("@") || !SUPABASE_URL || !SUPABASE_SECRET_KEY || !STAFF_URL) {
  console.error("Uso: npm run staff:add -- correo@ejemplo.com  (con .env.admin completado)");
  process.exit(1);
}
const db = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

let { data: { user }, error } = await db.auth.admin.inviteUserByEmail(email, { redirectTo: STAFF_URL });
const invited = !error;
if (error?.code === "email_exists") {
  for (let page = 1; !user; page++) {
    const result = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (result.error) throw result.error;
    user = result.data.users.find((item) => item.email === email);
    if (result.data.users.length < 200) break;
  }
} else if (error) throw error;
if (!user) throw new Error("No se ha encontrado la cuenta.");

const { error: staffError } = await db.from("staff").upsert({ user_id: user.id, email, active: true });
if (staffError) throw staffError;
console.log(invited ? `Autorizado. Se ha enviado una invitación a ${email}.`
  : `Autorizado. ${email} ya tenía cuenta: puede usar «He olvidado mi contraseña» si no la recuerda.`);
