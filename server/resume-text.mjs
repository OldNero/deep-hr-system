// Turns an uploaded resume into plain text so the recruitment screens can search
// and score it. Every format degrades instead of throwing: a file we cannot read
// still becomes a row with a status and a reason the recruiter can act on
// ("this looks like a scan; turn on OCR" rather than a silent empty field).
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** Text longer than this is a CV with something odd attached, not a resume. */
const MAX_TEXT = 200000;
/** Below this a PDF is treated as an image scan that needs OCR. */
const MIN_TEXT = 40;
/** Scanned documents are capped so one bad upload cannot occupy the box. */
const MAX_OCR_PAGES = 5;
const OCR_LANGUAGE = 'ara+eng';

export const resumeMimeTypes = Object.freeze({
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/msword': 'doc',
  'image/png': 'image',
  'image/jpeg': 'image',
});

const tools = new Map();
async function hasTool(binary, args = ['--version']) {
  if (!tools.has(binary)) {
    try {
      await run(binary, args, { timeout: 5000 });
      tools.set(binary, true);
    } catch {
      tools.set(binary, false);
    }
  }
  return tools.get(binary);
}

/** The declared type must match the bytes, so a renamed executable cannot slip in. */
export function detectKind(mime, buffer) {
  const declared = resumeMimeTypes[mime];
  if (!declared) return null;
  const head = buffer.subarray(0, 8);
  if (declared === 'pdf' && head.subarray(0, 5).toString() === '%PDF-') return 'pdf';
  if (declared === 'docx' && head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04) return 'docx';
  if (declared === 'doc' && head.equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))) return 'doc';
  if (declared === 'image' && mime === 'image/png' && head.equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image';
  if (declared === 'image' && mime === 'image/jpeg' && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'image';
  return null;
}

const decodeEntities = (value) => value
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"')
  .replace(/&apos;/g, "'")
  .replace(/&nbsp;/g, ' ')
  .replace(/&#x([0-9a-f]+);/gi, (match, code) => String.fromCodePoint(parseInt(code, 16)))
  .replace(/&#(\d+);/g, (match, code) => String.fromCodePoint(Number(code)))
  .replace(/&amp;/g, '&');

/** Collapses the ragged whitespace Word and PDF producers leave behind. */
export function cleanResumeText(value) {
  return String(value || '')
    .replace(/\u0000/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u00ad\u200b\u200e\u200f\u202a-\u202e]/g, '')
    .replace(/[ \t\f\v\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, MAX_TEXT);
}

async function pdfText(buffer) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const document = await pdfjs.getDocument({ data: new Uint8Array(buffer), isEvalSupported: false, useSystemFonts: false, verbosity: 0 }).promise;
  try {
    const pages = [];
    for (let index = 1; index <= document.numPages; index += 1) {
      const page = await document.getPage(index);
      const content = await page.getTextContent();
      let text = '';
      for (const item of content.items) {
        if (typeof item.str !== 'string' || !item.str) continue;
        text += item.str + (item.hasEOL ? '\n' : ' ');
      }
      pages.push(text);
    }
    return { text: pages.join('\n\n'), pages: document.numPages };
  } finally {
    await document.destroy();
  }
}

async function docxText(buffer) {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(buffer);
  const entry = zip.file('word/document.xml');
  if (!entry) throw new Error('DOCX has no word/document.xml');
  const xml = await entry.async('string');
  const text = xml
    .replace(/<w:tab\b[^>]*\/>/g, ' ')
    .replace(/<w:br\b[^>]*\/>/g, '\n')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, '');
  return { text: decodeEntities(text), pages: null };
}

async function officeText(buffer, kind) {
  if (!(await hasTool('soffice'))) return null;
  const folder = await mkdtemp(path.join(tmpdir(), 'resume-'));
  try {
    const source = path.join(folder, `input.${kind}`);
    await writeFile(source, buffer);
    await run('soffice', ['--headless', '--convert-to', 'txt:Text', '--outdir', folder, source], { timeout: 60000 });
    const text = await readFile(path.join(folder, 'input.txt'), 'utf8');
    return { text, pages: null };
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

function psQuote(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

/** Converts a legacy .doc through installed Microsoft Word when soffice is unavailable. */
async function wordText(buffer, kind) {
  if (process.platform !== 'win32') return null;
  const folder = await mkdtemp(path.join(tmpdir(), 'resume-'));
  try {
    const source = path.join(folder, `input.${kind}`);
    const output = path.join(folder, 'input.txt');
    await writeFile(source, buffer);
    const script = [
      "$ErrorActionPreference='Stop'",
      '$word=$null',
      'try{',
      '  $word=New-Object -ComObject Word.Application',
      '  $word.Visible=$false',
      '  $word.DisplayAlerts=0',
      '  $word.AutomationSecurity=3',
      `  $doc=$word.Documents.Open(${psQuote(source)},$false,$true)`,
      `  $doc.SaveAs2(${psQuote(output)},7)`,
      '  $doc.Close(0)',
      '}catch{',
      '  Write-Output ("ERROR: " + $_.Exception.Message)',
      '  exit 1',
      '}finally{',
      '  if($word){ $word.Quit(); [void][Runtime.InteropServices.Marshal]::ReleaseComObject($word) }',
      '}',
    ].join('\n');
    await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { timeout: 120000 });
    const text = await readFile(output, 'utf16le');
    return { text: text.replace(/^\uFEFF/, ''), pages: null };
  } catch {
    return null;
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

async function tesseract(file, language = OCR_LANGUAGE) {
  const { stdout } = await run('tesseract', [file, 'stdout', '-l', language], { timeout: 120000, maxBuffer: 8 * 1024 * 1024 });
  return stdout;
}

async function imageText(buffer) {
  if (!(await hasTool('tesseract'))) return null;
  const folder = await mkdtemp(path.join(tmpdir(), 'resume-'));
  try {
    const source = path.join(folder, buffer[0] === 0x89 ? 'page.png' : 'page.jpg');
    await writeFile(source, buffer);
    return { text: await tesseract(source), pages: 1 };
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/** Renders the first pages of a scan so OCR can read them. */
async function scannedPdfText(buffer) {
  if (!(await hasTool('tesseract')) || !(await hasTool('pdftoppm', ['-v']))) return null;
  const folder = await mkdtemp(path.join(tmpdir(), 'resume-'));
  try {
    const source = path.join(folder, 'input.pdf');
    await writeFile(source, buffer);
    await run('pdftoppm', ['-r', '200', '-png', '-f', '1', '-l', String(MAX_OCR_PAGES), source, path.join(folder, 'page')], { timeout: 120000 });
    const files = (await readdir(folder)).filter((name) => /^page-\d+\.png$/.test(name)).sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
    const chunks = [];
    for (const file of files) chunks.push(await tesseract(path.join(folder, file)));
    return { text: chunks.join('\n\n'), pages: files.length };
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/**
 * Reads whatever text a resume carries and reports how it got there.
 * status: parsed (text layer), ocr (recognised from a scan), unsupported (no reader
 * on this host), failed (reader ran and could not cope).
 */
export async function extractResumeText(buffer, mime) {
  const kind = detectKind(mime, buffer);
  if (!kind) return { text: '', pages: null, status: 'unsupported', engine: null, reason: 'file-content-mismatch' };
  try {
    if (kind === 'pdf') {
      const direct = await pdfText(buffer);
      if (cleanResumeText(direct.text).length >= MIN_TEXT) {
        return { text: cleanResumeText(direct.text), pages: direct.pages, status: 'parsed', engine: 'pdfjs', reason: null };
      }
      const scanned = await scannedPdfText(buffer);
      if (scanned) return { text: cleanResumeText(scanned.text), pages: scanned.pages, status: 'ocr', engine: 'tesseract', reason: null };
      return { text: cleanResumeText(direct.text), pages: direct.pages, status: 'unsupported', engine: null, reason: 'scan-without-ocr' };
    }
    if (kind === 'docx') {
      const result = await docxText(buffer);
      return { text: cleanResumeText(result.text), pages: null, status: 'parsed', engine: 'docx', reason: null };
    }
    if (kind === 'doc') {
      const converted = await officeText(buffer, 'doc');
      if (converted) return { text: cleanResumeText(converted.text), pages: null, status: 'parsed', engine: 'soffice', reason: null };
      const convertedByWord = await wordText(buffer, 'doc');
      if (convertedByWord) return { text: cleanResumeText(convertedByWord.text), pages: null, status: 'parsed', engine: 'word', reason: null };
      return { text: '', pages: null, status: 'unsupported', engine: null, reason: 'no-word-converter' };
    }
    const recognised = await imageText(buffer);
    if (recognised) return { text: cleanResumeText(recognised.text), pages: 1, status: 'ocr', engine: 'tesseract', reason: null };
    return { text: '', pages: 1, status: 'unsupported', engine: null, reason: 'no-ocr-engine' };
  } catch (error) {
    return { text: '', pages: null, status: 'failed', engine: null, reason: String(error?.message || error).slice(0, 240) };
  }
}
