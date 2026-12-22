// Copia los recursos que pdf.js necesita para fuentes no incrustadas e imágenes JPEG 2000.
import { cpSync } from "node:fs";
for (const dir of ["cmaps", "standard_fonts", "wasm", "iccs"]) {
  cpSync(`node_modules/pdfjs-dist/${dir}`, `public/pdfjs/${dir}`, { recursive: true });
}
