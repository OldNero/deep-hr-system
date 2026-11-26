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
export async function docxToPdf(docxBuffer, { timeoutMs = 120000, engine = resolvePdfEngine(), converters = { word: convertWithWord, office: convertWithOffice } } = {}) {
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
    return await converters.office(engine.office, docxPath, folder, timeoutMs);
  } finally {
    try { rmSync(folder, { recursive: true, force: true }); } catch {}
  }
}
