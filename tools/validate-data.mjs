#!/usr/bin/env node
/**
 * Validates the FAQ data files. Run from the project root:
 *     node tools/validate-data.mjs
 *
 * Checks:
 *  - every language file parses and has the same FAQ IDs as en.json
 *  - every UI label and category exists in every language
 *  - resolution step counts and image counts match English
 *  - every referenced image file exists
 *  - every frequently_accessed ID exists
 * Untranslated fields (missing / empty) are listed as warnings, not errors,
 * because the website falls back to English for them.
 */
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const load = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));

let errors = 0, warnings = 0;
const err = (m) => { errors++; console.log('  ✗ ' + m); };
const warn = (m) => { warnings++; console.log('  ! ' + m); };
const isWeb = (src) => /^https?:\/\//.test(src || '');  // pictures linked from the content sheet (e.g. Google Drive)
const empty = (v) => v == null || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && !v.length);

const config = load('data/config.json');
const en = load('data/en.json');
const enIds = en.faqs.map((f) => f.faq_id);
const catIds = config.categories.map((c) => c.id);

console.log('English source: ' + en.faqs.length + ' FAQs, ' + catIds.length + ' categories');
if (new Set(enIds).size !== enIds.length) err('duplicate faq_id in en.json');
for (const f of en.faqs) {
  if (!catIds.includes(f.category)) err(`${f.faq_id}: unknown category "${f.category}"`);
  for (const im of f.images || []) if (!isWeb(im.src) && !existsSync(join(root, im.src))) err(`${f.faq_id}: missing image ${im.src}`);
  for (const [n, im] of Object.entries(f.step_images || {})) {
    const k = Number(n);
    if (!Number.isInteger(k) || k < 1 || k > (f.resolution || []).length) err(`${f.faq_id}: step_images "${n}" is not a step number (1–${(f.resolution || []).length})`);
    if (!im || empty(im.src)) err(`${f.faq_id}: step_images "${n}" has no src`);
    else if (!isWeb(im.src) && !existsSync(join(root, im.src))) err(`${f.faq_id}: missing step image ${im.src}`);
    if (im && empty(im.caption)) warn(`${f.faq_id}: step_images "${n}" has no caption (used as alt text)`);
  }
  if (empty(f.question)) err(`${f.faq_id}: empty question`);
  if (empty(f.simple_title)) warn(`${f.faq_id}: no simple_title — the original question is shown as the title`);
}
for (const c of config.categories) if (!isWeb(c.icon) && !existsSync(join(root, c.icon))) err(`category ${c.id}: missing icon ${c.icon}`);
for (const id of config.frequently_accessed || []) if (!enIds.includes(id)) err(`frequently_accessed: unknown ${id}`);

for (const lang of config.languages) {
  console.log(`\n[${lang.code}] ${lang.label} — ${lang.file}`);
  let d;
  try { d = load(lang.file); } catch (e) { err('cannot read/parse: ' + e.message); continue; }
  if (lang.code !== 'en' && d.meta?.translation_status) console.log('  status: ' + d.meta.translation_status);

  for (const k of Object.keys(en.ui)) if (empty(d.ui?.[k])) warn(`ui.${k} not translated`);
  for (const id of catIds) if (empty(d.categories?.[id]?.name)) warn(`category ${id} name not translated`);

  const byId = Object.fromEntries((d.faqs || []).map((f) => [f.faq_id, f]));
  for (const id of Object.keys(byId)) if (!enIds.includes(id)) err(`${id} does not exist in en.json`);
  for (const ef of en.faqs) {
    const tf = byId[ef.faq_id];
    if (!tf) { warn(`${ef.faq_id} missing — English will be shown`); continue; }
    for (const k of ['question', 'simple_title', 'issue', 'resolution', 'resolution_title', 'additional_steps', 'description']) {
      if (!empty(ef[k]) && empty(tf[k])) warn(`${ef.faq_id}.${k} not translated`);
    }
    if (!empty(tf.resolution) && tf.resolution.length !== ef.resolution.length)
      err(`${ef.faq_id}: ${tf.resolution.length} resolution steps, English has ${ef.resolution.length}`);
    if (tf.images && tf.images.length !== (ef.images || []).length)
      err(`${ef.faq_id}: ${tf.images.length} images, English has ${(ef.images || []).length}`);
    if (tf.category && tf.category !== ef.category) err(`${ef.faq_id}: category differs from English`);
  }
}

console.log(`\n${errors} error(s), ${warnings} warning(s)`);
process.exit(errors ? 1 : 0);
