import assert from 'node:assert/strict';
import {readdirSync, readFileSync, statSync} from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const root = path.join(import.meta.dirname, '..', 'src');

function sources(dir) {
  return readdirSync(dir).flatMap(name => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sources(full);
    return /\.(tsx?|jsx?)$/.test(name) ? [full] : [];
  });
}

test('destructive confirmations use the in-app dialog, never browser prompts', () => {
  const offenders = sources(root).filter(file => {
    const text = readFileSync(file, 'utf8');
    return /window\.(confirm|alert|prompt)\(/.test(text);
  });
  assert.deepEqual(
    offenders.map(file => path.relative(root, file)),
    [],
    'browser confirm/alert/prompt found; use the Dialog component instead',
  );
});
