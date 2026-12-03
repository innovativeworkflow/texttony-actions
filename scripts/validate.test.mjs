import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { buildLink, validateAction, validateCategories, validateRepo } from './validate.mjs';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const ctx = {
  icons: read('../schema/icons.json'),
  colors: read('../schema/colors.json'),
  categories: ['writing', 'email', 'code-docs', 'social', 'translate', 'study'],
};

const valid = () => ({
  title: 'Fix grammar',
  description: 'Fixes spelling and grammar.',
  instruction: 'Fix spelling and grammar. Keep my wording.',
  icon: 'pencil',
  color: 'blue',
  readyToUse: true,
  keepLanguage: true,
  category: 'writing',
  author: 'octocat',
});

test('a valid action has no errors', () => {
  assert.deepEqual(validateAction('fix-grammar', valid(), ctx), []);
});

test('limits fixture', () => {
  for (const c of read('../test/limits.json')) {
    const doc = { ...valid(), title: c.title, instruction: c.instruction };
    const errors = validateAction('fix-grammar', doc, ctx);
    assert.equal(errors.length === 0, c.valid, `${c.name}: ${errors.join('; ')}`);
  }
});

test('sample fixture link is reproduced exactly', () => {
  const sample = read('../test/sample.json');
  assert.equal(buildLink(sample.action), sample.link);
});

test('unknown key is refused', () => {
  const errors = validateAction('fix-grammar', { ...valid(), hotkey: 'cmd+k' }, ctx);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /hotkey/);
});

test('wrong types are refused', () => {
  assert.notEqual(validateAction('fix-grammar', { ...valid(), title: 5 }, ctx).length, 0);
  assert.notEqual(validateAction('fix-grammar', { ...valid(), readyToUse: 'yes' }, ctx).length, 0);
  assert.notEqual(validateAction('fix-grammar', { ...valid(), keepLanguage: 1 }, ctx).length, 0);
  assert.notEqual(validateAction('fix-grammar', 'text', ctx).length, 0);
  assert.notEqual(validateAction('fix-grammar', null, ctx).length, 0);
  assert.notEqual(validateAction('fix-grammar', [], ctx).length, 0);
});

test('missing required keys are refused, booleans default to true', () => {
  const doc = valid();
  delete doc.readyToUse;
  delete doc.keepLanguage;
  assert.deepEqual(validateAction('fix-grammar', doc, ctx), []);
  for (const key of ['title', 'description', 'instruction', 'icon', 'color', 'category', 'author']) {
    const d = valid();
    delete d[key];
    assert.notEqual(validateAction('fix-grammar', d, ctx).length, 0, key);
  }
});

test('bad slugs are refused', () => {
  for (const slug of ['ab', 'Fix-grammar', 'fix_grammar', '-fix', 'fix-', 'fix--grammar', 'a'.repeat(41), 'fix grammar']) {
    assert.notEqual(validateAction(slug, valid(), ctx).length, 0, slug);
  }
  for (const slug of ['abc', 'fix-grammar', 'a1-b2', 'a'.repeat(40)]) {
    assert.deepEqual(validateAction(slug, valid(), ctx), [], slug);
  }
});

test('unknown category, icon and colour are refused', () => {
  assert.notEqual(validateAction('fix-grammar', { ...valid(), category: 'poetry' }, ctx).length, 0);
  assert.notEqual(validateAction('fix-grammar', { ...valid(), icon: 'rocket' }, ctx).length, 0);
  assert.notEqual(validateAction('fix-grammar', { ...valid(), color: 'teal' }, ctx).length, 0);
  assert.deepEqual(validateAction('fix-grammar', { ...valid(), icon: '' }, ctx), []);
});

test('description and author rules', () => {
  assert.notEqual(validateAction('fix-grammar', { ...valid(), description: 'a'.repeat(101) }, ctx).length, 0);
  assert.deepEqual(validateAction('fix-grammar', { ...valid(), description: 'a'.repeat(100) }, ctx), []);
  assert.notEqual(validateAction('fix-grammar', { ...valid(), description: 'two\nlines' }, ctx).length, 0);
  assert.notEqual(validateAction('fix-grammar', { ...valid(), author: ' ' }, ctx).length, 0);
});

test('a link over 8 KB is refused', () => {
  // 40 + 1,500 four-byte emoji make about 6,250 bytes of JSON, so the base64url link passes 8,192 bytes.
  const doc = { ...valid(), title: '😀'.repeat(40), instruction: '😀'.repeat(1500) };
  const errors = validateAction('fix-grammar', doc, ctx);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /8,192/);
});

test('buildLink escapes only quote, backslash and control characters', () => {
  const link = buildLink({
    title: 'T',
    icon: '',
    color: 'blue',
    instruction: 'a/b "q" \\ \n \u0001 é',
    readyToUse: false,
    keepLanguage: true,
  });
  const d = new URL(link).searchParams.get('d');
  const json = Buffer.from(d, 'base64url').toString('utf8');
  assert.equal(
    json,
    '{"title":"T","icon":"","color":"blue","instruction":"a/b \\"q\\" \\\\ \\n \\u0001 é","readyToUse":false,"keepLanguage":true}',
  );
  assert.doesNotMatch(d, /[=+/]/);
});

