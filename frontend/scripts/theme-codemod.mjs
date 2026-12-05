/**
 * frontend/scripts/theme-codemod.mjs
 *
 * One-off codemod used for the Super Admin redesign. Rewrites hard-coded
 * colours in inline styles / style objects (JS) and declarations (CSS) to
 * area-scoped theme variables with the original colour as fallback:
 *
 *   background: '#fff'           -> background: 'var(--pa-surface-1, #fff)'
 *   color: '#64748b'             -> color: 'var(--pa-text-3, #64748b)'
 *   border: '1px solid #e2e8f0'  -> border: '1px solid var(--pa-line-2, #e2e8f0)'
 *
 * The --pa-* variables exist only under html[data-area='platform'] (ui.css),
 * so files that are also rendered on tenant routes keep their original
 * colours there. The token is chosen by the property: background vs text vs
 * border. Literals it cannot classify are listed for manual review.
 *
 * Usage: node scripts/theme-codemod.mjs [--write] <file|dir>...
 */

import fs from 'fs';
import path from 'path';

const WRITE = process.argv.includes('--write');
const targets = process.argv.slice(2).filter((a) => !a.startsWith('--'));

// Colour families → token per role (bg / fg / line). null = leave unchanged.
const FAMILIES = [
  { hex: ['#fff', '#ffffff', 'white'], bg: 'surface-1', bgColor: 'surface-1-solid', fg: null, line: 'line-1' },
  { hex: ['#f8fafc', '#f9fafb', '#fafafa', '#fcfcfd', '#fbfcfd', '#f8f9fb', '#f7f8fa', '#f6f7f9', '#fafcff'], bg: 'fill-1', fg: 'text-1', line: 'line-1' },
  { hex: ['#f1f5f9', '#f3f4f6', '#f4f6f8', '#f2f4f7', '#f0f2f4', '#eef2f7', '#edf2f7', '#f1f3f5', '#eef1f5'], bg: 'fill-2', fg: 'text-1', line: 'line-1' },
  { hex: ['#e2e8f0', '#e5e7eb', '#e9edf1', '#e6eaf0', '#e4e7ec', '#dde3ea', '#e8ecf1', '#e3e8ef', '#dfe4ea', '#e5eaf0', '#e8edf3', '#dbe2ea', '#edf0f4', '#e7ecf0', '#e8edf1', '#d9e1e8', '#dbe2e8', '#edf0f3', '#f1f4f7'], bg: 'fill-3', fg: 'text-4', line: 'line-2' },
  { hex: ['#cbd5e1', '#d1d5db', '#d0d5dd', '#cfd6df', '#d6dde6', '#c4ccd6', '#bfd0e4', '#bdc9d7'], bg: 'fill-3', fg: 'text-4', line: 'line-3' },
  { hex: ['#94a3b8', '#9ca3af', '#98a2b3', '#a0a8b0', '#929aa4', '#9aa4b2'], bg: 'fill-3', fg: 'text-4', line: 'line-3' },
  { hex: ['#64748b', '#6b7280', '#667085', '#7b8490', '#69727c', '#66707a', '#5f6872', '#71717a', '#6b7a90', '#526274', '#647184', '#718093', '#59687a', '#758394'], bg: 'text-5', fg: 'text-3', line: 'line-3' },
  { hex: ['#475569', '#4b5563', '#475467', '#52525b', '#344054', '#334155', '#374151', '#3f3f46', '#465569', '#344255', '#354256'], bg: 'surface-3', fg: 'text-2', line: 'line-3' },
  { hex: ['#1e293b', '#1f2937', '#111827', '#0f172a', '#020617', '#101828', '#15191f', '#18181b', '#000', '#000000', '#1a1a1a', '#1e1e1e', '#222', '#273342', '#172033', '#1d2938', '#1f2c3c', '#293748', '#263547', '#253446', '#0b0f19'], bg: 'ink-solid', fg: 'text-1', line: 'line-3' },
  // Brand / primary (blue, indigo, old orange) → accent
  { hex: ['#2563eb', '#3b82f6', '#1d4ed8', '#1e40af', '#4f46e5', '#6366f1', '#4338ca', '#0ea5e9', '#0284c7', '#3267d6', '#356da8', '#f26b38', '#ea580c', '#ff5c00', '#f97316', '#e65f2e', '#ff8b5f', '#c2410c', '#fb923c', '#0369a1', '#245fa6', '#1e3a8a', '#7c2d12', '#9a3412'], bg: 'accent', fg: 'accent-fg', line: 'accent' },
  { hex: ['#eff6ff', '#dbeafe', '#e0e7ff', '#eef2ff', '#bfdbfe', '#c7d2fe', '#93c5fd', '#fff7ed', '#ffedd5', '#fed7aa', '#fff1eb', '#fef3ee', '#fff4ef', '#ffe8dd', '#edf4ff', '#eaf0ff', '#f5f8fc', '#eaf2fc', '#e0f2fe', '#f0f9ff', '#eef3fd', '#bae6fd', '#fdba74'], bg: 'accent-tint', fg: 'accent-fg', line: 'accent-line' },
  // Status
  { hex: ['#10b981', '#059669', '#16a34a', '#22c55e', '#047857', '#15803d', '#065f46', '#166534', '#138a57', '#14532d', '#087443', '#256b53', '#176b4a', '#17845d', '#18724e'], bg: null, fg: 'ok', line: 'ok-line' },
  { hex: ['#ecfdf5', '#d1fae5', '#dcfce7', '#f0fdf4', '#bbf7d0', '#a7f3d0', '#e8f7ef', '#6ee7b7', '#86efac', '#e9f7ef', '#f0f8f4'], bg: 'ok-bg', fg: 'ok', line: 'ok-line' },
  { hex: ['#ef4444', '#dc2626', '#b91c1c', '#991b1b', '#e11d48', '#be123c', '#f43f5e', '#7f1d1d', '#8d3333', '#b42318'], bg: null, fg: 'bad', line: 'bad-line' },
  { hex: ['#fef2f2', '#fee2e2', '#fecaca', '#fff1f2', '#ffe4e6', '#fecdd3', '#fca5a5', '#efb4b4', '#f4c7c3', '#fef3f2'], bg: 'bad-bg', fg: 'bad', line: 'bad-line' },
  { hex: ['#f59e0b', '#d97706', '#b45309', '#92400e', '#ca8a04', '#eab308', '#a16207', '#854d0e', '#78350f', '#9a5b00', '#785318'], bg: null, fg: 'warn', line: 'warn-line' },
  { hex: ['#fffbeb', '#fef3c7', '#fde68a', '#fef9c3', '#fefce8', '#fcd34d', '#fef08a', '#f2d49a', '#fff9eb', '#fff6e5'], bg: 'warn-bg', fg: 'warn', line: 'warn-line' },
  { hex: ['#8b5cf6', '#7c3aed', '#6d28d9', '#a855f7', '#9333ea', '#5b21b6', '#7e22ce', '#6b21a8', '#581c87', '#4c1d95', '#be185d'], bg: null, fg: 'violet', line: 'violet-line' },
  { hex: ['#f5f3ff', '#ede9fe', '#faf5ff', '#f3e8ff', '#ddd6fe', '#e9d5ff', '#c4b5fd', '#fdf2f8', '#fbcfe8'], bg: 'violet-bg', fg: 'violet', line: 'violet-line' },
  { hex: ['#0891b2', '#06b6d4', '#14b8a6', '#0d9488', '#0e7490', '#0f766e'], bg: null, fg: 'info', line: 'info-line' },
  { hex: ['#ecfeff', '#cffafe', '#f0fdfa', '#ccfbf1'], bg: 'info-bg', fg: 'info', line: 'info-line' },
];

