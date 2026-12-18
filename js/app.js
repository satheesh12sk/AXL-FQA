/* =========================================================
   AXL Help Center — static multilingual FAQ, designed for teachers
   No build step, no dependencies. Content lives in /data/*.json.

   Routes (hash based, so it works on any static host):
     #/                 home
     #/all              all problems
     #/category/<id>    one topic
     #/faq/<FAQ_ID>     one problem and how to fix it
     #/search/<query>   search results
   ========================================================= */
(function () {
  'use strict';

  var STORAGE_KEY = 'faq.lang';
  var state = {
    config: null,
    lang: 'en',
    files: {},        // code -> parsed JSON (or null if failed)
    faqs: [],         // merged FAQ list for the current language
    lastNonSearchRoute: '#/',
    sheet: null,      // content built from the content sheet (see js/sheet.js), when config.sheet is set
    sheetInfo: { source: 'files', warnings: [] },
    navigated: false  // true once the user has moved inside the site (Back can use history)
  };

  var els = {};

  /* ---------------- utilities ---------------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  function fetchJSON(url) {
    return fetch(url, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error(url + ' → HTTP ' + r.status);
      return r.json();
    });
  }

  function isEmpty(v) {
    if (v == null) return true;
    if (typeof v === 'string') return v.trim() === '';
    if (Array.isArray(v)) return v.length === 0;
    return false;
  }

  /* ---------------- i18n ---------------- */
  function enData() { return state.files.en; }
  function curData() { return state.files[state.lang] || enData(); }

  function t(key, vars) {
    var s = (curData().ui && curData().ui[key]);
    if (isEmpty(s)) s = enData().ui[key];
    if (isEmpty(s)) s = key;
    if (vars) Object.keys(vars).forEach(function (k) { s = s.split('{' + k + '}').join(vars[k]); });
    return s;
  }
  function plural(base, n) {
    return t(base + (n === 1 ? '_one' : '_other'), { n: n });
  }

  function categoryText(id) {
    var c = (curData().categories || {})[id] || {};
    var e = (enData().categories || {})[id] || {};
    return {
      name: isEmpty(c.name) ? (e.name || id) : c.name,
      description: isEmpty(c.description) ? (e.description || '') : c.description
    };
  }

  /* Merge the selected language over English, field by field.
     Missing fields fall back to English and the FAQ is flagged as untranslated. */
  var TEXT_FIELDS = ['question', 'simple_title', 'description', 'issue', 'resolution_title', 'resolution', 'additional_steps'];

  function buildFaqs() {
    var en = enData().faqs;
    var cur = state.lang === 'en' ? null : curData();
    var byId = {};
    if (cur && cur !== enData()) (cur.faqs || []).forEach(function (f) { byId[f.faq_id] = f; });

    state.faqs = en.map(function (ef, idx) {
      var tf = byId[ef.faq_id];
      var out = { faq_id: ef.faq_id, category: ef.category, order: idx, untranslated: [], en: ef };
      TEXT_FIELDS.forEach(function (k) {
        if (isEmpty(ef[k])) { out[k] = tf && !isEmpty(tf[k]) ? tf[k] : ef[k]; return; }
        if (state.lang !== 'en' && (!tf || isEmpty(tf[k]))) out.untranslated.push(k);
        out[k] = tf && !isEmpty(tf[k]) ? tf[k] : ef[k];
      });
      out.error_message = (tf && tf.error_message) || ef.error_message || '';
      out.references = (tf && tf.references) || ef.references || [];
      // images: always use English src list; take translated caption if available
      // step_images: { "<step number>": { src, caption } } — files from English, captions translated if available
      out.step_images = {};
      Object.keys(ef.step_images || {}).forEach(function (n) {
        var im = ef.step_images[n], ti = tf && tf.step_images && tf.step_images[n];
        if (im && !isEmpty(im.src)) out.step_images[n] = { src: im.src, caption: (ti && !isEmpty(ti.caption)) ? ti.caption : (im.caption || '') };
      });
      out.images = (ef.images || []).map(function (im, i) {
        var ti = tf && tf.images && tf.images[i];
        return { src: im.src, caption: (ti && !isEmpty(ti.caption)) ? ti.caption : im.caption };
      });
      return out;
    });
  }

  /* The plain-language title teachers see; the original question is kept as a subtitle. */
  function titleOf(f) { return isEmpty(f.simple_title) ? f.question : f.simple_title; }

  function categories() {
    return state.config.categories.map(function (c) {
      var txt = categoryText(c.id);
      return {
        id: c.id, icon: c.icon, name: txt.name, description: txt.description,
        faqs: state.faqs.filter(function (f) { return f.category === c.id; })
      };
    });
  }
  function categoryById(id) {
    return categories().filter(function (c) { return c.id === id; })[0] || null;
  }
  function faqById(id) {
    for (var i = 0; i < state.faqs.length; i++) if (state.faqs[i].faq_id === id) return state.faqs[i];
    return null;
  }

  function applyStaticText() {
    document.documentElement.lang = state.lang;
    $all('[data-i18n]').forEach(function (el) { el.textContent = t(el.getAttribute('data-i18n')); });
    $all('[data-i18n-placeholder]').forEach(function (el) { el.setAttribute('placeholder', t(el.getAttribute('data-i18n-placeholder'))); });
    $all('[data-i18n-aria]').forEach(function (el) { el.setAttribute('aria-label', t(el.getAttribute('data-i18n-aria'))); });
    $('.brand').setAttribute('aria-label', t('nav_home'));

    var meta = (state.files[state.lang] || {}).meta || {};
    var draft = state.lang !== 'en' && meta.translation_status === 'draft';
    els.draftNotice.hidden = !draft;
    els.draftNotice.textContent = draft ? t('translation_draft_notice') : '';

    renderLangChips();
  }

  /* Big language buttons in the home banner: easier to find than the header dropdown. */
  function renderLangChips() {
    els.langChips.innerHTML = state.config.languages.map(function (l) {
      var on = l.code === state.lang;
      return '<button type="button" class="lang-chip" lang="' + esc(l.code) + '" data-lang="' + esc(l.code) + '" aria-pressed="' + on + '">' + esc(l.label) + '</button>';
    }).join('');
  }

  /* ---------------- search ---------------- */
  function normalize(s) {
    return String(s || '')
      .normalize('NFC')
      .toLowerCase()
      .replace(/[’‘'`]/g, '')        // couldn't == couldnt
      .replace(/[“”"«»]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function flattenSteps(list) {
    var out = [];
    (list || []).forEach(function (s) {
      if (typeof s === 'string') out.push(s);
      else if (s) { out.push(s.text || ''); (s.substeps || []).forEach(function (x) { out.push(x); }); }
    });
    return out;
  }
  /* Text blocks of one FAQ, in the order a match snippet should be taken from. */
  function faqBlocks(f) {
    var parts = [f.simple_title, f.question, f.issue, f.description, f.error_message, f.resolution_title]
      .concat(flattenSteps(f.resolution));
    if (f.additional_steps) parts = parts.concat([f.additional_steps.title], f.additional_steps.steps || []);
    (f.references || []).forEach(function (r) { parts.push(r.label); });
    (f.images || []).forEach(function (im) { parts.push(im.caption); });
    return parts.filter(function (p) { return !isEmpty(p); });
  }
  function faqText(f) { return [f.faq_id].concat(faqBlocks(f)).join(' \n '); }

  function search(query) {
    var q = normalize(query);
    if (!q) return [];
    var tokens = q.split(' ').filter(Boolean);
    var results = [];
    state.faqs.forEach(function (f) {
      var cat = categoryText(f.category).name;
      // search the selected language first, then English (technical terms are often typed in English)
      var hay = normalize(faqText(f) + ' ' + cat + ' ' + (state.lang !== 'en' ? faqText(f.en) + ' ' + (enData().categories[f.category] || {}).name : ''));
      for (var i = 0; i < tokens.length; i++) if (hay.indexOf(tokens[i]) === -1) return;
      var qn = normalize(titleOf(f) + ' ' + f.question), em = normalize(f.error_message), iss = normalize(f.issue);
      var score = 0;
      if (qn.indexOf(q) !== -1) score += 20;
      if (em && em.indexOf(q) !== -1) score += 12;
      tokens.forEach(function (tk) {
        if (qn.indexOf(tk) !== -1) score += 5;
        if (em.indexOf(tk) !== -1) score += 4;
        if (iss.indexOf(tk) !== -1) score += 2;
        score += 1;
      });
      results.push({ faq: f, score: score });
    });
    results.sort(function (a, b) { return b.score - a.score || a.faq.order - b.faq.order; });
    return results.map(function (r) { return r.faq; });
  }

  function highlighter(query) {
    var tokens = String(query || '').trim().split(/\s+/).filter(function (x) { return x.length > 0; });
    if (!tokens.length) return null;
    tokens.sort(function (a, b) { return b.length - a.length; });
    try { return new RegExp('(' + tokens.map(escRe).join('|') + ')', 'giu'); }
    catch (e) { return null; }
  }
  function hl(text, re) {
    if (!re) return esc(text);
    return String(text == null ? '' : text).split(re).map(function (part, i) {
      return i % 2 === 1 ? '<mark>' + esc(part) + '</mark>' : esc(part);
    }).join('');
  }
  /* A short line of text showing where the search words were found, when it is not the title. */
  function snippet(f, re) {
    if (!re) return '';
    re.lastIndex = 0;
    if (re.test(titleOf(f))) { re.lastIndex = 0; return ''; }
    var blocks = faqBlocks(f).slice(1);
    for (var i = 0; i < blocks.length; i++) {
      re.lastIndex = 0;
      var m = re.exec(blocks[i]);
      if (m) {
        re.lastIndex = 0;
        var text = blocks[i], at = m.index;
        var start = Math.max(0, at - 50), end = Math.min(text.length, at + 90);
        return (start > 0 ? '…' : '') + hl(text.slice(start, end), re) + (end < text.length ? '…' : '');
      }
    }
    re.lastIndex = 0;
    return '';
  }

  /* ---------------- icons ---------------- */
  var ICON = {
    chevronRight: '<svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    doc: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M8 13h8 M8 17h5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    speaker: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    stop: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg>',
    link: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'
  };

  function enTag(f) {
    return f.untranslated.length ? '<span class="tag-en" title="' + esc(t('not_translated')) + '">EN</span>' : '';
  }
  function firstVideo(f) {
    return (f.references || []).filter(function (r) { return r.type === 'video'; })[0] || null;
  }
  function categoryIcon(id) {
    var c = state.config.categories.filter(function (x) { return x.id === id; })[0];
    return c ? c.icon : '';
  }

  /* ---------------- building blocks ---------------- */

  /* One row in a list of problems: topic icon, plain title, arrow. */
  function problemRow(f, re) {
    var thumb = '<span class="pr-icon"><img src="' + esc(categoryIcon(f.category)) + '" alt=""></span>';
    var snip = snippet(f, re);
    return '<li><a class="problem-row" href="#/faq/' + encodeURIComponent(f.faq_id) + '">' + thumb +
      '<span class="pr-text"><span class="pr-title">' + hl(titleOf(f), re) + '</span>' +
      (snip ? '<span class="pr-snippet">' + snip + '</span>' : '') +
      '</span>' +
      enTag(f) + ICON.chevronRight + '</a></li>';
  }
  function problemList(faqs, re) {
    return '<ul class="problem-list">' + faqs.map(function (f) { return problemRow(f, re); }).join('') + '</ul>';
  }

  /* Topic buttons shown above every list, so switching topic is one tap. */
  function topicChips(activeId) {
    var h = '<nav class="topic-chips" aria-label="' + esc(t('browse_categories')) + '">';
    h += '<a class="chip" href="#/all"' + (activeId === 'all' ? ' aria-current="page"' : '') + '>' + esc(t('nav_all_questions')) + '</a>';
    categories().filter(function (c) { return c.faqs.length; }).forEach(function (c) {
      h += '<a class="chip" href="#/category/' + encodeURIComponent(c.id) + '"' + (activeId === c.id ? ' aria-current="page"' : '') + '>' +
        '<img src="' + esc(c.icon) + '" alt="">' + esc(c.name) + '</a>';
    });
    return h + '</nav>';
  }

  function backButton() {
    // with in-site history this goes back one page (see onMainClick); opened from a shared link it goes home
    return '<a class="back-btn" href="#/" data-back>' + ICON.back + '<span>' + esc(t('back')) + '</span></a>';
  }

  /* ---------------- views ---------------- */
  function viewHome() {
    var h = '';

    var pop = (state.config.frequently_accessed || []).map(faqById).filter(Boolean);
    if (pop.length) {
      h += '<section class="section" aria-labelledby="pop-h"><h2 class="section-title" id="pop-h">' + esc(t('frequently_accessed')) + '</h2>' +
        problemList(pop) + '</section>';
    }

    var withPictures = state.faqs.filter(function (f) { return f.images.length; });
    if (withPictures.length) {
      h += '<section class="section" aria-labelledby="pic-h"><h2 class="section-title" id="pic-h">' + esc(t('find_by_picture')) + '</h2>' +
        '<p class="section-hint">' + esc(t('find_by_picture_hint')) + '</p><ul class="picture-grid">';
      withPictures.forEach(function (f) {
        h += '<li><a class="picture-card" href="#/faq/' + encodeURIComponent(f.faq_id) + '">' +
          '<span class="pc-img"><img src="' + esc(f.images[0].src) + '" alt="" loading="lazy" decoding="async"></span>' +
          '<span class="pc-title">' + esc(titleOf(f)) + enTag(f) + '</span>' + '</a></li>';
      });
      h += '</ul></section>';
    }

    // topics are one tap away on the "all problems" page, so the home page ends with a single button
    h += '<p class="see-all"><a class="btn btn-big btn-primary" href="#/all">' + esc(t('view_all_questions')) + ICON.chevronRight + '</a></p>';
    return h;
  }

  function viewList(activeId, title, desc, faqs) {
    var h = topicChips(activeId);
    h += '<h2 class="page-title">' + esc(title) + '</h2>';
    if (desc) h += '<p class="page-desc">' + esc(desc) + '</p>';
    h += '<p class="count-text">' + esc(plural('question_count', faqs.length)) + '</p>';
    return h + problemList(faqs);
  }

  function viewSearch(query) {
    var results = search(query);
    var re = highlighter(query);
    var h = '<h2 class="page-title">' + esc(t('search_results_for', { q: query })) + '</h2>';
    if (!results.length) {
      h += '<div class="empty"><h3>' + esc(t('no_results_title')) + '</h3><p>' + esc(t('no_results_hint')) + '</p></div>';
      h += topicChips(null);
    } else {
      h += '<p class="count-text">' + esc(plural('result_count', results.length)) + '</p>';
      h += problemList(results, re);
    }
    return h;
  }

  /* A screenshot under one step (tap to enlarge). Outside the step button, so tapping the picture doesn't tick the step. */
  function stepShot(im) {
    if (!im) return '';
    return '<figure class="step-shot"><button type="button" class="shot-btn" data-src="' + esc(im.src) + '" data-caption="' + esc(im.caption) + '" aria-label="' + esc(t('enlarge_image') + ': ' + im.caption) + '">' +
      '<img src="' + esc(im.src) + '" alt="' + esc(im.caption) + '" loading="lazy" decoding="async">' +
      '<span class="zoom-hint" aria-hidden="true">' + esc(t('enlarge_image')) + '</span></button>' +
      (im.caption ? '<figcaption>' + esc(im.caption) + '</figcaption>' : '') + '</figure>';
  }
  function renderSteps(list, stepImages) {
    stepImages = stepImages || {};
    return '<ol class="steps">' + list.map(function (s, i) {
      var text = typeof s === 'string' ? s : s.text;
      var sub = (typeof s !== 'string' && s.substeps && s.substeps.length)
        ? '<ul class="substeps">' + s.substeps.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '';
      return '<li><button type="button" class="step" aria-pressed="false">' +
        '<span class="step-num" aria-hidden="true"><span class="n">' + (i + 1) + '</span>' + ICON.check + '</span>' +
        '<span class="step-text"><span class="visually-hidden">' + esc(t('step_word')) + ' ' + (i + 1) + ': </span>' + esc(text) + sub +
        '<span class="visually-hidden step-state"></span></span></button>' + stepShot(stepImages[String(i + 1)]) + '</li>';
    }).join('') + '</ol>';
  }

  function viewFaq(f) {
    var cat = categoryText(f.category);
    var h = '<article class="answer" aria-labelledby="answer-title">';
    h += '<div class="answer-top">' + backButton() +
      '<a class="topic-link" href="#/category/' + encodeURIComponent(f.category) + '"><img src="' + esc(categoryIcon(f.category)) + '" alt="">' + esc(cat.name) + '</a></div>';

    h += '<h2 class="answer-title" id="answer-title">' + esc(titleOf(f)) + '</h2>';
    if (!isEmpty(f.simple_title) && f.simple_title !== f.question) h += '<p class="answer-orig">' + esc(f.question) + '</p>';
    if (f.untranslated.length) h += '<p><span class="badge-untranslated" title="' + esc(f.untranslated.join(', ')) + '">' + esc(t('not_translated')) + '</span></p>';
    // the reference video is the easiest help, so it is offered right under the title
    var video = firstVideo(f);
    h += '<div class="answer-actions">';
    if (video) {
      h += '<a class="top-video-btn" href="' + esc(video.url) + '" target="_blank" rel="noopener noreferrer">' +
        '<span class="play-circle">' + ICON.play + '</span><span>' + esc(t('watch_video')) + '</span>' +
        '<span class="visually-hidden"> (' + esc(t('open_in_new_tab')) + ')</span></a>';
    }
    h += '<button type="button" class="listen-btn" id="listen-btn" hidden aria-pressed="false">' + ICON.speaker + '<span>' + esc(t('listen')) + '</span></button>';
    h += '</div><div class="listen-help" id="listen-help" role="status" hidden></div>';

    // 1. The problem
    if (!isEmpty(f.issue) || !isEmpty(f.description) || !isEmpty(f.error_message)) {
      h += '<section class="box box-problem"><h3>' + esc(t('label_problem')) + '</h3>';
      if (!isEmpty(f.issue)) h += '<p>' + esc(f.issue) + '</p>';
      if (!isEmpty(f.description)) h += '<p>' + esc(f.description) + '</p>';
      if (!isEmpty(f.error_message)) {
        h += '<div class="error-callout"><span class="ec-label">' + esc(t('label_error_message')) + '</span><span lang="en">' + esc(f.error_message) + '</span></div>';
      }
      h += '</section>';
    }

    // 2. Does your screen look like this?
    if (!isEmpty(f.images)) {
      h += '<section class="box"><h3>' + esc(t('label_screen')) + '</h3><div class="shots">';
      f.images.forEach(function (im) {
        h += '<figure class="shot"><button type="button" class="shot-btn" data-src="' + esc(im.src) + '" data-caption="' + esc(im.caption) + '" aria-label="' + esc(t('enlarge_image') + ': ' + im.caption) + '">' +
          '<img src="' + esc(im.src) + '" alt="' + esc(im.caption) + '" decoding="async">' +
          '<span class="zoom-hint" aria-hidden="true">' + esc(t('enlarge_image')) + '</span></button>' +
          '<figcaption>' + esc(im.caption) + '</figcaption></figure>';
      });
      h += '</div></section>';
    }

    // 3. How to fix it
    var hasSteps = !isEmpty(f.resolution);
    if (hasSteps || !isEmpty(f.references)) {
      h += '<section class="box box-fix"><h3>' + esc(t('label_fix')) + '</h3>';
      // the video first: for many teachers watching is easier than reading
      if (!isEmpty(f.references)) {
        h += '<div class="ref-buttons">';
        f.references.forEach(function (r) {
          var isVideo = r.type === 'video';
          h += '<a class="ref-btn' + (isVideo ? ' is-video' : '') + '" href="' + esc(r.url) + '" target="_blank" rel="noopener noreferrer">' +
            (isVideo ? '<span class="play-circle">' + ICON.play + '</span>' : ICON.doc) +
            '<span class="ref-text"><span class="ref-main">' + esc(t(isVideo ? 'watch_video' : 'open_guide')) + '</span>' +
            (isVideo ? '<span class="ref-hint">' + esc(t('video_hint')) + '</span>' : '') +
            '<span class="ref-sub">' + esc(r.label) + '</span></span>' +
            '<span class="visually-hidden"> (' + esc(t('open_in_new_tab')) + ')</span></a>';
        });
        h += '</div>';
      }
      if (!isEmpty(f.resolution_title)) h += '<p class="resolution-title">' + esc(f.resolution_title) + '</p>';
      if (hasSteps) {
        h += '<p class="steps-hint">' + esc(t('steps_hint')) + '</p>' + renderSteps(f.resolution, f.step_images);
        h += '<p class="all-done" id="all-done" role="status"></p>';
      }
      if (f.additional_steps && !isEmpty(f.additional_steps.steps)) {
        h += '<div class="additional"><p>' + esc(f.additional_steps.title) + '</p><ul>' +
          f.additional_steps.steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul></div>';
      }
      h += '</section>';
    }

    // Other problems in the same topic
    var others = state.faqs.filter(function (x) { return x.category === f.category && x.faq_id !== f.faq_id; });
    if (others.length) {
      h += '<section class="section related"><h3 class="section-title">' + esc(t('related')) + '</h3>' + problemList(others) + '</section>';
    }

    h += '<footer class="answer-foot"><span>' + esc(t('label_reference')) + ': <strong>' + esc(f.faq_id) + '</strong></span>' +
      '<button type="button" class="btn copy-btn" data-copy="' + esc(f.faq_id) + '">' + ICON.link + '<span>' + esc(t('copy_link')) + '</span></button></footer>';
    return h + '</article>';
  }

  function viewNotFound() {
    return '<div class="empty"><h3>' + esc(t('page_not_found')) + '</h3><p></p><a class="btn btn-primary btn-big" href="#/">' + esc(t('back_to_home')) + '</a></div>';
  }

  /* ---------------- router ---------------- */
  function parseRoute() {
    var hash = location.hash || '#/';
    var path = hash.replace(/^#\/?/, '');
    var parts = path.split('/');
    var name = parts[0] || 'home';
    var arg = parts.slice(1).join('/');
    try { arg = decodeURIComponent(arg); } catch (e) { /* keep raw */ }
    return { name: name, arg: arg, hash: hash };
  }

  function render(opts) {
    opts = opts || {};
    var r = parseRoute();
    var html, title = t('site_title') + ' — ' + t('site_subtitle');
    var currentFaq = null;

    stopSpeaking();
    els.band.classList.toggle('compact', r.name !== 'home');
    $all('.nav-link').forEach(function (a) {
      if (r.name === 'home') a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });

    if (r.name !== 'search') {
      state.lastNonSearchRoute = r.hash;
      if (!opts.keepSearch) setSearchValue('');
    }

    if (r.name === 'home') {
      html = viewHome();
    } else if (r.name === 'all') {
      html = viewList('all', t('nav_all_questions'), '', state.faqs);
      title = t('nav_all_questions') + ' — ' + t('site_title');
    } else if (r.name === 'category') {
      var cat = categoryById(r.arg);
      if (cat) { html = viewList(cat.id, cat.name, cat.description, cat.faqs); title = cat.name + ' — ' + t('site_title'); }
      else html = viewNotFound();
    } else if (r.name === 'faq') {
      currentFaq = faqById(r.arg);
      if (currentFaq) {
        html = viewFaq(currentFaq);
        title = titleOf(currentFaq) + ' — ' + t('site_title');
      } else html = viewNotFound();
    } else if (r.name === 'sheet-check') {
      html = viewSheetCheck();
      title = 'Content sheet check — ' + t('site_title');
    } else if (r.name === 'search') {
      if (!r.arg.trim()) { location.replace('#/'); return; }
      if (els.input.value !== r.arg && document.activeElement !== els.input) setSearchValue(r.arg);
      html = viewSearch(r.arg);
      title = t('search_results_for', { q: r.arg }) + ' — ' + t('site_title');
    } else {
      html = viewNotFound();
    }

    els.main.innerHTML = html;
    els.main.setAttribute('data-view', r.name);
    document.title = title;
    if (currentFaq) setupListen(currentFaq);

    if (!opts.keepScroll) window.scrollTo(0, 0);
  }

  /* ---------------- search input ---------------- */
  function setSearchValue(v) {
    els.input.value = v;
    els.clear.hidden = !v;
  }

  var searchTimer = null;
  function onSearchInput() {
    var v = els.input.value;
    els.clear.hidden = !v;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () {
      if (v.trim()) {
        var target = '#/search/' + encodeURIComponent(v.trim());
        if (parseRoute().name === 'search') {
          history.replaceState(null, '', target);
          render({ keepSearch: true, keepScroll: true });
        } else {
          location.hash = target;
        }
      } else if (parseRoute().name === 'search') {
        history.replaceState(null, '', state.lastNonSearchRoute || '#/');
        render({ keepScroll: true });
      }
    }, 200);
  }

  /* ---------------- read aloud (uses the device's own voices; nothing is sent anywhere) ---------------- */
  var LOCALE = { en: 'en', te: 'te', kn: 'kn', ta: 'ta', hi: 'hi' };
  function voiceFor(lang) {
    if (!('speechSynthesis' in window)) return null;
    var want = LOCALE[lang] || lang;
    var voices = window.speechSynthesis.getVoices() || [];
    var match = voices.filter(function (v) { return String(v.lang).toLowerCase().replace('_', '-').split('-')[0] === want; });
    if (!match.length) return null;
    var india = match.filter(function (v) { return /-IN$/i.test(String(v.lang).replace('_', '-')); });
    return (india[0] || match[0]);
  }
  function speechParts(f) {
    var parts = [titleOf(f)];
    if (!isEmpty(f.issue)) parts.push(t('label_problem') + '. ' + f.issue);
    if (!isEmpty(f.resolution)) {
      parts.push(t('label_fix') + (isEmpty(f.resolution_title) ? '' : '. ' + f.resolution_title));
      f.resolution.forEach(function (s, i) {
        var text = typeof s === 'string' ? s : s.text + ' ' + (s.substeps || []).join(', ');
        parts.push(t('step_word') + ' ' + (i + 1) + '. ' + text);
      });
    }
    if (f.additional_steps && !isEmpty(f.additional_steps.steps)) {
      parts.push(f.additional_steps.title + ' ' + f.additional_steps.steps.join(' '));
    }
    return parts;
  }
  function setListenLabel(btn, speaking) {
    btn.setAttribute('aria-pressed', speaking ? 'true' : 'false');
    btn.innerHTML = (speaking ? ICON.stop : ICON.speaker) + '<span>' + esc(t(speaking ? 'stop_listening' : 'listen')) + '</span>';
  }
  var BCP47 = { en: 'en-IN', te: 'te-IN', kn: 'kn-IN', ta: 'ta-IN', hi: 'hi-IN' };
  function langLabel(code) {
    var l = state.config.languages.filter(function (x) { return x.code === code; })[0];
    return l ? l.label : code;
  }
  /* Shown when the device has no voice for the selected language: how to add one. */
  function showListenHelp(show) {
    var box = $('#listen-help', els.main);
    if (!box) return;
    if (!show) { box.hidden = true; box.innerHTML = ''; return; }
    var vars = { lang: langLabel(state.lang) };
    box.innerHTML = '<p><strong>' + esc(t('listen_unavailable', vars)) + '</strong></p>' +
      '<p>' + esc(t('listen_help_android', vars)) + '</p>' +
      '<p>' + esc(t('listen_help_computer', vars)) + '</p>';
    box.hidden = false;
  }
  function speak(f, btn, voice) {
    var parts = speechParts(f);
    var started = false;
    parts.forEach(function (p, i) {
      var u = new SpeechSynthesisUtterance(p);
      // with no listed voice, give only the language: Android's speech engine then picks its own voice for it
      if (voice) { u.voice = voice; u.lang = voice.lang; } else { u.lang = BCP47[state.lang] || state.lang; }
      u.rate = 0.9;
      u.onstart = function () { started = true; };
      if (i === parts.length - 1) u.onend = function () { setListenLabel(btn, false); };
      if (i === 0) u.onerror = function () { if (!started) { stopSpeaking(); showListenHelp(true); } };
      window.speechSynthesis.speak(u);
    });
    setListenLabel(btn, true);
    if (!voice) {
      setTimeout(function () {
        if (!started && btn.isConnected) { stopSpeaking(); showListenHelp(true); }
      }, 3000);
    }
  }
  function setupListen(f) {
    var btn = $('#listen-btn', els.main);
    if (!btn || !('speechSynthesis' in window) || typeof window.SpeechSynthesisUtterance !== 'function') return;
    btn.hidden = false;   // shown in every language; if the device lacks the voice, tapping it explains how to add one
    window.speechSynthesis.getVoices();   // starts loading the voice list early (Chrome loads it lazily)
    btn.addEventListener('click', function () {
      if (window.speechSynthesis.speaking || btn.getAttribute('aria-pressed') === 'true') { stopSpeaking(); return; }
      showListenHelp(false);
      var voice = voiceFor(state.lang);
      if (voice) speak(f, btn, voice);
      else if (/Android/i.test(navigator.userAgent)) speak(f, btn, null);
      else showListenHelp(true);
    });
  }
  function stopSpeaking() {
    if ('speechSynthesis' in window && (window.speechSynthesis.speaking || window.speechSynthesis.pending)) {
      window.speechSynthesis.cancel();
    }
    var btn = els.main && $('#listen-btn', els.main);
    if (btn) setListenLabel(btn, false);
  }

  /* ---------------- content sheet ----------------
     When config.json has "sheet": { "problems_csv": "<url>", "topics_csv": "<url>" },
     problems and topics come from the published content sheet instead of data/*.json.
     If the sheet can't be reached, the last copy that loaded on this device is used,
     and if there is none, the data/*.json files (the snapshot shipped with the site). */
  var SHEET_CACHE = 'faq.sheet.v1';

  function fetchText(url, ms) {
    var ctl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, ms) : null;
    return fetch(url, { cache: 'no-cache', signal: ctl ? ctl.signal : undefined }).then(function (r) {
      if (!r.ok) throw new Error(url + ' → HTTP ' + r.status);
      return r.text();
    }).then(function (txt) { clearTimeout(timer); return txt; }, function (e) { clearTimeout(timer); throw e; });
  }

  /* Overlay the sheet's problems and topic names on a language file (which still provides the UI text). */
  function withSheet(json, code) {
    var base = json || { ui: {}, meta: {} };
    var out = {};
    Object.keys(base).forEach(function (k) { out[k] = base[k]; });
    out.faqs = state.sheet.faqs[code] || [];
    if (state.sheet.categories) out.categories = state.sheet.categories[code] || {};
    return out;
  }

  function applySheet(problemsCsv, topicsCsv, source) {
    var fallback = {};
    state.config.categories.forEach(function (c) {
      fallback[c.id.toLowerCase()] = c.id;
      var n = ((enData().categories || {})[c.id] || {}).name;
      if (n) fallback[n.toLowerCase()] = c.id;
    });
    var built = window.FaqSheet.build(problemsCsv, topicsCsv, state.config.languages, fallback);
    if (!built.faqs.en.length) throw new Error('The content sheet has no problems that can be shown.');
    state.sheet = built;
    if (built.topics) state.config.categories = built.topics;
    state.config.frequently_accessed = built.common;
    state.files.en = withSheet(state.files.en, 'en');
    state.sheetInfo = { source: source, warnings: built.warnings, problems: built.faqs.en.length };
    if (built.warnings.length) console.warn('Content sheet: ' + built.warnings.length + ' row(s) need attention — open #/sheet-check');
  }

  function loadSheet() {
    var sh = state.config.sheet || {};
    if (!sh.problems_csv || !window.FaqSheet) return Promise.resolve();
    var ms = sh.timeout_ms || 8000;
    return Promise.all([
      fetchText(sh.problems_csv, ms),
      sh.topics_csv ? fetchText(sh.topics_csv, ms).catch(function (e) { console.warn('Topics tab not loaded:', e); return ''; }) : ''
    ]).then(function (r) {
      applySheet(r[0], r[1], 'sheet');
      try { localStorage.setItem(SHEET_CACHE, JSON.stringify({ at: Date.now(), p: r[0], t: r[1] })); } catch (e) { /* storage full or private mode */ }
    }).catch(function (err) {
      console.warn('Content sheet not loaded:', err);
      var cached = null;
      try { cached = JSON.parse(localStorage.getItem(SHEET_CACHE) || 'null'); } catch (e) { /* ignore */ }
      try {
        if (cached && cached.p) { applySheet(cached.p, cached.t, 'cache'); state.sheetInfo.cachedAt = cached.at; }
        else throw err;
      } catch (e2) {
        state.sheet = null;
        state.sheetInfo = { source: 'files', warnings: [], error: String((e2 && e2.message) || e2) };
      }
    });
  }

  /* Staff page (#/sheet-check, not linked anywhere): where the content came from and which rows were skipped. */
  function viewSheetCheck() {
    var i = state.sheetInfo, sh = state.config.sheet || {};
    var where = !sh.problems_csv ? 'No content sheet is set up in data/config.json — the site shows data/*.json.'
      : i.source === 'sheet' ? 'Loaded live from the content sheet.'
      : i.source === 'cache' ? 'The content sheet could not be reached, so the copy saved on this device on ' + new Date(i.cachedAt).toLocaleString() + ' is shown.'
      : 'The content sheet could not be loaded (' + (i.error || 'unknown error') + '), so the copy shipped with the site (data/*.json) is shown.';
    var h = '<section class="section sheet-check"><h1 class="page-title">Content sheet check</h1>' +
      '<p>' + esc(where) + '</p><p>Problems shown: <strong>' + state.faqs.length + '</strong></p>';
    if (i.warnings && i.warnings.length) {
      h += '<h2 class="section-title">' + i.warnings.length + ' row(s) need attention</h2><ul class="sheet-warnings">' +
        i.warnings.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('') + '</ul>';
    } else if (sh.problems_csv) {
      h += '<p class="sheet-ok">✓ Every row in the sheet is fine.</p>';
    }
    return h + '<p>Changes in the sheet can take about 5 minutes to appear. Reload this page to check again.</p></section>';
  }

  /* ---------------- language ---------------- */
  function loadLanguage(code) {
    var langs = state.config.languages;
    var entry = langs.filter(function (l) { return l.code === code; })[0] || langs[0];
    if (state.files[entry.code] !== undefined) return Promise.resolve(entry.code);
    return fetchJSON(entry.file).then(function (json) {
      state.files[entry.code] = state.sheet ? withSheet(json, entry.code) : json; return entry.code;
    }).catch(function (err) {
      console.warn('Could not load language file, falling back to English:', err);
      // merge logic falls back to English everywhere (sheet translations still apply)
      state.files[entry.code] = state.sheet ? withSheet(null, entry.code) : null;
      return entry.code;
    });
  }

  function setLanguage(code, opts) {
    return loadLanguage(code).then(function (c) {
      state.lang = c;
      try { localStorage.setItem(STORAGE_KEY, c); } catch (e) { /* private mode */ }
      buildFaqs();
      applyStaticText();
      render({ keepSearch: true, keepScroll: !!(opts && opts.keepScroll) });
    });
  }

  function initialLanguage() {
    var codes = state.config.languages.map(function (l) { return l.code; });
    var fromUrl = new URLSearchParams(location.search).get('lang');
    if (fromUrl && codes.indexOf(fromUrl) !== -1) return fromUrl;
    var stored = null;
    try { stored = localStorage.getItem(STORAGE_KEY); } catch (e) { /* ignore */ }
    if (stored && codes.indexOf(stored) !== -1) return stored;
    return state.config.default_language || 'en';
  }

  /* ---------------- lightbox, copy, steps ---------------- */
  function openLightbox(src, caption) {
    els.lbImg.src = src;
    els.lbImg.alt = caption || '';
    els.lbCaption.textContent = caption || '';
    if (typeof els.lightbox.showModal === 'function') els.lightbox.showModal();
    else window.open(src, '_blank', 'noopener');
  }
  function closeLightbox() {
    if (els.lightbox.open) els.lightbox.close();
  }

  var toastTimer = null;
  function toast(msg) {
    els.toast.textContent = msg;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.hidden = true; }, 1800);
  }

  function copyLink(id) {
    var url = location.href.split('#')[0] + '#/faq/' + encodeURIComponent(id);
    var done = function () { toast(t('link_copied')); };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(url).then(done, function () { fallbackCopy(url); done(); });
    } else { fallbackCopy(url); done(); }
  }
  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) { /* ignore */ }
    document.body.removeChild(ta);
  }

  function toggleStep(btn) {
    var on = btn.getAttribute('aria-pressed') !== 'true';
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    var st = $('.step-state', btn);
    if (st) st.textContent = on ? ' (' + t('step_done') + ')' : '';
    var all = $all('.step', els.main);
    var doneCount = all.filter(function (b) { return b.getAttribute('aria-pressed') === 'true'; }).length;
    var msg = $('#all-done', els.main);
    if (msg) msg.textContent = (all.length && doneCount === all.length) ? t('all_steps_done') : '';
  }

  function onMainClick(e) {
    var shot = e.target.closest('.shot-btn');
    if (shot) { openLightbox(shot.getAttribute('data-src'), shot.getAttribute('data-caption')); return; }
    var step = e.target.closest('.step');
    if (step) { toggleStep(step); return; }
    var copy = e.target.closest('[data-copy]');
    if (copy) { e.preventDefault(); copyLink(copy.getAttribute('data-copy')); return; }
    var back = e.target.closest('[data-back]');
    if (back && state.navigated) { e.preventDefault(); history.back(); }
  }

  /* ---------------- boot ---------------- */
  function boot() {
    els.main = $('#content');
    els.band = $('#search-band');
    els.input = $('#search-input');
    els.clear = $('#search-clear');
    els.langChips = $('#lang-chips');
    els.draftNotice = $('#draft-notice');
    els.lightbox = $('#lightbox');
    els.lbImg = $('#lightbox-img');
    els.lbCaption = $('#lightbox-caption');
    els.toast = $('#toast');

    Promise.all([fetchJSON('data/config.json'), fetchJSON('data/en.json')]).then(function (res) {
      state.config = res[0];
      state.files.en = res[1];

      els.langChips.addEventListener('click', function (e) {
        var b = e.target.closest('[data-lang]');
        if (b) setLanguage(b.getAttribute('data-lang'), { keepScroll: true });
      });
      els.input.addEventListener('input', onSearchInput);
      $('#search-form').addEventListener('submit', function (e) { e.preventDefault(); onSearchInput(); els.input.blur(); });
      els.clear.addEventListener('click', function () { setSearchValue(''); onSearchInput(); els.input.focus(); });
      els.main.addEventListener('click', onMainClick);
      $('#lightbox-close').addEventListener('click', closeLightbox);
      els.lightbox.addEventListener('click', function (e) { if (e.target === els.lightbox) closeLightbox(); });
      window.addEventListener('hashchange', function () { state.navigated = true; render(); });

      return loadSheet().then(function () { return setLanguage(initialLanguage()); });
    }).catch(function (err) {
      console.error(err);
      els.main.innerHTML = '<p class="notice-error">Could not load the FAQ content. Please refresh the page. ' +
        '(If you opened index.html directly from disk, serve the folder with a local web server — see README.)</p>';
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
