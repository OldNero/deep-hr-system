import test from 'node:test';
import assert from 'node:assert/strict';
import { validStatus, clientErrorStatus } from '../server/http-status.mjs';
import { pdfFailure } from '../server/printing.mjs';

test('a process exit code cannot become an HTTP status', () => {
  // execFileSync reports the child's exit code as `status`; LibreOffice exited 1
  // and the old catch block passed that straight to writeHead, killing the server.
  assert.equal(validStatus(1), 500);
  assert.equal(clientErrorStatus(1), 500);
  assert.equal(validStatus(0), 500);
  assert.equal(validStatus(undefined), 500);
  assert.equal(validStatus('nonsense'), 500);
  assert.equal(clientErrorStatus(undefined, 409), 409);
});

test('real HTTP statuses survive the guard', () => {
  assert.equal(validStatus(200), 200);
  assert.equal(validStatus(404), 404);
  assert.equal(validStatus('409'), 409);
  assert.equal(clientErrorStatus(503), 503);
  assert.equal(clientErrorStatus(200), 500, 'a success code is not an error status');
});

test('a LibreOffice failure becomes a retryable, visible 503', () => {
  const failed = pdfFailure(Object.assign(new Error('spawn failed'), { status: 1 }));
  assert.equal(failed.status, 503);
  assert.equal(failed.expose, true);
  assert.match(failed.message, /exit code 1/);
  assert.match(pdfFailure({ signal: 'SIGKILL' }).message, /stopped by SIGKILL/);
  assert.match(pdfFailure(new Error('ENOENT')).message, /could not start/);
});
