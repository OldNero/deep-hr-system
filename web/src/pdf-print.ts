// The forms the company prints are Word documents. Converting them with Word
// keeps the owner's own padding, fonts and margins, but a browser cannot feed a
// PDF to its print dialog, so each page is rendered here and printed as a
// full-page image: the printed sheet is the original form, not a re-drawn one.
import type { PDFDocumentProxy } from 'pdfjs-dist';
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

// PDF pages are measured in points (A4 is 595x842), so 3.5 is about 250 dpi.
const PRINT_SCALE = 3.5;

export async function renderPdfForPrint(data: ArrayBuffer): Promise<string[]> {
  return renderPdfPages(data, PRINT_SCALE);
}

/** Rasterise every page; the scale is in PDF points, so 1.5 is about 108 dpi. */
export async function renderPdfPages(data: ArrayBuffer, scale: number): Promise<string[]> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;
  const pdf: PDFDocumentProxy = await pdfjs.getDocument({ data }).promise;
  const images: string[] = [];
  try {
    for (let number = 1; number <= pdf.numPages; number += 1) {
      const page = await pdf.getPage(number);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('The browser cannot draw the document');
      await page.render({ canvasContext: context, viewport } as Parameters<typeof page.render>[0]).promise;
      images.push(canvas.toDataURL('image/png'));
    }
  } finally {
    await pdf.destroy();
  }
  return images;
}

export function printMarkup(images: string[], title: string): string {
  const safeTitle = title.replace(/[&<>]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[character] || ''));
  const pages = images.map(source => `<div class="sheet"><img src="${source}" alt=""></div>`).join('');
  return '<!doctype html><html><head><meta charset="utf-8"><title>' + safeTitle + '</title><style>'
    + '@page{size:A4;margin:0}'
    + 'html,body{margin:0;padding:0;background:#fff}'
    + '.sheet{height:296mm;display:flex;align-items:center;justify-content:center;overflow:hidden;break-after:page;page-break-after:always}'
    + '.sheet:last-child{break-after:auto;page-break-after:auto}'
    + '.sheet img{display:block;max-width:210mm;max-height:296mm;width:auto;height:auto}'
    + '</style></head><body>' + pages + '</body></html>';
}
