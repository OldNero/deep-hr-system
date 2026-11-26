import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fail } from './security.mjs';

const PDF_FORMAT = 17; // wdFormatPDF

// These failures are about the operator's environment rather than a bug, so the
// interface may show the sentence instead of a generic "request failed".
function exposedFail(message) { throw Object.assign(new Error(message), { status: 503, expose: true }); }

/** Finds an executable on PATH without asking a shell to interpolate anything. */
export function which(command, { env = process.env, exists = existsSync, delimiter = path.delimiter, extensions = null } = {}) {
  const directories = String(env.PATH || env.Path || '').split(delimiter).filter(Boolean);
  const suffixes = extensions || (process.platform === 'win32' ? String(env.PATHEXT || '.EXE;.CMD;.BAT').split(';') : ['']);
  for (const directory of directories) {
    for (const suffix of suffixes) {
      const candidate = path.join(directory, command + suffix);
      if (exists(candidate)) return candidate;
    }
  }
  return null;
}

/**
 * Which engine can turn the owner's .docx into a PDF here? Microsoft Word is
 * reachable only through COM on Windows; elsewhere LibreOffice does the same job
 * and keeps the layout, so the printed sheet stays the owner's own form.
 */
export function resolvePdfEngine({ platform = process.platform, env = process.env, exists = existsSync } = {}) {
  const configured = String(env.SOFFICE_PATH || '').trim();
  const office = configured
    ? (exists(configured) ? configured : null)
    : (which('soffice', { env, exists }) || which('libreoffice', { env, exists }));
  const word = platform === 'win32';
  return { word, office, engine: word ? 'word' : office ? 'libreoffice' : null };
}

function runCommand(command, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { windowsHide: true });
    let output = '';
    child.stdout.on('data', chunk => { output += chunk; });
    child.stderr.on('data', chunk => { output += chunk; });
    const timer = setTimeout(() => {
      child.kill();
      reject(Object.assign(new Error('Word did not finish converting the document'), { status: 503 }));
    }, timeoutMs);
    child.on('error', error => { clearTimeout(timer); reject(error); });
    child.on('exit', () => {
      clearTimeout(timer);
      if (/ERROR:/.test(output)) reject(new Error(output.trim().split('ERROR:')[1]?.trim().slice(0, 200) || 'Word conversion failed'));
      else resolve(output);
    });
  });
}

