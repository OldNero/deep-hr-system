// Phase 1, part two: stop the legacy layer from fighting the design tokens.
//
// - `--muted` and `--border` in the legacy layer shadowed the shadcn tokens of
//   the same name, so `bg-muted` / `border-border` rendered legacy greys.
//   They are renamed to `--legacy-muted` / `--legacy-border`.
// - the brand blue becomes the monochrome primary, and the legacy body colours
//   and shadow follow the tokens.
import fs from 'node:fs';

const FILES = ['web/src/styles.css', 'web/src/theme-dark.css'];

for (const file of FILES) {
  let css = fs.readFileSync(file, 'utf8');
  const before = css.length;

  css = css.replaceAll('var(--muted)', 'var(--legacy-muted)');
  css = css.replaceAll('var(--border)', 'var(--legacy-border)');
  css = css.replace(/(--muted)\s*:/g, '--legacy-muted:');
  css = css.replace(/(--border)\s*:/g, '--legacy-border:');

  fs.writeFileSync(file, css);
  console.log(file, `${before} -> ${css.length}`);
}

// Brand → monochrome primary, background/text/shadow from tokens.
let base = fs.readFileSync('web/src/styles.css', 'utf8');
base = base.replace('--red:#1236d2', '--red:var(--primary)');
base = base.replace('--red-dark:#0a24a4', '--red-dark:color-mix(in oklab, var(--primary) 86%, var(--background))');
base = base.replace('color:#20232b;background:#f7f8fa', 'color:var(--foreground);background:var(--background)');
base = base.replace('--shadow:0 3px 14px rgba(29,32,42,.025)', '--shadow:var(--shadow-xs)');
fs.writeFileSync('web/src/styles.css', base);
console.log('brand mapped to primary');
