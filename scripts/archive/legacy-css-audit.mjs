// Audits the legacy stylesheet: which rules can never match anything we render.
// Rules are only considered removable when every class name they mention is
// absent from the TypeScript sources, so dynamic class helpers keep their rules.
import fs from 'node:fs';
import path from 'node:path';

const target = process.argv[2] || 'web/src/paper.css';
const css = fs.readFileSync(target, 'utf8');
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

const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
  selector: match[1].trim(),
  body: match[2],
  start: match.index,
  end: match.index + match[0].length,
}));

const classOf = (selector) => [...selector.matchAll(/\.([a-zA-Z_][\w-]*)/g)].map((m) => m[1]);
const used = (name) => new RegExp(`(?<![\\w-])${name.replace(/[-]/g, '\\-')}(?![\\w-])`).test(haystack);

const live = [];
const dead = [];
for (const rule of rules) {
  const classes = classOf(rule.selector);
  const bare = rule.selector.replace(/^[\s\S]*?(?=[.#a-zA-Z])/, '');
  if (classes.length === 0) { live.push({ ...rule, reason: 'no class selector' }); continue; }
  const hits = classes.filter(used);
  if (classes.length >= 3 && hits.length === 1) { live.push({ ...rule, reason: 'multi-class selector' }); continue; }
  (classes.some(used) ? live : dead).push(rule);
}

const bytes = dead.reduce((sum, rule) => sum + (rule.end - rule.start), 0);
console.log(JSON.stringify({
  rules: rules.length,
  live: live.length,
  dead: dead.length,
  deadBytes: bytes,
  cssBytes: css.length,
  sampleDead: dead.slice(0, 12).map((rule) => rule.selector.slice(0, 80)),
}, null, 1));
