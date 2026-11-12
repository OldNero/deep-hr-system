import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fail } from './security.mjs';

const PDF_FORMAT = 17; // wdFormatPDF

function runPowerShell(script, timeoutMs) {
  return new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true });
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

/**
 * Converts a Word file to PDF with the installed copy of Word, so the printed
 * document is the owner's own form rather than a re-created layout.
 */
export async function docxToPdf(docxBuffer, { timeoutMs = 120000 } = {}) {
  if (process.platform !== 'win32') fail('Converting Word to PDF needs Windows and Microsoft Word', 503);
  const folder = mkdtempSync(path.join(tmpdir(), 'dsh-word-'));
  const docxPath = path.join(folder, 'form.docx');
  const pdfPath = path.join(folder, 'form.pdf');
  writeFileSync(docxPath, docxBuffer);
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
  try {
    await runPowerShell(script, timeoutMs);
    if (!existsSync(pdfPath)) fail('Word produced no PDF; check that Microsoft Word is installed and activated', 503);
    return readFileSync(pdfPath);
  } finally {
    try { rmSync(folder, { recursive: true, force: true }); } catch {}
  }
}