const LOOKUP = new Map();
FAMILIES.forEach((family) => family.hex.forEach((h) => LOOKUP.set(h.toLowerCase(), family)));

/**
 * Fallback for colours not listed above: pick the family by hue / saturation /
 * lightness (near-greys by lightness, tints vs solids for chromatic colours).
 */
const byFirst = (hex) => LOOKUP.get(hex);
function classify(hex) {
  let h = hex.replace('#', '').toLowerCase();
  if (!/^[0-9a-f]{3}([0-9a-f]{3})?$/.test(h)) return null;
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const s = max === min ? 0 : (l > 0.5 ? (max - min) / (2 - max - min) : (max - min) / (max + min));
  let hue = 0;
  if (max !== min) {
    if (max === r) hue = ((g - b) / (max - min)) % 6;
    else if (max === g) hue = (b - r) / (max - min) + 2;
    else hue = (r - g) / (max - min) + 4;
    hue = (hue * 60 + 360) % 360;
  }
  if (s < 0.28 || (l > 0.9 && s < 0.5 && hue > 180 && hue < 260)) {
    if (l > 0.965) return byFirst('#f8fafc');
    if (l > 0.935) return byFirst('#f1f5f9');
    if (l > 0.86) return byFirst('#e2e8f0');
    if (l > 0.75) return byFirst('#cbd5e1');
    if (l > 0.55) return byFirst('#94a3b8');
    if (l > 0.4) return byFirst('#64748b');
    if (l > 0.24) return byFirst('#475569');
    return byFirst('#0f172a');
  }
  const tint = l > 0.86;
  if (hue < 15 || hue >= 335) return byFirst(tint ? '#fef2f2' : '#dc2626');
  if (hue < 28) return byFirst(tint ? '#fff7ed' : '#ea580c');
  if (hue < 62) return byFirst(tint ? '#fffbeb' : '#d97706');
  if (hue < 170) return byFirst(tint ? '#ecfdf5' : '#059669');
  if (hue < 195) return byFirst(tint ? '#ecfeff' : '#0891b2');
  if (hue < 258) return byFirst(tint ? '#eff6ff' : '#2563eb');
  return byFirst(tint ? '#f5f3ff' : '#7c3aed');
}

