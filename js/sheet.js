/* =========================================================
   Content sheet → FAQ data.
   Turns the two tabs of the content sheet (exported or published as CSV)
   into the same data shape as data/<lang>.json, so the site can show
   problems added to the sheet without anyone editing JSON.

   Used in the browser (window.FaqSheet) and by tools/sheet-sync.mjs (require).
   No dependencies.

   Problems tab: one row per problem per language.
     English row  = the problem itself (required).
     Other rows   = translations; any empty cell falls back to English.
   Topics tab: one row per topic, with name/description columns per language.
   ========================================================= */
(function (root) {
  'use strict';

  /* ---------- CSV (RFC 4180: quoted fields, "" escapes, newlines inside quotes) ---------- */
  function parseCSV(text) {
    text = String(text || '').replace(/^﻿/, '');
    var rows = [], row = [], field = '', i = 0, q = false, c;
    while (i < text.length) {
      c = text[i];
      if (q) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
          q = false; i++; continue;
        }
        field += c; i++; continue;
      }
      if (c === '"') { q = true; i++; continue; }
      if (c === ',') { row.push(field); field = ''; i++; continue; }
      if (c === '\r') { i++; continue; }
      if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; continue; }
      field += c; i++;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows;
  }

  /* Header text → key: lower case, letters and digits only ("Show on site" → "showonsite"). */
  function key(h) { return String(h || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }

  /* Rows as objects keyed by normalised header; remembers the sheet row number for messages. */
  function table(text) {
    var rows = parseCSV(text);
    if (!rows.length) return [];
    var head = rows[0].map(key);
    var out = [];
    for (var r = 1; r < rows.length; r++) {
      var o = { _row: r + 1 }, any = false;
      head.forEach(function (k, j) {
        if (!k) return;
        var v = (rows[r][j] || '').trim();
        o[k] = v;
        if (v) any = true;
      });
      // A row whose first cell starts with "(" or "#" is a help/comment row.
      if (any && !/^[(#]/.test((rows[r][0] || '').trim())) out.push(o);
    }
    return out;
  }

  function lines(v) {
    return String(v || '').split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
  }

  /* "Steps" cell: one step per line. Lines starting with "-", "•" or "*" are sub-points
     of the step above. A typed number ("1. ", "2) ") is removed: the site numbers steps itself. */
  function parseSteps(v) {
    var out = [];
    lines(v).forEach(function (ln) {
      var sub = ln.match(/^[-•*–]\s*(.+)$/);
      if (sub && out.length) {
        var last = out[out.length - 1];
        if (typeof last === 'string') last = out[out.length - 1] = { text: last, substeps: [] };
        last.substeps.push(sub[1].trim());
        return;
      }
      out.push((sub ? sub[1] : ln).replace(/^\d{1,2}\s*[.)]\s+/, '').trim());
    });
    return out;
  }

  /* Only web links and the site's own assets folder; anything else (e.g. javascript:) is dropped. */
  function safeUrl(u) {
    u = String(u || '').trim();
    if (/^https?:\/\/[^\s"'<>]+$/i.test(u)) return u;
    if (/^assets\/[\w\-./]+$/.test(u) && u.indexOf('..') === -1) return u;
    return '';
  }

  /* A Google Drive "share" link to a picture → a link that works inside an <img>. */
  function imageUrl(u) {
    u = safeUrl(u);
    var m = u.match(/^https:\/\/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:[^#]*&)?id=)([\w-]{10,})/);
    return m ? 'https://drive.google.com/thumbnail?id=' + m[1] + '&sz=w2000' : u;
  }

  function yes(v) { return /^(y|yes|true|1|✓|✔)$/i.test(String(v || '').trim()); }
  function no(v) { return /^(n|no|false|0|hide|hidden)$/i.test(String(v || '').trim()); }

  var LANG_NAMES = { english: 'en', telugu: 'te', kannada: 'kn', tamil: 'ta', hindi: 'hi' };
  function langResolver(languages) {
    var map = {};
    Object.keys(LANG_NAMES).forEach(function (n) { map[n] = LANG_NAMES[n]; });
    (languages || []).forEach(function (l) {
      map[l.code.toLowerCase()] = l.code;
      map[String(l.label || '').toLowerCase()] = l.code;
    });
    return function (v) {
      v = String(v || '').trim().toLowerCase();
      if (!v) return 'en';
      return map[v] || map[v.split(/[\s(]/)[0]] || null;
    };
  }
  function langName(code) {
    for (var n in LANG_NAMES) if (LANG_NAMES[n] === code) return n.charAt(0).toUpperCase() + n.slice(1);
    return code;
  }

  var ICONS = { microphone: 1, alert: 1, 'user-plus': 1, monitor: 1, wifi: 1 };
  function iconUrl(v) {
    v = String(v || '').trim().toLowerCase();
    if (!v) return 'assets/icons/alert.svg';
    if (ICONS[v]) return 'assets/icons/' + v + '.svg';
    return safeUrl(v) || 'assets/icons/alert.svg';
  }
  function slug(s) {
    return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'topic';
  }

  /* ---------- Topics tab ---------- */
  function buildTopics(text, languages, warn) {
    var rows = table(text);
    var topics = [], cats = {}, byName = {};
    (languages || []).forEach(function (l) { cats[l.code] = {}; });
    if (!cats.en) cats.en = {};
    rows.forEach(function (r) {
      var nameEn = r.nameenglish || r.name || '';
      var id = slug(r.topicid || nameEn);
      if (!nameEn && !r.topicid) return;
      if (byName[id]) { warn('Topics row ' + r._row + ': topic "' + id + '" is listed twice — this row is ignored.'); return; }
      topics.push({ id: id, icon: iconUrl(r.icon) });
      byName[id] = id;
      if (nameEn) byName[nameEn.toLowerCase()] = id;
      Object.keys(cats).forEach(function (code) {
        var ln = langName(code).toLowerCase();
        var name = code === 'en' ? nameEn : (r['name' + ln] || '');
        var desc = code === 'en' ? (r.descriptionenglish || r.description || '') : (r['description' + ln] || '');
        var c = {};
        if (name) c.name = name;
        if (desc) c.description = desc;
        if (code === 'en' && !name) c.name = id;
        cats[code][id] = c;
      });
    });
    return { topics: topics, categories: cats, lookup: byName };
  }

  /* ---------- Problems tab ---------- */
  var TEXT_COLS = {
    simple_title: 'plaintitle', question: 'originalheading', issue: 'problem',
    description: 'moredetails', resolution_title: 'fixheading'
  };

  function textFields(r) {
    var f = {};
    Object.keys(TEXT_COLS).forEach(function (k) { if (r[TEXT_COLS[k]]) f[k] = r[TEXT_COLS[k]]; });
    var steps = parseSteps(r.steps);
    if (steps.length) f.resolution = steps;
    var extra = parseSteps(r.extrasteps);
    if (extra.length || r.extrastepsheading) f.additional_steps = { title: r.extrastepsheading || '', steps: extra };
    return f;
  }

  function buildProblems(text, languages, topicLookup, warn) {
    var rows = table(text);
    var toLang = langResolver(languages);
    var en = [], trans = {}, seen = {}, common = [], commonYes = [];
    (languages || []).forEach(function (l) { if (l.code !== 'en') trans[l.code] = []; });

    // English rows first (they define the problems and their order), then translations.
    var enIds = {};
    rows.forEach(function (r) {
      var lang = toLang(r.language);
      if (lang !== 'en') return;
      var id = String(r.id || '').trim().toUpperCase().replace(/\s+/g, '_');
      if (!id) { warn('Problems row ' + r._row + ': the ID is empty — this row is not shown.'); return; }
      if (enIds[id]) { warn('Problems row ' + r._row + ': ' + id + ' already has an English row (row ' + enIds[id] + ') — this row is ignored.'); return; }
      enIds[id] = r._row;
      if (no(r.showonsite)) return; // hidden on purpose, never deleted

      var f = { faq_id: id };
      var topic = topicLookup ? topicLookup[String(r.topic || '').trim().toLowerCase()] : String(r.topic || '').trim();
      if (!topic) { warn('Problems row ' + r._row + ' (' + id + '): topic "' + (r.topic || '') + '" is not in the Topics tab — this problem is not shown.'); return; }
      f.category = topic;
      var tf = textFields(r);
      Object.keys(tf).forEach(function (k) { f[k] = tf[k]; });
      if (!f.simple_title && !f.question) { warn('Problems row ' + r._row + ' (' + id + '): needs a Plain title — this problem is not shown.'); return; }
      if (!f.resolution) f.resolution = [];
      if (!f.question) f.question = f.simple_title;
      if (r.messageonscreen) f.error_message = r.messageonscreen;

      var refs = [];
      [['video', r.videolink, r.videoname], ['document', r.guidelink, r.guidename]].forEach(function (x) {
        if (!x[1]) return;
        var u = safeUrl(x[1]);
        if (!u) { warn('Problems row ' + r._row + ' (' + id + '): the ' + (x[0] === 'video' ? 'video' : 'guide') + ' link is not a web link (it must start with https://) — it is left out.'); return; }
        refs.push({ type: x[0], label: x[2] || (x[0] === 'video' ? 'Video' : 'Guide'), url: u });
      });
      f.references = refs;
      if (!f.resolution.length && !refs.length) { warn('Problems row ' + r._row + ' (' + id + '): needs Steps (or at least a video or guide link) — this problem is not shown.'); return; }

      var caps = lines(r.screenshotcaptions);
      var imgs = [];
      lines(r.screenshotlinks).forEach(function (u, i) {
        var src = imageUrl(u);
        if (!src) { warn('Problems row ' + r._row + ' (' + id + '): screenshot "' + u + '" is not a web link — it is left out.'); return; }
        imgs.push({ src: src, caption: caps[i] || '' });
      });
      f.images = imgs;

      var si = {};
      lines(r.steppictures).forEach(function (ln) {
        var m = ln.match(/^(?:step\s*)?(\d{1,2})\s*[:\-–.)]\s*(\S+)(?:\s*\|\s*(.*))?$/i);
        var src = m && imageUrl(m[2]);
        if (!m || !src) { warn('Problems row ' + r._row + ' (' + id + '): step picture "' + ln + '" should look like "3: https://…" — it is left out.'); return; }
        if (+m[1] < 1 || +m[1] > f.resolution.length) { warn('Problems row ' + r._row + ' (' + id + '): step picture for step ' + m[1] + ', but there are only ' + f.resolution.length + ' steps — it is left out.'); return; }
        si[String(+m[1])] = { src: src, caption: (m[3] || '').trim() };
      });
      if (Object.keys(si).length) f.step_images = si;

      var mc = String(r.mostcommon || '').trim();
      if (/^\d+$/.test(mc) && +mc > 0) common.push({ n: +mc, id: id, row: r._row });
      else if (yes(mc)) commonYes.push(id);

      seen[id] = f;
      en.push(f);
    });

    rows.forEach(function (r) {
      var lang = toLang(r.language);
      if (lang === 'en') return;
      var id = String(r.id || '').trim().toUpperCase().replace(/\s+/g, '_');
      if (!lang || !trans[lang]) { warn('Problems row ' + r._row + ': language "' + r.language + '" is not one of the site languages — this row is ignored.'); return; }
      if (!id) { warn('Problems row ' + r._row + ': the ID is empty — this translation is ignored.'); return; }
      if (!enIds[id]) { warn('Problems row ' + r._row + ': there is no English row for ' + id + ' — this translation is ignored.'); return; }
      if (!seen[id]) return; // English row is hidden or not shown
      if (trans[lang].some(function (x) { return x.faq_id === id; })) { warn('Problems row ' + r._row + ': ' + id + ' already has a ' + langName(lang) + ' row — this row is ignored.'); return; }
      var f = { faq_id: id };
      var tf = textFields(r);
      Object.keys(tf).forEach(function (k) { f[k] = tf[k]; });
      var ef = seen[id];
      if (f.resolution && f.resolution.length !== ef.resolution.length) {
        warn('Problems row ' + r._row + ' (' + id + ', ' + langName(lang) + '): ' + f.resolution.length + ' steps, but English has ' + ef.resolution.length + ' — the English steps are shown until they match.');
        delete f.resolution;
      }
      var caps = lines(r.screenshotcaptions);
      if (caps.length && ef.images) f.images = ef.images.map(function (im, i) { return { caption: caps[i] || '' }; });
      seen[id + ':' + lang] = true;
      trans[lang].push(f);
    });

    common.sort(function (a, b) { return a.n - b.n || a.row - b.row; });
    var ids = common.map(function (x) { return x.id; }).concat(commonYes);
    return { en: en, trans: trans, common: ids };
  }

  /* Both tabs → { topics, categories{lang:{id:{name,description}}}, faqs{lang:[...]}, common, warnings }.
     topicsText may be empty: then problems must use an existing topic,
     given as fallbackTopics = { "<id or English name, lower case>": "<id>" }. */
  function build(problemsText, topicsText, languages, fallbackTopics) {
    var warnings = [];
    var warn = function (m) { warnings.push(m); };
    var t = null, lookup = null;
    if (topicsText) {
      t = buildTopics(topicsText, languages, warn);
      if (!t.topics.length) { warn('The Topics tab has no topics.'); t = null; }
      else lookup = t.lookup;
    }
    if (!lookup) lookup = fallbackTopics || {};
    var p = buildProblems(problemsText, languages, lookup, warn);
    var faqs = { en: p.en };
    Object.keys(p.trans).forEach(function (k) { faqs[k] = p.trans[k]; });
    if (!p.en.length) warn('The Problems tab has no problems that can be shown.');
    return {
      topics: t ? t.topics : null,
      categories: t ? t.categories : null,
      faqs: faqs,
      common: p.common,
      warnings: warnings
    };
  }

  var api = { parseCSV: parseCSV, table: table, parseSteps: parseSteps, safeUrl: safeUrl, imageUrl: imageUrl, build: build };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FaqSheet = api;
})(typeof window !== 'undefined' ? window : this);
