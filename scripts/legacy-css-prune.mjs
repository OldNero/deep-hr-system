// Prunes dead rules from the legacy stylesheet, including rules nested inside
// @media/@supports blocks. At-rule wrappers are kept (their condition still
// matters); only the declarations that can never match are removed.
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

let removedRules = 0;
let removedBytes = 0;

// Recursively prune a block of CSS text at the given indent level.
function prune(source) {
  let out = '';
  let i = 0;
  while (i < source.length) {
    const open = source.indexOf('{', i);
    if (open < 0) { out += source.slice(i); break; }
    const head = source.slice(i, open);
    let depth = 0;
    let close = open;
    for (; close < source.length; close++) {
      if (source[close] === '{') depth++;
      else if (source[close] === '}') { depth--; if (depth === 0) break; }
    }
    const body = source.slice(open + 1, close);
    const trimmedHead = head.trim();

    if (trimmedHead.startsWith('@')) {
      out += `${head}{${prune(body)}}`;
      i = close + 1;
      continue;
    }

    const classes = [...trimmedHead.matchAll(/\.([a-zA-Z_][\w-]*)/g)].map((m) => m[1]);
    const hits = classes.filter(used);
    const keepRule = classes.length === 0 || hits.length > 0 && !(classes.length >= 3 && hits.length === 1);
    if (keepRule) out += `${head}{${body}}`;
    else { removedRules++; removedBytes += head.length + body.length + 2; }
    i = close + 1;
  }
  return out;
}

const next = prune(css);
console.log(JSON.stringify({ removedRules, removedApproxBytes: removedBytes, beforeBytes: css.length, afterBytes: next.length, write }));
if (write) { fs.writeFileSync(file, next); console.log('styles.css rewritten'); }