const BG_PROPS = /^(background|backgroundColor|background-color|bg|bgColor|surface|fill)$/i;
const FG_PROPS = /^(color|text|textColor|fg|iconColor|stroke|caretColor|caret-color)$/i;
const LINE_PROPS = /^(border|borderColor|border-color|borderTop|borderBottom|borderLeft|borderRight|border-top|border-bottom|border-left|border-right|borderTopColor|borderBottomColor|borderLeftColor|borderRightColor|outline|outlineColor|outline-color|ring|line|divider|accent)$/i;

const roleOf = (prop) => (BG_PROPS.test(prop) ? 'bg' : FG_PROPS.test(prop) ? 'fg' : LINE_PROPS.test(prop) ? 'line' : null);

const HEX_RE = /#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b|\bwhite\b/g;

function replaceColours(value, role, prop, stats) {
  return value.replace(HEX_RE, (match, offset, whole) => {
    // already wrapped: var(--pa-x, #abc)
    if (whole.slice(Math.max(0, offset - 40), offset).match(/var\(--pa-[\w-]+,\s*$/)) return match;
    const family = LOOKUP.get(match.toLowerCase()) || classify(match);
    if (!family) { stats.unknown.add(`${prop}: ${match}`); return match; }
    let token = family[role];
    if (role === 'bg' && /color/i.test(prop) && family.bgColor) token = family.bgColor;
    // --surface-1 is itself a gradient: inside another gradient use the solid one
    if (token === 'surface-1' && /gradient\(/.test(whole)) token = 'surface-1-solid';
    if (!token) return match;
    stats.count += 1;
    return `var(--pa-${token}, ${match})`;
  });
}

function transformJs(src, stats) {
  // Scan `prop:` keys; for colour props rewrite string literals in the value
  // expression (up to the next comma / newline / closing brace). Scanning
  // resumes right after each colon so nested keys are still visited.
  const keyRe = /\b([A-Za-z]+)(\s*:\s*)/g;
  let out = '';
  let last = 0;
  let match;
  while ((match = keyRe.exec(src))) {
    const [, prop] = match;
    const role = roleOf(prop);
    if (!role) continue;
    const start = match.index + match[0].length;
    const end = src.slice(start).search(/[,\n}]/);
    const stop = end === -1 ? src.length : start + end;
    const expr = src.slice(start, stop);
    HEX_RE.lastIndex = 0;
    if (!HEX_RE.test(expr)) { HEX_RE.lastIndex = 0; continue; }
    HEX_RE.lastIndex = 0;
    const next = expr.replace(/(['"`])((?:\\.|(?!\1).)*)\1/g, (lit, q, body) => q + replaceColours(body, role, prop, stats) + q);
    out += src.slice(last, start) + next;
    last = stop;
    keyRe.lastIndex = stop;
  }
  return out + src.slice(last);
}

function transformCss(src, stats) {
  return src.replace(/(^|[;{\s])([a-z-]+)(\s*:\s*)([^;{}]+)/g, (full, pre, prop, sep, value) => {
    if (prop.startsWith('--')) return full;
    const role = roleOf(prop);
    if (!role) return full;
    return pre + prop + sep + replaceColours(value, role, prop, stats);
  });
}

function walk(target, out = []) {
  const stat = fs.statSync(target);
  if (stat.isDirectory()) fs.readdirSync(target).forEach((f) => walk(path.join(target, f), out));
  else if (/\.(jsx?|css)$/.test(target)) out.push(target);
  return out;
}

const files = targets.flatMap((t) => walk(t));
let total = 0;
files.forEach((file) => {
  const src = fs.readFileSync(file, 'utf8');
  const stats = { count: 0, unknown: new Set() };
  const next = file.endsWith('.css') ? transformCss(src, stats) : transformJs(src, stats);
  total += stats.count;
  if (stats.count || stats.unknown.size) {
    console.log(`${stats.count.toString().padStart(4)}  ${path.relative(process.cwd(), file)}${stats.unknown.size ? `   unmapped: ${[...stats.unknown].slice(0, 8).join(' | ')}` : ''}`);
  }
  if (WRITE && next !== src) fs.writeFileSync(file, next);
});
console.log(`\n${WRITE ? 'rewrote' : 'would rewrite'} ${total} colour literals in ${files.length} files`);
