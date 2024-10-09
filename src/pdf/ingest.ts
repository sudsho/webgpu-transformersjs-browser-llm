// PDF text extraction via pdf.js. Runs entirely in the browser: the file
// bytes are read from a File / ArrayBuffer, decoded page by page, and no
// network round trip happens. We deliberately do not use pdf.js's built-in
// worker URL from a CDN; the app copies the worker into public/ and loads it
// from same-origin.

import * as pdfjs from 'pdfjs-dist';

// Vite handles ?url imports as static assets. For test env we allow an
// override so the worker path can be stubbed.
let workerConfigured = false;

export function configurePdfWorker(url: string): void {
  pdfjs.GlobalWorkerOptions.workerSrc = url;
  workerConfigured = true;
}

export interface PageText {
  page: number;
  text: string;
}

export interface IngestedPdf {
  fileName: string;
  numPages: number;
  pages: PageText[];
}

export async function extractPdf(file: File): Promise<IngestedPdf> {
  if (!workerConfigured) {
    // Best-effort default. In production the app calls configurePdfWorker.
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url,
    ).toString();
  }
  const buf = await file.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data: buf });
  const doc = await loadingTask.promise;
  const pages: PageText[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const text = joinTextItems(content.items);
    pages.push({ page: i, text });
  }
  return { fileName: file.name, numPages: doc.numPages, pages };
}

// pdf.js returns a stream of items with x/y coords. A naive join loses
// paragraph structure. We insert a newline whenever the y coord jumps by
// more than a heuristic amount, which recovers most paragraph breaks in
// text-based PDFs. Scanned PDFs need OCR and are out of scope.
export function joinTextItems(items: unknown[]): string {
  let out = '';
  let lastY: number | null = null;
  for (const raw of items) {
    const it = raw as { str?: string; transform?: number[] };
    if (typeof it.str !== 'string') continue;
    const y = it.transform ? it.transform[5] : null;
    if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
      out += '\n';
    } else if (out.length > 0 && !out.endsWith(' ') && !out.endsWith('\n')) {
      out += ' ';
    }
    out += it.str;
    lastY = y;
  }
  return out.trim();
}
