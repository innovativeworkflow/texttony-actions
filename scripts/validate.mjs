import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

export const MAX_LINK_BYTES = 8192;
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const HANDLE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const KEYS = [
  'title',
  'description',
  'instruction',
  'icon',
  'color',
  'readyToUse',
  'keepLanguage',
  'category',
  'author',
];
const REQUIRED = ['title', 'description', 'instruction', 'icon', 'color', 'category', 'author'];

const scalars = (s) => [...s].length;
const blank = (s) => s.trim() === '';
const oneLine = (s) => !/[\n\r]/.test(s);
// Characters the apps' confirm sheet would not show: format (except U+200D, which joins emoji), private use,
// variation selectors supplement and Hangul fillers. Unassigned code points pass, as in the apps.
const HIDDEN = /(?!\u200D)[\p{Cf}\p{Co}\u{E0100}-\u{E01EF}\u115F\u1160\u3164\uFFA0]/u;
const CONTROL_ONE_LINE = /(?![\n\r])[\p{Cc}\u2028\u2029]/u;
const CONTROL = /(?![\t\n\r])\p{Cc}/u;

/** The `texttony://add-action` link for an action's link fields, as the apps build it. */
export function buildLink(action) {
  const json = JSON.stringify({
    title: action.title,
    icon: action.icon,
    color: action.color,
    instruction: action.instruction,
    readyToUse: action.readyToUse ?? true,
    keepLanguage: action.keepLanguage ?? true,
  });
  const d = Buffer.from(json, 'utf8').toString('base64url');
  return `texttony://add-action?v=1&d=${d}`;
}

function checkText(errors, doc, key, max, { singleLine, inLink = false }) {
  const value = doc[key];
  if (typeof value !== 'string') {
    errors.push(`${key}: must be a string`);
    return;
  }
  if (blank(value)) errors.push(`${key}: must not be blank`);
  else if (scalars(value) > max) errors.push(`${key}: ${scalars(value)} characters, the limit is ${max}`);
  if (singleLine && !oneLine(value)) errors.push(`${key}: must be one line`);
  if (!inLink) return;
  if (HIDDEN.test(value) || (singleLine ? CONTROL_ONE_LINE : CONTROL).test(value)) {
    errors.push(`${key}: contains an invisible or control character`);
  }
  if (value.includes('{{')) errors.push(`${key}: must not contain "{{"`);
}

/** Error messages for one action file; empty means valid. */
export function validateAction(slug, doc, ctx) {
  const errors = [];
  if (!SLUG.test(slug) || slug.length < 3 || slug.length > 40) {
    errors.push(`file name: "${slug}" is not a valid slug (lowercase a-z, 0-9 and single hyphens, 3-40 characters)`);
  }
  if (typeof doc !== 'object' || doc === null || Array.isArray(doc)) {
    errors.push('the file must be a mapping of fields');
    return errors;
  }
  for (const key of Object.keys(doc)) {
    if (!KEYS.includes(key)) errors.push(`${key}: unknown field`);
  }
  for (const key of REQUIRED) {
    if (!(key in doc)) errors.push(`${key}: missing`);
  }
  const present = (key) => key in doc;
  if (present('title')) checkText(errors, doc, 'title', 40, { singleLine: true, inLink: true });
  if (present('description')) checkText(errors, doc, 'description', 100, { singleLine: true });
  if (present('instruction')) checkText(errors, doc, 'instruction', 1500, { singleLine: false, inLink: true });
  if (present('icon')) {
    if (typeof doc.icon !== 'string') errors.push('icon: must be a string');
    else if (!ctx.icons.includes(doc.icon)) errors.push(`icon: "${doc.icon}" is not in schema/icons.json`);
  }
  if (present('color')) {
    if (typeof doc.color !== 'string') errors.push('color: must be a string');
    else if (!ctx.colors.includes(doc.color)) errors.push(`color: "${doc.color}" is not one of ${ctx.colors.join(', ')}`);
  }
  if (present('category')) {
    if (typeof doc.category !== 'string') errors.push('category: must be a string');
    else if (!ctx.categories.includes(doc.category)) {
      errors.push(`category: "${doc.category}" is not one of ${ctx.categories.join(', ')}`);
    }
  }
  if (present('author')) {
    if (typeof doc.author !== 'string') errors.push('author: must be a string');
    else if (!HANDLE.test(doc.author)) errors.push('author: must be a GitHub handle, without "@"');
  }
  for (const key of ['readyToUse', 'keepLanguage']) {
    if (present(key) && typeof doc[key] !== 'boolean') errors.push(`${key}: must be true or false`);
  }
  if (errors.length === 0) {
    const bytes = Buffer.byteLength(buildLink(doc), 'utf8');
    if (bytes > MAX_LINK_BYTES) errors.push(`the Add to TextTony link would be ${bytes} bytes, the limit is 8,192`);
  }
  return errors;
}

function readJson(relative) {
  return JSON.parse(readFileSync(new URL(relative, import.meta.url), 'utf8'));
}

/** Validates every file in actions/; returns `actions/<slug>.yml: <message>` lines. */
export function validateRepo() {
  const lines = [];
  let categories;
  try {
    categories = parse(readFileSync(new URL('../categories.yml', import.meta.url), 'utf8')).map((c) => c.slug);
  } catch (e) {
    return [`categories.yml: ${e.message}`];
  }
  const ctx = { icons: readJson('../schema/icons.json'), colors: readJson('../schema/colors.json'), categories };
  const dir = new URL('../actions/', import.meta.url);
  const files = readdirSync(dir).sort();
  const slugs = new Set();
  for (const file of files) {
    const slug = file.replace(/\.yml$/, '');
    const label = `actions/${file}`;
    if (!file.endsWith('.yml')) {
      lines.push(`${label}: only .yml files belong in actions/`);
      continue;
    }
    if (slugs.has(slug)) lines.push(`${label}: duplicate slug`);
    slugs.add(slug);
    let doc;
    try {
      doc = parse(readFileSync(new URL(file, dir), 'utf8'));
    } catch (e) {
      lines.push(`${label}: not valid YAML (${e.message.split('\n')[0]})`);
      continue;
    }
    for (const message of validateAction(slug, doc, ctx)) lines.push(`${label}: ${message}`);
  }
  return lines;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const lines = validateRepo();
  if (lines.length > 0) {
    console.error(lines.join('\n'));
    process.exit(1);
  }
  console.log(`${readdirSync(new URL('../actions/', import.meta.url)).length} actions valid`);
}
