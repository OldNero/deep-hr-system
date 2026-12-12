// One-shot Phase 1 token rewrite: neutral monochrome palette, reference radius,
// the standard Tailwind shadow scale and an Arabic-first type stack.
import fs from 'node:fs';

const FILE = 'web/src/index.css';
let css = fs.readFileSync(FILE, 'utf8');

const light = {
  '--background': 'oklch(1 0 0)',
  '--foreground': 'oklch(0.145 0 0)',
  '--card': 'oklch(1 0 0)',
  '--card-foreground': 'oklch(0.145 0 0)',
  '--popover': 'oklch(1 0 0)',
  '--popover-foreground': 'oklch(0.145 0 0)',
  '--primary': 'oklch(0.205 0 0)',
  '--primary-foreground': 'oklch(0.985 0 0)',
  '--secondary': 'oklch(0.97 0 0)',
  '--secondary-foreground': 'oklch(0.205 0 0)',
  '--muted': 'oklch(0.97 0 0)',
  '--muted-foreground': 'oklch(0.556 0 0)',
  '--accent': 'oklch(0.97 0 0)',
  '--accent-foreground': 'oklch(0.205 0 0)',
  '--destructive': 'oklch(0.577 0.245 27.325)',
  '--destructive-foreground': 'oklch(0.985 0 0)',
  '--border': 'oklch(0.922 0 0)',
  '--input': 'oklch(0.922 0 0)',
  '--ring': 'oklch(0.708 0 0)',
  '--chart-1': 'oklch(0.205 0 0)',
  '--chart-2': 'oklch(0.439 0 0)',
  '--chart-3': 'oklch(0.556 0 0)',
  '--chart-4': 'oklch(0.708 0 0)',
  '--chart-5': 'oklch(0.87 0 0)',
  '--radius': '0.625rem',
  '--sidebar': 'oklch(0.985 0 0)',
  '--sidebar-foreground': 'oklch(0.145 0 0)',
  '--sidebar-primary': 'oklch(0.205 0 0)',
  '--sidebar-primary-foreground': 'oklch(0.985 0 0)',
  '--sidebar-accent': 'oklch(0.97 0 0)',
  '--sidebar-accent-foreground': 'oklch(0.205 0 0)',
  '--sidebar-border': 'oklch(0.922 0 0)',
  '--sidebar-ring': 'oklch(0.708 0 0)',
};

const dark = {
  '--background': 'oklch(0.145 0 0)',
  '--foreground': 'oklch(0.985 0 0)',
  '--card': 'oklch(0.205 0 0)',
  '--card-foreground': 'oklch(0.985 0 0)',
  '--popover': 'oklch(0.205 0 0)',
  '--popover-foreground': 'oklch(0.985 0 0)',
  '--primary': 'oklch(0.922 0 0)',
  '--primary-foreground': 'oklch(0.205 0 0)',
  '--secondary': 'oklch(0.269 0 0)',
  '--secondary-foreground': 'oklch(0.985 0 0)',
  '--muted': 'oklch(0.269 0 0)',
  '--muted-foreground': 'oklch(0.708 0 0)',
  '--accent': 'oklch(0.269 0 0)',
  '--accent-foreground': 'oklch(0.985 0 0)',
  '--destructive': 'oklch(0.704 0.191 22.216)',
  '--destructive-foreground': 'oklch(0.985 0 0)',
  '--border': 'oklch(1 0 0 / 10%)',
  '--input': 'oklch(1 0 0 / 15%)',
  '--ring': 'oklch(0.556 0 0)',
  '--chart-1': 'oklch(0.922 0 0)',
  '--chart-2': 'oklch(0.708 0 0)',
  '--chart-3': 'oklch(0.556 0 0)',
  '--chart-4': 'oklch(0.439 0 0)',
  '--chart-5': 'oklch(0.269 0 0)',
  '--radius': '0.625rem',
  '--sidebar': 'oklch(0.205 0 0)',
  '--sidebar-foreground': 'oklch(0.985 0 0)',
  '--sidebar-primary': 'oklch(0.922 0 0)',
  '--sidebar-primary-foreground': 'oklch(0.205 0 0)',
  '--sidebar-accent': 'oklch(0.269 0 0)',
  '--sidebar-accent-foreground': 'oklch(0.985 0 0)',
  '--sidebar-border': 'oklch(1 0 0 / 10%)',
  '--sidebar-ring': 'oklch(0.556 0 0)',
};

function retoken(css, selector, values) {
  const start = css.indexOf(`${selector} {`);
  if (start === -1) throw new Error(`missing ${selector}`);
  const end = css.indexOf('}', start);
  let block = css.slice(start, end);
  for (const [key, value] of Object.entries(values)) {
    const re = new RegExp(`(\\n\\s*${key.replace(/[-]/g, '\\-')}:\\s*)[^;]+;`);
    block = re.test(block)
      ? block.replace(re, `$1${value};`)
      : block.replace(/\n\s*\}$/, `\n    ${key}: ${value};\n}`);
  }
  return css.slice(0, start) + block + css.slice(end);
}

css = retoken(css, ':root', light);
css = retoken(css, '.dark', dark);

const shadows = [
  ['--shadow-2xs', '0 1px rgb(0 0 0 / 0.05)'],
  ['--shadow-xs', '0 1px 2px 0 rgb(0 0 0 / 0.05)'],
  ['--shadow-sm', '0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)'],
  ['--shadow', '0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)'],
  ['--shadow-md', '0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)'],
  ['--shadow-lg', '0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)'],
  ['--shadow-xl', '0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)'],
  ['--shadow-2xl', '0 25px 50px -12px rgb(0 0 0 / 0.25)'],
];
for (const [key, value] of shadows) {
  css = css.replace(new RegExp(`(\\n\\s*${key.replace(/[-]/g, '\\-')}:\\s*)[^;]+;`, 'g'), `$1${value};`);
}

css = css.replace(/--font-sans:[^;]+;/, "--font-sans: 'Noto Sans Arabic', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Arial, sans-serif;");
css = css.replace(/--font-heading:[^;]+;/, '--font-heading: var(--font-sans);');
css = css.replace(/--font-serif:[^;]+;/, '--font-serif: var(--font-sans);');
css = css.replace(/--font-mono:[^;]+;/, '--font-mono: ui-monospace, SFMono-Regular, Menlo, monospace;');

fs.writeFileSync(FILE, css);
console.log('tokens updated');
