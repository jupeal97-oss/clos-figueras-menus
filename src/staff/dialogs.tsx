import { useEffect, useRef, useState, type ReactNode } from "react";
import { LANG_NAMES, type Lang, type MenuId } from "../content";
import { pageUrl } from "../lib/api";
import PdfViewer from "../lib/PdfViewer";
import { downloadVersion, loadVersions, publish, restore, saveAs, unpublish, type Version } from "./client";
import { formatDate, menuTitle, type Notice } from "./Panel";

type Target = { menu: MenuId; lang: Lang; onClose: (result?: Notice) => void };
const label = (menu: MenuId, lang: Lang) => `${menuTitle(menu)} · ${LANG_NAMES[lang]}`;

const formatSize = (bytes: number) => bytes < 1024 * 1024
  ? `${Math.ceil(bytes / 1024)} KB`
  : `${(bytes / 1024 / 1024).toLocaleString("es-ES", { maximumFractionDigits: 1 })} MB`;

function Dialog({ title, onClose, locked, children }: { title: string; onClose: () => void; locked?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog ref={ref} aria-label={title} onCancel={(event) => { event.preventDefault(); if (!locked) onClose(); }}>
      <h2>{title}</h2>
      {children}
    </dialog>
  );
}

const Preview = ({ source, title }: { source: Blob; title: string }) => (
  <PdfViewer source={source} title={title} pageLabel="página" loading="Cargando vista previa…"
    error="No se ha podido mostrar la vista previa de este archivo." />
);

/** Ejecuta una operación y mantiene el diálogo abierto con el mensaje si falla. */
function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try { await action(); }
    catch (reason) { setError((reason as Error).message); setBusy(false); }
  };
  return { busy, run, error: error && <div className="notice error" role="alert">{error}</div> };
}

export function PublishDialog({ menu, lang, file, onClose }: Target & { file: File }) {
  const { busy, run, error } = useAction();
  const name = label(menu, lang);
  return (
    <Dialog title="Revisa antes de publicar" onClose={() => onClose()} locked={busy}>
      <p><strong>{name}</strong><br />{file.name} · {formatSize(file.size)}</p>
      <Preview source={file} title={name} />
      {error}
      <div className="dialog-actions">
        <button className="button" disabled={busy} onClick={() => void run(async () => {
          await publish(menu, lang, file);
          onClose({ text: `${name}: «${file.name}» ya está publicado en la web.` });
        })}>{busy ? "Publicando…" : "Guardar y publicar"}</button>
        <button className="button secondary" disabled={busy} onClick={() => onClose()}>Cancelar</button>
      </div>
    </Dialog>
  );
}

export function DeleteDialog({ menu, lang, onClose }: Target) {
  const { busy, run, error } = useAction();
  const name = label(menu, lang);
  return (
    <Dialog title="¿Eliminar este documento?" onClose={() => onClose()} locked={busy}>
      <p>Vas a retirar de la web el PDF de <strong>{menuTitle(menu)}</strong> en <strong>{LANG_NAMES[lang]}</strong>.
        Los clientes verán que todavía no está disponible. Los demás menús e idiomas no cambian.</p>
      <p>Podrás recuperarlo desde el historial.</p>
      {error}
      <div className="dialog-actions">
        <button className="button danger" disabled={busy} onClick={() => void run(async () => {
          await unpublish(menu, lang);
          onClose({ text: `${name}: documento eliminado de la web.` });
        })}>Eliminar documento</button>
        <button className="button secondary" disabled={busy} onClick={() => onClose()}>Cancelar</button>
      </div>
    </Dialog>
  );
}

export function PreviewDialog({ version, onClose }: { version: Version; onClose: () => void }) {
  const name = label(version.menu_id, version.lang);
  return (
    <Dialog title="Vista previa" onClose={onClose}>
      <p><strong>{name}</strong><br />{version.file_name}</p>
      <StoredPreview version={version} />
      <div className="dialog-actions"><button className="button secondary" onClick={onClose}>Cerrar</button></div>
    </Dialog>
  );
}

function StoredPreview({ version }: { version: Version }) {
  const [blob, setBlob] = useState<Blob>();
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    setBlob(undefined);
    setError("");
    downloadVersion(version).then((data) => current && setBlob(data), (reason) => current && setError(reason.message));
    return () => { current = false; };
  }, [version]);
  if (error) return <div className="notice error" role="alert">{error}</div>;
  return blob ? <Preview source={blob} title={version.file_name} /> : <p role="status">Cargando vista previa…</p>;
}

export function HistoryDialog({ menu, lang, currentId, onClose }: Target & { currentId?: string }) {
  const [versions, setVersions] = useState<Version[]>();
  const [shown, setShown] = useState<Version>();
  const { busy, run, error } = useAction();
  const load = useRef(run);
  useEffect(() => {
    let current = true;
    loadVersions(menu, lang).then(
      (data) => current && setVersions(data),
      (reason) => void load.current(async () => { throw reason; }),
    );
    return () => { current = false; };
  }, [menu, lang]);
  return (
    <Dialog title="Historial de versiones" onClose={() => onClose()} locked={busy}>
      <p><strong>{label(menu, lang)}</strong></p>
      {error}
      {!versions && !error && <p role="status">Cargando…</p>}
      {versions?.length === 0 && <p>Todavía no se ha publicado ningún documento.</p>}
      <ul className="versions">
        {versions?.map((version) => (
          <li key={version.id}>
            {version.file_name}{version.id === currentId && <span className="pill">Publicado ahora</span>}
            <small>Subido el {formatDate(version.created_at)} por {version.created_by_email} · {version.page_count} pág.</small>
            <div className="row-links">
              <button className="link" aria-expanded={shown?.id === version.id}
                onClick={() => setShown(shown?.id === version.id ? undefined : version)}>Previsualizar</button>
              {version.id !== currentId && <button className="link" disabled={busy} onClick={() => void run(async () => {
                await restore(version.id);
                onClose({ text: `${label(menu, lang)}: se ha restaurado «${version.file_name}» y ya está en la web.` });
              })}>Restaurar y publicar</button>}
            </div>
            {shown?.id === version.id && <StoredPreview version={version} />}
          </li>
        ))}
      </ul>
      <div className="dialog-actions"><button className="button secondary" disabled={busy} onClick={() => onClose()}>Cerrar</button></div>
    </Dialog>
  );
}

export function LinkDialog({ menu, lang, onClose }: Target) {
  const url = pageUrl(menu, lang);
  const [qr, setQr] = useState("");
  useEffect(() => {
    void import("qrcode").then(({ toDataURL }) => toDataURL(url, { width: 1024, margin: 4 })).then(setQr);
  }, [url]);
  return (
    <Dialog title="Enlace y código QR" onClose={() => onClose()}>
      <p><strong>{label(menu, lang)}</strong><br /><a href={url} target="_blank" rel="noopener">{url}</a></p>
      <p>Es un enlace permanente: puedes cambiar el PDF sin volver a imprimir el QR.</p>
      {qr && <img className="qr" src={qr} alt={`Código QR de ${label(menu, lang)}`} />}
      <div className="dialog-actions">
        <button className="button" disabled={!qr} onClick={() => saveAs(qr, `qr-${lang}-${menu}.png`)}>Descargar QR</button>
        <button className="button secondary" onClick={() => onClose()}>Cerrar</button>
      </div>
    </Dialog>
  );
}
