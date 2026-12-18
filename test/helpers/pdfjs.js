// Loads the same pdf.js the app ships with, for use in Node.
import { fileURLToPath } from 'node:url';
const vendor = new URL('../../app/vendor/pdfjs/', import.meta.url);
const pdfjs = await import(new URL('pdf.min.mjs', vendor));
pdfjs.GlobalWorkerOptions.workerSrc = fileURLToPath(new URL('pdf.worker.min.mjs', vendor));
export default pdfjs;
export const cMapUrl = fileURLToPath(new URL('cmaps/', vendor));
