#!/usr/bin/env node
/**
 * Copies the content sheet into data/*.json and data/config.json.
 *
 * The website already reads the sheet live (js/sheet.js). This snapshot is the
 * backup it shows when the sheet can't be reached, and lets the data checks and
 * tests run on exactly what teachers see. Run it from the project root:
 *
 *     node tools/sheet-sync.mjs                       # the URLs in data/config.json → "sheet"
 *     node tools/sheet-sync.mjs --problems Problems.csv --topics Topics.csv   # files or URLs
 *     node tools/sheet-sync.mjs --check               # only report problems, write nothing
 *
 * Nothing is written if the sheet can't be read or has no problems that can be shown.
 * UI text (labels, buttons) and meta stay in the JSON files: they are not in the sheet.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const FaqSheet = require(join(root, 'js/sheet.js'));

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i === -1 ? null : args[i + 1]; };
const checkOnly = args.includes('--check');

const loadJSON = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const config = loadJSON('data/config.json');
const problemsSrc = opt('--problems') || config.sheet?.problems_csv;
const topicsSrc = opt('--topics') || config.sheet?.topics_csv;

if (!problemsSrc) {
  console.log('No content sheet set up yet. Set "sheet": { "problems_csv": "...", "topics_csv": "..." } in data/config.json, or pass --problems.');
  process.exit(0); // not set up yet: nothing to do
}

async function read(src) {
  if (/^https?:\/\//.test(src)) {
    const r = await fetch(src, { redirect: 'follow' });
    if (!r.ok) throw new Error(`${src} → HTTP ${r.status}`);
    return r.text();
  }
  return readFileSync(src, 'utf8');
}

let problemsCsv, topicsCsv = '';
try {
  problemsCsv = await read(problemsSrc);
  if (topicsSrc) topicsCsv = await read(topicsSrc);
} catch (e) {
  console.error('Could not read the sheet: ' + e.message);
  process.exit(1);
}

const en = loadJSON('data/en.json');
const fallback = {};
for (const c of config.categories) {
  fallback[c.id.toLowerCase()] = c.id;
  const n = en.categories?.[c.id]?.name;
  if (n) fallback[n.toLowerCase()] = c.id;
}
const built = FaqSheet.build(problemsCsv, topicsCsv, config.languages, fallback);

console.log(`Sheet: ${built.faqs.en.length} problems shown` + (built.topics ? `, ${built.topics.length} topics` : ''));
for (const l of config.languages) if (l.code !== 'en') console.log(`  ${l.label}: ${built.faqs[l.code]?.length || 0} translated`);
if (built.warnings.length) {
  console.log(`\n${built.warnings.length} row(s) need attention:`);
  for (const w of built.warnings) console.log('  ! ' + w);
}
if (!built.faqs.en.length) { console.error('\nNo problems can be shown — nothing written.'); process.exit(1); }
if (checkOnly) process.exit(0);

for (const l of config.languages) {
  const d = loadJSON(l.file);
  d.faqs = built.faqs[l.code] || [];
  if (built.categories) {
    const cats = {};
    for (const [id, v] of Object.entries(built.categories[l.code] || {})) if (Object.keys(v).length) cats[id] = v;
    d.categories = cats;
  }
  writeFileSync(join(root, l.file), JSON.stringify(d, null, 2) + '\n');
}
if (built.topics) config.categories = built.topics;
config.frequently_accessed = built.common;
writeFileSync(join(root, 'data/config.json'), JSON.stringify(config, null, 2) + '\n');
console.log('\nUpdated data/*.json and data/config.json. Running the data checks…\n');

const v = spawnSync(process.execPath, [join(root, 'tools/validate-data.mjs')], { stdio: 'inherit' });
process.exit(v.status ?? 1);
