import type { Session } from "@supabase/supabase-js";
import { useEffect, useState, type FormEvent } from "react";
import { arrivedToSetPassword, configured, linkError, supabase } from "./client";
import Panel from "./Panel";

const PORTAL = `${location.origin}/staff`;

export default function StaffApp() {
  const [session, setSession] = useState<Session | null>();
  const [settingPassword, setSettingPassword] = useState(arrivedToSetPassword);
  const [authorized, setAuthorized] = useState<boolean | "error">();
  const userId = session?.user.id;

  useEffect(() => {
    document.title = "Gestión de menús · Clos Figueras";
    document.documentElement.lang = "es";
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === "PASSWORD_RECOVERY") setSettingPassword(true);
      if (event === "SIGNED_OUT") setSettingPassword(false);
      setSession(next);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    setAuthorized(undefined);
    if (!userId) return;
    let current = true;
    void supabase.from("staff").select("active").eq("user_id", userId).maybeSingle()
      .then(({ data, error }) => { if (current) setAuthorized(error ? "error" : Boolean(data?.active)); });
    return () => { current = false; };
  }, [userId]);

  let content;
  if (!configured) content = <p className="notice error">Falta configurar la conexión con Supabase. Consulta el README.</p>;
  else if (session === undefined) content = <p role="status">Cargando…</p>;
  else if (!session) content = <Login />;
  else if (settingPassword) content = <NewPassword done={() => setSettingPassword(false)} />;
  else if (authorized === undefined) content = <p role="status">Comprobando permisos…</p>;
  else if (authorized === "error") content = <p className="notice error" role="alert">No se han podido comprobar tus permisos. Recarga la página.</p>;
  else if (!authorized) content = <p className="notice error" role="alert">La cuenta {session.user.email} no tiene acceso al portal. Contacta con la persona responsable.</p>;
  else content = <Panel />;

  return (
    <>
      <header>
        <a className="brand" href="/staff" aria-label="Gestión de menús, inicio">
          <img src="/brand/clos-figueras-logo.png" alt="Clos Figueras" width="224" height="48" />
        </a>
        {session && <button className="link" onClick={() => void supabase.auth.signOut({ scope: "local" })}>Cerrar sesión</button>}
      </header>
      <main className="admin">
        <div className="eyebrow">Portal del personal</div>
        <h1>Gestión de menús</h1>
        {content}
      </main>
    </>
  );
}

function Login() {
  const [mode, setMode] = useState<"login" | "forgot">("login");
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(
    linkError ? { text: "El enlace ha caducado o ya se ha utilizado. Solicita uno nuevo.", error: true } : null,
  );
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email")).trim();
    setBusy(true);
    setMessage(null);
    if (mode === "login") {
      const { error } = await supabase.auth.signInWithPassword({ email, password: String(form.get("password")) });
      if (error) setMessage({
        text: error.code === "invalid_credentials" ? "El correo o la contraseña no son correctos."
          : "No se ha podido iniciar sesión. Vuelve a intentarlo en unos minutos.",
        error: true,
      });
    } else {
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: PORTAL });
      setMessage(error
        ? { text: "No se ha podido enviar el correo. Vuelve a intentarlo más tarde.", error: true }
        : { text: "Si la cuenta existe, recibirás un correo con un enlace para crear una contraseña nueva." });
    }
    setBusy(false);
  }

  return (
    <form className="auth-form" onSubmit={submit}>
      {message && <div className={message.error ? "notice error" : "notice"} role="alert">{message.text}</div>}
      <label>Correo<input name="email" type="email" autoComplete="username" required /></label>
      {mode === "login" && <label>Contraseña<input name="password" type="password" autoComplete="current-password" required /></label>}
      <button className="button" disabled={busy}>{mode === "login" ? "Iniciar sesión" : "Enviar enlace de recuperación"}</button>
      <button type="button" className="link" onClick={() => { setMode(mode === "login" ? "forgot" : "login"); setMessage(null); }}>
        {mode === "login" ? "He olvidado mi contraseña" : "Volver al inicio de sesión"}
      </button>
    </form>
  );
}

function NewPassword({ done }: { done: () => void }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (form.get("password") !== form.get("repeat")) return setError("Las contraseñas no coinciden.");
    setBusy(true);
    const result = await supabase.auth.updateUser({ password: String(form.get("password")) });
    setBusy(false);
    if (!result.error) return done();
    setError(result.error.code === "same_password" ? "La contraseña nueva debe ser distinta de la anterior."
      : result.error.code === "weak_password" ? "La contraseña no es lo bastante segura."
      : "No se ha podido guardar la contraseña. Solicita un enlace nuevo.");
  }

  return (
    <form className="auth-form" onSubmit={submit}>
      <p>Crea tu contraseña para acceder al portal.</p>
      {error && <div className="notice error" role="alert">{error}</div>}
      <label>Contraseña nueva (mínimo 10 caracteres)
        <input name="password" type="password" autoComplete="new-password" minLength={10} required /></label>
      <label>Repite la contraseña
        <input name="repeat" type="password" autoComplete="new-password" minLength={10} required /></label>
      <button className="button" disabled={busy}>Guardar contraseña</button>
    </form>
  );
}