async function convertWithWord(docxPath, folder, timeoutMs) {
  const pdfPath = path.join(folder, 'word.pdf');
  const script = [
    "$ErrorActionPreference='Stop'",
    '$word=$null',
    'try{',
    '  $word=New-Object -ComObject Word.Application',
    '  $word.Visible=$false',
    '  $word.DisplayAlerts=0',
    '  $word.AutomationSecurity=3',
    `  $doc=$word.Documents.Open('${docxPath}',$false,$true)`,
    `  $doc.SaveAs2('${pdfPath}',${PDF_FORMAT})`,
    '  $doc.Close(0)',
    '}catch{ Write-Output ("ERROR: " + $_.Exception.Message) }',
    'finally{ if($word){ $word.Quit(); [void][Runtime.InteropServices.Marshal]::ReleaseComObject($word) } }',
  ].join('\n');
  await runCommand('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], timeoutMs);
  if (!existsSync(pdfPath)) exposedFail('Word produced no PDF; check that Microsoft Word is installed and activated');
  return readFileSync(pdfPath);
}

// Word lays the owner's tabbed footer out a little narrower than LibreOffice
// does, so on the Linux engine the address block gains one line and its last
// line ends up against the page edge. Shrinking only the footer runs (the body
// is untouched) restores the owner's three lines.
const FOOTER_SCALE = 0.88;
// A footer that ends closer than this to the paper edge has been pushed there by
// the extra wrapped line; the owner's own sheet keeps a little more air.
const FOOTER_EDGE_GAP = 32;

export async function fitFooterType(docxBuffer, scale = FOOTER_SCALE) {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(docxBuffer);
  let changed = 0;
  const shrink = (value) => {
    const next = Math.max(14, Math.round(Number(value) * scale));
    if (next !== Number(value)) changed += 1;
    return String(next);
  };
  for (const name of Object.keys(zip.files)) {
    if (!/^word\/footer\d*\.xml$/.test(name)) continue;
    const xml = await zip.file(name).async('string');
    const next = xml
      .replace(/<w:sz w:val="(\d+)"/g, (match, value) => `<w:sz w:val="${shrink(value)}"`)
      .replace(/<w:szCs w:val="(\d+)"/g, (match, value) => `<w:szCs w:val="${shrink(value)}"`);
    if (next !== xml) zip.file(name, next);
  }
  if (!changed) return null;
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

/** Distance in points between the lowest text baseline and the page edge. */
export async function bottomTextGap(pdfBuffer) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const document = await pdfjs.getDocument({ data: new Uint8Array(pdfBuffer), isEvalSupported: false, useSystemFonts: false, verbosity: 0 }).promise;
  try {
    const page = await document.getPage(document.numPages);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    let lowest = 0;
    for (const item of content.items) {
      if (!item.str || !item.str.trim()) continue;
      lowest = Math.max(lowest, viewport.height - item.transform[5]);
    }
    return lowest ? viewport.height - lowest : null;
  } finally {
    await document.destroy();
  }
}

async function convertWithOffice(office, docxPath, folder, timeoutMs) {
  const outDir = path.join(folder, 'out');
  mkdirSync(outDir, { recursive: true });
  // A private profile keeps a running LibreOffice from answering with a lock
  // error, and keeps the service account's home directory untouched.
  const profile = 'file:///' + path.join(folder, 'profile').replace(/\\/g, '/');
  await runCommand(office, [
    '--headless', '--norestore', '--nologo', '--nodefault', '--nofirststartwizard',
    `-env:UserInstallation=${profile}`,
    '--convert-to', 'pdf', '--outdir', outDir, docxPath
  ], timeoutMs);
  const pdfPath = path.join(outDir, 'form.pdf');
  if (!existsSync(pdfPath)) exposedFail('LibreOffice produced no PDF; check that libreoffice-writer is installed');
  return readFileSync(pdfPath);
}

/**
 * Converts a Word file to PDF with the installed copy of Word (Windows) or
 * LibreOffice, so the printed document is the owner's own form rather than a
 * re-created layout.
 */
export async function docxToPdf(docxBuffer, { timeoutMs = 120000, engine = resolvePdfEngine(), converters = { word: convertWithWord, office: convertWithOffice }, fitFooter = true } = {}) {
  if (!engine.word && !engine.office) {
    exposedFail(process.platform === 'win32'
      ? 'Word is not available on this server; install Microsoft Word or LibreOffice (libreoffice-writer)'
      : 'This server cannot convert Word files yet: install LibreOffice (sudo apt install libreoffice-writer) or set SOFFICE_PATH');
  }
  const folder = mkdtempSync(path.join(tmpdir(), 'dsh-word-'));
  const docxPath = path.join(folder, 'form.docx');
  writeFileSync(docxPath, docxBuffer);
  try {
    if (engine.word) {
      try {
        return await converters.word(docxPath, folder, timeoutMs);
      } catch (wordError) {
        // Word can refuse while it is busy or showing a dialog; LibreOffice is a
        // second chance rather than a failure of the print request.
        if (!engine.office) throw wordError;
      }
    }
    const pdf = await converters.office(engine.office, docxPath, folder, timeoutMs);
    if (engine.engine !== 'libreoffice' || fitFooter === false) return pdf;
    // When the owner's footer reaches the page edge, LibreOffice has wrapped the
    // address onto one line more than Word does; convert once more with the
    // footer's own type a little smaller so the sheet matches the original.
    const gap = await bottomTextGap(pdf).catch(() => null);
    if (gap === null || gap >= FOOTER_EDGE_GAP) return pdf;
    const shrunk = await fitFooterType(docxBuffer).catch(() => null);
    if (!shrunk) return pdf;
    writeFileSync(docxPath, shrunk);
    return await converters.office(engine.office, docxPath, folder, timeoutMs);
  } finally {
    try { rmSync(folder, { recursive: true, force: true }); } catch {}
  }
}