test('author follows GitHub handle rules', () => {
  for (const author of ['a', 'octocat', 'octo-cat', 'a1-b2-c3', 'A'.repeat(39)]) {
    assert.deepEqual(validateAction('fix-grammar', { ...valid(), author }, ctx), [], author);
  }
  for (const author of ['', '-octocat', 'octocat-', 'octo--cat', 'octo_cat', '@octocat', 'A'.repeat(40), 'octo cat']) {
    assert.notEqual(validateAction('fix-grammar', { ...valid(), author }, ctx).length, 0, author);
  }
});

test('description refuses the title character rules', () => {
  for (const description of ['Zero\u200bwidth', 'Right \u202eleft', 'Private \ue000', 'Bell \u0007', 'Tab\there', 'Line\u2028sep', 'Hi {{name}}', 'Filler\u3164']) {
    assert.notEqual(validateAction('fix-grammar', { ...valid(), description }, ctx).length, 0, JSON.stringify(description));
  }
  for (const description of ['Coder 👩\u200d💻 friendly', 'Keeps {placeholders} as they are.']) {
    assert.deepEqual(validateAction('fix-grammar', { ...valid(), description }, ctx), [], description);
  }
});

test('blank means only White_Space characters', () => {
  for (const description of ['\u3000', ' \u00a0\u2003', '']) {
    assert.match(validateAction('fix-grammar', { ...valid(), description }, ctx).join(), /blank/, JSON.stringify(description));
  }
  // U+FEFF is not White_Space: it is refused as an invisible character, not as blank.
  assert.doesNotMatch(validateAction('fix-grammar', { ...valid(), title: '\ufeff' }, ctx).join(), /blank/);
  assert.match(validateAction('fix-grammar', { ...valid(), title: '\ufeff' }, ctx).join(), /invisible/);
});

test('schema/colors.json lists the nine ActionColor values in order', () => {
  assert.deepEqual(read('../schema/colors.json'), [
    'monochrome',
    'blue',
    'purple',
    'pink',
    'red',
    'orange',
    'green',
    'indigo',
    'brown',
  ]);
});

test('categories.yml entries need a unique slug and a name', () => {
  assert.deepEqual(validateCategories([{ slug: 'writing', name: 'Writing' }]), { slugs: ['writing'], errors: [] });
  assert.match(validateCategories({ slug: 'writing' }).errors.join(), /list/);
  assert.match(validateCategories([{ slug: 'a-b', name: 'A' }, { slug: 'a-b', name: 'B' }]).errors.join(), /duplicate/);
  assert.match(validateCategories([{ slug: 'Writing', name: 'W' }]).errors.join(), /slug/);
  assert.match(validateCategories([{ slug: 'writing' }]).errors.join(), /name/);
  assert.match(validateCategories([{ slug: 'writing', name: 'W', icon: 'x' }]).errors.join(), /icon: unknown field/);
  assert.match(validateCategories(['writing']).errors.join(), /mapping/);
});

const REPO = fileURLToPath(new URL('..', import.meta.url));
const yamlOf = (doc) => Object.entries(doc).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join('\n');

function repoWith(categories, files) {
  const root = mkdtempSync(join(tmpdir(), 'actions-'));
  cpSync(join(REPO, 'schema'), join(root, 'schema'), { recursive: true });
  mkdirSync(join(root, 'actions'));
  writeFileSync(join(root, 'categories.yml'), categories.map((c) => `- slug: ${c}\n  name: ${c}\n`).join(''));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(root, 'actions', name), text);
  return root;
}

test('the repo itself is valid', () => {
  assert.deepEqual(validateRepo(), []);
});

test('validateRepo refuses unknown and unused categories', () => {
  const root = repoWith(['writing', 'email'], { 'fix-grammar.yml': yamlOf(valid()) });
  try {
    assert.deepEqual(validateRepo(root), ['categories.yml: "email" has no actions']);
    writeFileSync(join(root, 'actions', 'other.yml'), yamlOf({ ...valid(), category: 'poetry' }));
    assert.match(validateRepo(root).join('\n'), /actions\/other\.yml: category: "poetry" is not one of writing, email/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('validateRepo refuses folders, links and non-.yml files under actions/', () => {
  const root = repoWith(['writing'], { 'fix-grammar.yml': yamlOf(valid()), 'notes.txt': 'x', 'other.yaml': yamlOf(valid()) });
  try {
    mkdirSync(join(root, 'actions', 'nested.yml'));
    writeFileSync(join(root, 'actions', 'nested.yml', 'inner.yml'), yamlOf(valid()));
    symlinkSync(join(root, 'actions', 'fix-grammar.yml'), join(root, 'actions', 'link.yml'));
    const lines = validateRepo(root);
    for (const name of ['link.yml', 'nested.yml', 'notes.txt', 'other.yaml']) {
      assert.ok(lines.includes(`actions/${name}: only .yml files belong in actions/, with no folders or links`), name);
    }
    assert.equal(lines.length, 4);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
