import test from 'node:test';
import assert from 'node:assert/strict';
import { docxToPdf, resolvePdfEngine, which } from '../server/word-pdf.mjs';

// The live server is Linux and has no Microsoft Word, so the conversion engine
// has to be chosen rather than assumed: Word on Windows, LibreOffice elsewhere.

test('the converter prefers Word on Windows and LibreOffice on Linux', () => {
  const windows = resolvePdfEngine({ platform: 'win32', env: { PATH: '', SOFFICE_PATH: '' }, exists: () => false });
  assert.equal(windows.engine, 'word');
  assert.equal(windows.word, true);

  const linux = resolvePdfEngine({ platform: 'linux', env: { PATH: '', SOFFICE_PATH: '/usr/bin/soffice' }, exists: path => path === '/usr/bin/soffice' });
  assert.equal(linux.engine, 'libreoffice');
  assert.equal(linux.office, '/usr/bin/soffice');

  const bare = resolvePdfEngine({ platform: 'linux', env: { PATH: '' }, exists: () => false });
  assert.equal(bare.engine, null);
});

test('which() reads PATH the way a shell would', () => {
  const found = which('soffice', { env: { PATH: '/opt/bin:/usr/bin' }, delimiter: ':', extensions: [''], exists: candidate => /usr/.test(candidate) && /soffice$/.test(candidate) });
  assert.match(String(found), /usr.*soffice$/);
  assert.equal(which('soffice', { env: { PATH: '/opt/bin' }, delimiter: ':', extensions: [''], exists: () => false }), null);
});

test('a Linux server with LibreOffice converts the document through it', async () => {
  const calls = [];
  const pdf = await docxToPdf(Buffer.from('docx bytes'), {
    engine: { word: false, office: '/usr/bin/soffice' },
    converters: {
      word: () => { throw new Error('Word must not be used on Linux'); },
      office: (office, docxPath) => { calls.push({ office, docxPath }); return Buffer.from('%PDF-libreoffice'); }
    }
  });
  assert.equal(pdf.toString(), '%PDF-libreoffice');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].office, '/usr/bin/soffice');
});

test('Word is tried first on Windows and LibreOffice answers when Word refuses', async () => {
  const order = [];
  const pdf = await docxToPdf(Buffer.from('docx bytes'), {
    engine: { word: true, office: 'C:/Program Files/LibreOffice/soffice.exe' },
    converters: {
      word: () => { order.push('word'); throw new Error('RPC_E_CALL_REJECTED'); },
      office: () => { order.push('office'); return Buffer.from('%PDF-fallback'); }
    }
  });
  assert.deepEqual(order, ['word', 'office']);
  assert.equal(pdf.toString(), '%PDF-fallback');
});

test('a server with neither engine refuses with an actionable message', async () => {
  await assert.rejects(
    () => docxToPdf(Buffer.from('docx bytes'), { engine: { word: false, office: null } }),
    error => {
      assert.equal(error.status, 503);
      assert.match(String(error.message), /LibreOffice|Word/);
      return true;
    }
  );
});
