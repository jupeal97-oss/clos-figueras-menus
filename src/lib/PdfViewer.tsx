import { useEffect, useRef, useState } from "react";

type Props = { source: string | Blob; title: string; pageLabel: string; loading: string; error: string };

/** Dibuja todas las páginas con pdf.js: los móviles no muestran PDF completos dentro de un iframe. */
export default function PdfViewer({ source, title, pageLabel, loading, error }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    const box = container.current!;
    let cancelled = false;
    let destroy = () => {};
    setState("loading");
    box.replaceChildren();

    (async () => {
      const [pdfjs, worker] = await Promise.all([
        import("pdfjs-dist/legacy/build/pdf.mjs"),
        import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url"),
      ]);
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      let data: ArrayBuffer;
      if (typeof source === "string") {
        const response = await fetch(source, { cache: "no-cache" });
        if (!response.ok) throw new Error(`PDF: ${response.status}`);
        data = await response.arrayBuffer();
      } else {
        data = await source.arrayBuffer();
      }
      if (cancelled) return;
      const task = pdfjs.getDocument({
        data,
        cMapUrl: "/pdfjs/cmaps/",
        standardFontDataUrl: "/pdfjs/standard_fonts/",
        wasmUrl: "/pdfjs/wasm/",
        iccUrl: "/pdfjs/iccs/",
      });
      destroy = () => void task.destroy();
      const pdf = await task.promise;
      for (let n = 1; n <= pdf.numPages && !cancelled; n++) {
        const page = await pdf.getPage(n);
        const base = page.getViewport({ scale: 1 });
        // Resolución suficiente para ampliar con los dedos sin perder nitidez.
        const width = Math.min(2000, Math.max(1400, box.clientWidth * devicePixelRatio));
        const viewport = page.getViewport({ scale: width / base.width });
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        canvas.className = "menu-page";
        canvas.setAttribute("role", "img");
        canvas.setAttribute("aria-label", `${title} · ${pageLabel} ${n}/${pdf.numPages}`);
        await page.render({ canvas, viewport }).promise;
        if (cancelled) return;
        box.append(canvas);
        setState("ready");
      }
    })().catch((reason) => {
      if (cancelled) return;
      console.error(reason);
      setState("error");
    });

    return () => {
      cancelled = true;
      destroy();
    };
  }, [source, title, pageLabel]);

  return (
    <div className="viewer" aria-busy={state === "loading"}>
      {state === "loading" && <div className="viewer-loading" role="status">{loading}</div>}
      {state === "error" && <div className="pending" role="alert">{error}</div>}
      <div ref={container} />
    </div>
  );
}
