import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildLink, validateAction } from './validate.mjs';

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
