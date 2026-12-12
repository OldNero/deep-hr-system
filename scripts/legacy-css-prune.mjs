// Removes legacy rules whose class names no longer appear anywhere in web/src.
// Only plain top-level rules are pruned; anything inside @media/@supports/@layer
// is left untouched so media queries keep working until they are rewritten.
import fs from 'node:fs';
import path from 'node:path';

const write = process.argv.includes('--write');
const file = 'web/src/styles.css';
const css = fs.readFileSync(file, 'utf8');

const sources = [];
const walk = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(tsx?|jsx?|mjs)$/.test(entry.name)) sources.push(fs.readFileSync(full, 'utf8'));
  }
};
walk('web/src');
if (fs.existsSync('server')) walk('server');
const haystack = sources.join('\n');
const used = (name) => new RegExp(`(?<![\\w-])${name.replace(/-/g, '\\-')}(?![\\w-])`).test(haystack);

// Walk the stylesheet, tracking brace depth so at-rule blocks stay intact.
const segments = [];
let i = 0;
while (i < css.length) {
  const open = css.indexOf('{', i);
  if (open < 0) break;
  let depth = 0;
  let close = open;
  for (; close < css.length; close++) {
    if (css[close] === '{') depth++;
    else if (css[close] === '}') { depth--; if (depth === 0) break; }
  }
  const head = css.slice(i, open).trim();
  segments.push({ start: i, end: close + 1, head, atRule: head.startsWith('@') });
  i = close + 1;
}

let removed = 0;
let removedRules = 0;
const keep = [];
for (const segment of segments) {
  if (segment.atRule) { keep.push(segment); continue; }
  const classes = [...segment.head.matchAll(/\.([a-zA-Z_][\w-]*)/g)].map((m) => m[1]);
  if (classes.length === 0) { keep.push(segment); continue; }
  const hits = classes.filter(used);
  if (classes.length >= 3 && hits.length === 1) { keep.push(segment); continue; }
  if (hits.length > 0) { keep.push(segment); continue; }
  removed += segment.end - segment.start;
  removedRules++;
}

const kept = keep.map((segment) => css.slice(segment.start, segment.end)).join('\n');
const keptBytes = kept.length;
const orphanBytes = css.length - segments.reduce((sum, s) => sum + (s.end - s.start), 0);

console.log(JSON.stringify({
  removedRules,
  removedBytes: removed,
  beforeBytes: css.length,
  afterBytes: keptBytes + orphanBytes,
  write,
}));

if (write) {
  fs.writeFileSync(file, kept);
  console.log('styles.css rewritten');
}
