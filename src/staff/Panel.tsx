import { useCallback, useEffect, useState, type DragEvent } from "react";
import { LANG_NAMES, LANGS, TEXTS, type Lang, type MenuId, type MenuStatus } from "../content";
import { checkFile, downloadVersion, loadPanel, saveAs, setStatus, type Doc, type Menu, type Version } from "./client";
import { DeleteDialog, HistoryDialog, LinkDialog, PreviewDialog, PublishDialog } from "./dialogs";

export const menuTitle = (menu: MenuId) => TEXTS.es.titles[menu];
export const formatDate = (date: string) =>
  new Date(date).toLocaleString("es-ES", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Madrid" });

const STATUS: Record<MenuStatus, [string, string]> = {
  available: ["Disponible", "Los clientes pueden consultar los PDF publicados."],
  seasonal: ["Disponible en temporada", "Se muestra el aviso de temporada y los PDF se pueden consultar."],
  unavailable: ["No disponible", "La tarjeta sigue visible con un aviso, pero el PDF no se puede abrir."],
  hidden: ["Oculto", "La tarjeta no aparece y el PDF no se puede abrir."],
};

type Open =
  | { kind: "publish"; menu: MenuId; lang: Lang; file: File }
  | { kind: "delete" | "history" | "link"; menu: MenuId; lang: Lang }
  | { kind: "preview"; version: Version };
export type Notice = { text: string; error?: boolean };

export default function Panel() {
  const [data, setData] = useState<{ menus: Menu[]; docs: Doc[] }>();
  const [notice, setNotice] = useState<Notice>();
  const [open, setOpen] = useState<Open>();

  const reload = useCallback(async () => {
    try { setData(await loadPanel()); }
    catch (error) { setNotice({ text: (error as Error).message, error: true }); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  const finish = (result?: Notice) => {
    setOpen(undefined);
    if (result) { setNotice(result); void reload(); }
  };

  async function choose(menu: MenuId, lang: Lang, file: File) {
    setNotice(undefined);
    const problem = await checkFile(file);
    if (problem) setNotice({ text: `${file.name}: ${problem}`, error: true });
    else setOpen({ kind: "publish", menu, lang, file });
  }

  async function changeStatus(menu: MenuId, status: MenuStatus) {
    try {
      await setStatus(menu, status);
      finish({ text: `${menuTitle(menu)}: ahora está en «${STATUS[status][0]}» en los tres idiomas.` });
    } catch (error) {
      finish({ text: (error as Error).message, error: true });
    }
  }

  async function download(version: Version) {
    try {
      const url = URL.createObjectURL(await downloadVersion(version));
      saveAs(url, version.file_name);
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      setNotice({ text: (error as Error).message, error: true });
    }
  }

  return (
    <>
      <p>Los cambios se publican en la web al momento. Los enlaces y los códigos QR no cambian.</p>
      <div aria-live="polite" className="notice-area">
        {notice && <div className={notice.error ? "notice error" : "notice"}>{notice.text}</div>}
      </div>
      {!data && !notice && <p role="status">Cargando…</p>}
      {data?.menus.map((menu) => (
        <section key={menu.id} className="admin-menu" aria-labelledby={`menu-${menu.id}`}>
          <div className="admin-menu-head">
            <h2 id={`menu-${menu.id}`}>{menuTitle(menu.id)}</h2>
            <div className="availability">
              <label>
                <input type="checkbox" checked={menu.status === "available" || menu.status === "seasonal"}
                  onChange={(event) => void changeStatus(menu.id, event.target.checked ? menu.active_status : "unavailable")} />
                Activo
              </label>
              <select aria-label={`Disponibilidad de ${menuTitle(menu.id)}`} value={menu.status}
                onChange={(event) => void changeStatus(menu.id, event.target.value as MenuStatus)}>
                {Object.entries(STATUS).map(([value, [label]]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
          </div>
          <p>{STATUS[menu.status][1]}</p>
          {LANGS.map((lang) => {
            const doc = data.docs.find((item) => item.menu_id === menu.id && item.lang === lang)!;
            return <DocumentRow key={lang} doc={doc} onFile={(file) => void choose(menu.id, lang, file)}
              onOpen={setOpen} onDownload={download} />;
          })}
        </section>
      ))}
      {open?.kind === "publish" && <PublishDialog {...open} onClose={finish} />}
      {open?.kind === "delete" && <DeleteDialog {...open} onClose={finish} />}
      {open?.kind === "history" && <HistoryDialog {...open} onClose={finish}
        currentId={data?.docs.find((d) => d.menu_id === open.menu && d.lang === open.lang)?.current?.id} />}
      {open?.kind === "link" && <LinkDialog {...open} onClose={finish} />}
      {open?.kind === "preview" && <PreviewDialog version={open.version} onClose={finish} />}
    </>
  );
}

function DocumentRow({ doc, onFile, onOpen, onDownload }: {
  doc: Doc; onFile: (file: File) => void; onOpen: (open: Open) => void; onDownload: (version: Version) => void;
}) {
  const [drag, setDrag] = useState(false);
  const { current, menu_id: menu, lang } = doc;
  const name = `${menuTitle(menu)}, ${LANG_NAMES[lang]}`;
  const drop = (event: DragEvent) => {
    event.preventDefault();
    setDrag(false);
    const file = event.dataTransfer.files[0];
    if (file) onFile(file);
  };
  return (
    <div className={drag ? "upload-row drag" : "upload-row"} role="group" aria-label={name} data-doc={`${lang}-${menu}`}
      onDragOver={(event) => { event.preventDefault(); setDrag(true); }}
      onDragLeave={() => setDrag(false)} onDrop={drop}>
      <div className="upload-info">
        <div>
          {LANG_NAMES[lang]}
          <span className={current ? "pill" : "pill off"}>{current ? "Publicado" : "Pendiente"}</span>
          <small>{current ? current.file_name : "Sin documento. Arrastra aquí un PDF o selecciónalo."}</small>
          {doc.updated_at && <small>Actualizado el {formatDate(doc.updated_at)} por {doc.updated_by_email}</small>}
        </div>
        <label className="upload">
          {current ? "Sustituir PDF" : "Subir PDF"}
          <input type="file" accept="application/pdf,.pdf" aria-label={`${current ? "Sustituir" : "Subir"} PDF: ${name}`}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) onFile(file);
            }} />
        </label>
      </div>
      <div className="row-links">
        {current && <button className="link" onClick={() => onOpen({ kind: "preview", version: current })}>Previsualizar</button>}
        {current && <button className="link" onClick={() => onDownload(current)}>Descargar</button>}
        <button className="link" onClick={() => onOpen({ kind: "history", menu, lang })}>Historial</button>
        <button className="link" onClick={() => onOpen({ kind: "link", menu, lang })}>Enlace y QR</button>
        {current && <button className="link danger" onClick={() => onOpen({ kind: "delete", menu, lang })}>Eliminar</button>}
      </div>
    </div>
  );
}
