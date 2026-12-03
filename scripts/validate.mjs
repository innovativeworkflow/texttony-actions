import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

export const MAX_LINK_BYTES = 8192;
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
// GitHub's rule: 1-39 letters, digits and single hyphens, not starting or ending with a hyphen.
const HANDLE = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;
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
// Every scalar has the White_Space property, as in the apps. `trim()` would also strip U+FEFF.
const blank = (s) => /^\p{White_Space}*$/u.test(s);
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

function checkText(errors, doc, key, max, { singleLine }) {
  const value = doc[key];
  if (typeof value !== 'string') {
    errors.push(`${key}: must be a string`);
    return;
  }
  if (blank(value)) errors.push(`${key}: must not be blank`);
  else if (scalars(value) > max) errors.push(`${key}: ${scalars(value)} characters, the limit is ${max}`);
  if (singleLine && !oneLine(value)) errors.push(`${key}: must be one line`);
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
  if (present('title')) checkText(errors, doc, 'title', 40, { singleLine: true });
  if (present('description')) checkText(errors, doc, 'description', 100, { singleLine: true });
  if (present('instruction')) checkText(errors, doc, 'instruction', 1500, { singleLine: false });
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

/** Category slugs from categories.yml, and error messages for the file. */
export function validateCategories(raw) {
  if (!Array.isArray(raw)) return { slugs: [], errors: ['must be a list'] };
  const errors = [];
  const slugs = [];
  raw.forEach((c, i) => {
    const where = `entry ${i + 1}`;
    if (typeof c !== 'object' || c === null || Array.isArray(c)) {
      errors.push(`${where}: must be a mapping with slug and name`);
      return;
    }
    for (const key of Object.keys(c)) {
      if (key !== 'slug' && key !== 'name') errors.push(`${where}: ${key}: unknown field`);
    }
    if (typeof c.name !== 'string' || blank(c.name)) errors.push(`${where}: name must be a non-blank string`);
    if (typeof c.slug !== 'string' || !SLUG.test(c.slug)) {
      errors.push(`${where}: slug must be lowercase a-z, 0-9 and single hyphens`);
      return;
    }
    if (slugs.includes(c.slug)) errors.push(`${where}: duplicate slug "${c.slug}"`);
    else slugs.push(c.slug);
  });
  return { slugs, errors };
}

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

/** Validates categories.yml and every entry of actions/ under `root`; returns `<file>: <message>` lines. */
export function validateRepo(root = ROOT) {
  const lines = [];
  let categories;
  try {
    const result = validateCategories(parse(readFileSync(join(root, 'categories.yml'), 'utf8')));
    for (const message of result.errors) lines.push(`categories.yml: ${message}`);
    categories = result.slugs;
  } catch (e) {
    return [`categories.yml: ${e.message}`];
  }
  const ctx = {
    icons: readJson(join(root, 'schema/icons.json')),
    colors: readJson(join(root, 'schema/colors.json')),
    categories,
  };
  const dir = join(root, 'actions');
  const used = new Set();
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const file = entry.name;
    const label = `actions/${file}`;
    if (!entry.isFile() || !file.endsWith('.yml')) {
      lines.push(`${label}: only .yml files belong in actions/, with no folders or links`);
      continue;
    }
    let doc;
    try {
      doc = parse(readFileSync(join(dir, file), 'utf8'));
    } catch (e) {
      lines.push(`${label}: not valid YAML (${e.message.split('\n')[0]})`);
      continue;
    }
    for (const message of validateAction(file.replace(/\.yml$/, ''), doc, ctx)) lines.push(`${label}: ${message}`);
    if (typeof doc?.category === 'string') used.add(doc.category);
  }
  for (const slug of categories) {
    if (!used.has(slug)) lines.push(`categories.yml: "${slug}" has no actions`);
  }
  return lines;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const lines = validateRepo();
  if (lines.length > 0) {
    console.error(lines.join('\n'));
    process.exit(1);
  }
  console.log(`${readdirSync(join(ROOT, 'actions')).length} actions valid`);
}
