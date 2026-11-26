// Generates web/src/theme-dark.css from the light stylesheets.
//
// Every rule is copied under html[data-theme="dark"] with its colours remapped:
// hue and saturation survive, lightness is mirrored and mid greys are lifted so
// text keeps its contrast. The output is a build artefact and is committed, so
// the deployed bundle never depends on running this script.
import fs from 'node:fs';
import postcss from 'postcss';

const SOURCES = ['web/src/styles.css', 'web/src/company-forms.css'];
const TARGET = 'web/src/theme-dark.css';
const SCOPE = 'html[data-theme="dark"]';

function rgbToHsl(r, g, b) {
  const [red, green, blue] = [r / 255, g / 255, b / 255];
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === red) h = ((green - blue) / d + (green < blue ? 6 : 0)) / 6;
  else if (max === green) h = ((blue - red) / d + 2) / 6;
  else h = ((red - green) / d + 4) / 6;
  return [h, s, l];
}

function hslToRgb(h, s, l) {
  if (s === 0) {
    const value = Math.round(l * 255);
    return [value, value, value];
  }
  const channel = (p, q, t) => {
    let value = t;
    if (value < 0) value += 1;
    if (value > 1) value -= 1;
    if (value < 1 / 6) return p + (q - p) * 6 * value;
    if (value < 1 / 2) return q;
    if (value < 2 / 3) return p + (q - p) * (2 / 3 - value) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [0, 1, 2].map(offset => Math.round(channel(p, q, h + (1 - offset) / 3) * 255));
}

function remap(match) {
  const raw = match.slice(1);
  const full = raw.length === 3 || raw.length === 4 ? raw.split('').map(c => c + c).join('') : raw;
  const [r, g, b] = [0, 2, 4].map(index => parseInt(full.slice(index, index + 2), 16));
  if (![r, g, b].every(Number.isFinite)) return match;
  const alpha = full.length === 8 ? full.slice(6, 8) : '';
  if (r === 255 && g === 255 && b === 255) return '#1c2130' + alpha; // cards sit above the page
  const [h, s, l] = rgbToHsl(r, g, b);
  const ramp = [[0.08, 0.92], [0.16, 0.82], [0.28, 0.74], [0.40, 0.64], [0.55, 0.52], [0.72, 0.30], [0.88, 0.20], [0.97, 0.15], [1.01, 0.11]];
  let next = 0.11;
  for (const [ceiling, value] of ramp) {
    if (l < ceiling) { next = value; break; }
  }
  // Very low saturation keeps its neutral character; vivid hues keep theirs.
  const saturation = s < 0.12 ? 0 : Math.min(0.9, s);
  const [nr, ng, nb] = hslToRgb(h, saturation, next);
  return '#' + [nr, ng, nb].map(value => value.toString(16).padStart(2, '0')).join('') + alpha;
}

const NAMED = { white: '#ffffff', black: '#000000' };
const colorise = text => {
  const trimmed = text.trim().toLowerCase();
  if (NAMED[trimmed]) return remap(NAMED[trimmed]);
  return text
    .replace(/\b(white|black)\b/gi, (whole, name) => NAMED[name.toLowerCase()])
    .replace(/#[0-9a-fA-F]{3,8}\b/g, remap);
};

function scoped(selector) {
  return selector.split(',').map(part => {
    const value = part.trim();
    if (!value) return null;
    if (value === ':root' || value === 'html') return SCOPE;
    if (value.startsWith('html ')) return SCOPE + value.slice(4);
    return SCOPE + ' ' + value;
  }).filter(Boolean).join(',');
}

const KEEP_LIGHT = /^(color|fill|stroke|caret-color)$/i;
const isWhite = value => /^(#fff|#ffffff|white)$/i.test(value.trim());

function convertDecl(decl) {
  // White text on a brand-coloured surface must stay white.
  if (isWhite(decl.value) && KEEP_LIGHT.test(decl.prop)) return;
  decl.value = colorise(decl.value);
}

function convert(node, out) {
  if (node.type === 'atrule') {
    if (/^(import|charset|namespace)$/i.test(node.name)) return;
    if (/^(media|supports|layer|container)$/i.test(node.name)) {
      const printable = /print/i.test(node.params);
      if (printable) { out.append(node.clone()); return; }
      const nested = postcss.atRule({ name: node.name, params: node.params });
      node.each(child => convert(child, nested));
      out.append(nested);
      return;
    }
    const clone = node.clone();
    clone.walkDecls(convertDecl);
    out.append(clone);
    return;
  }
  if (node.type === 'rule') {
    const clone = node.clone({ selector: scoped(node.selector) });
    clone.walkDecls(convertDecl);
    out.append(clone);
    return;
  }
  if (node.type === 'decl') {
    const clone = node.clone();
    convertDecl(clone);
    out.append(clone);
  }
}

const root = postcss.root();
for (const source of SOURCES) {
  const css = fs.readFileSync(source, 'utf8');
  const parsed = postcss.parse(css, { from: source });
  const nested = postcss.atRule({ name: 'layer', params: 'x' });
  void nested;
  parsed.each(node => convert(node, root));
}

root.append(postcss.parse([
  SCOPE + ' .brand-logo{background:transparent;border-radius:0;padding:0}',
  // The mark is drawn in brand blue, so on the dark rail it is drawn in white
  // instead of being placed on a white tile.
  SCOPE + ' .brand-logo img,' + SCOPE + ' .initial-loading>img{filter:brightness(0) invert(1)}',
  // Bank logos are drawn for white paper, so the chip stays light in dark mode.
  SCOPE + ' .bank-badge{background:#fff;border-color:#2b3446;color:#5c6675}',
  SCOPE + ' .paper-brand{background:transparent}',
  SCOPE + ' .auth-art{background:linear-gradient(160deg,#18235f 0%,#1e3698 55%,#0f1940 100%)}',
  SCOPE + ' .auth-art h1,' + SCOPE + ' .auth-art h2,' + SCOPE + ' .auth-art p,' + SCOPE + ' .auth-art strong,' + SCOPE + ' .auth-art span,' + SCOPE + ' .auth-art small,' + SCOPE + ' .auth-art b{color:#e9eeff}',
  SCOPE + ' .auth-art img{background:transparent;border-radius:0;filter:brightness(0) invert(1)}',
  SCOPE + ' .paper-brand>img{background:transparent;border-radius:0}',
  SCOPE + ' ::selection{background:#26406b;color:#fff}',
  SCOPE + ' .theme-switch button.active{background:#2b51d6;color:#fff}',
  SCOPE + ' .select-menu{background:#232b3c;border-color:#354054;box-shadow:0 18px 46px #05070b59}',
  SCOPE + ' .select-search{background:#1b2130;border-color:#354054}',
  SCOPE + ' .select-option:hover,.select-option.active{background:#2c3547}',
  SCOPE + ' .select-option.selected{background:#1d2a5e;color:#8ea6ff}',
  SCOPE + ' input:not([type=checkbox]):not([type=radio]),' + SCOPE + ' textarea,' + SCOPE + ' .select-trigger{background:#151b27;border-color:#2b3446;color:#e7ecf7}',
  SCOPE + ' input::placeholder,' + SCOPE + ' textarea::placeholder{color:#6f7a8d}',
  SCOPE + ' label,' + SCOPE + ' .field-label,' + SCOPE + ' .auth-form label{color:#b3bccd}',
  SCOPE + ' .auth-form .helper,' + SCOPE + ' .login-foot,' + SCOPE + ' .login-foot a{color:#8f9bb0}'
].join('\n')));

const banner = '/* Generated by scripts/build-dark-theme.mjs - do not edit by hand. */\n';
fs.writeFileSync(TARGET, banner + root.toString() + '\n');
console.log('wrote ' + TARGET + ' (' + fs.statSync(TARGET).size + ' bytes)');
