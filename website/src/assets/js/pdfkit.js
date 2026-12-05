// The two PDF libraries, loaded only on PDF pages.
export const pdfLib = () => import('../vendor/pdf-lib.js');

let viewer;
export async function pdfjs() {
  if (!viewer) {
    viewer = await import('../vendor/pdfjs/pdf.min.mjs');
    viewer.GlobalWorkerOptions.workerSrc = '/assets/vendor/pdfjs/pdf.worker.min.mjs';
  }
  return viewer;
}

export async function openForViewing(file) {
  const lib = await pdfjs();
  return lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), cMapUrl: '/assets/vendor/pdfjs/cmaps/', cMapPacked: true, standardFontDataUrl: '/assets/vendor/pdfjs/standard_fonts/', isEvalSupported: false }).promise;
}

export async function openForEditing(file) {
  const { PDFDocument } = await pdfLib();
  return PDFDocument.load(await file.arrayBuffer());
}

export async function renderPage(doc, number, scale) {
  const page = await doc.getPage(number);
  const viewport = page.getViewport({ scale });
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.ceil(viewport.width), height: Math.ceil(viewport.height) });
  await page.render({ canvasContext: canvas.getContext('2d'), viewport, background: '#fff' }).promise;
  page.cleanup();
  return canvas;
}

// "1-3, 7" into page numbers. Returns null if the text makes no sense.
export function parseRanges(text, count) {
  const pages = new Set();
  for (const part of text.split(',').map(s => s.trim()).filter(Boolean)) {
    const m = part.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!m) return null;
    const a = +m[1], b = +(m[2] ?? m[1]);
    if (a < 1 || b < a || b > count) return null;
    for (let p = a; p <= b; p++) pages.add(p);
  }
  return pages;
}

export function formatRanges(set) {
  const list = [...set].sort((a, b) => a - b), out = [];
  for (let i = 0; i < list.length; i++) {
    let j = i;
    while (list[j + 1] === list[j] + 1) j++;
    out.push(j > i ? `${list[i]}-${list[j]}` : `${list[i]}`);
    i = j;
  }
  return out.join(', ');
}
