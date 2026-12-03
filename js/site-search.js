/* ════════════════════════════════════════════════════════════════
   SITE SEARCH — a search button in the navbar of every page that
   opens a search box over the page. Visitors type a few characters and
   get the matching headings from anywhere on the website.

   How it works (no server needed):
   - The first time the box opens, every page listed in PAGES is fetched
     and split into sections: each heading (h1–h4) plus the text under it
     (paragraphs, list items, table cells) until the next heading. The
     page the visitor is on is read live, so its Admin Portal content is
     current. Open opportunities come from the Admin Portal API.
   - Matching is on any characters, case- and accent-insensitive, across
     both headings and their text; heading matches rank first.
   - Results link to the page and jump to that heading (by its id, or a
     #:~:text= fragment that scrolls to and highlights the heading).
   - The index is cached in sessionStorage for 10 minutes.

   Shortcuts: Ctrl+K / ⌘K or "/" opens it; ↑ ↓ Enter; Esc closes.
   To include a new page in search, add it to PAGES.
   ════════════════════════════════════════════════════════════════ */
(function () {
  var PAGES = [
    ['index.html', 'Home'],
    ['about.html', 'About'],
    ['services.html', 'Services'],
    ['sectors.html', 'Sectors'],
    ['projects.html', 'Projects'],
    ['team.html', 'Team'],
    ['careers.html', 'Careers'],
    ['tools.html', 'Tools'],
    ['resources.html', 'Resources'],
    ['insights.html', 'Insights'],
    ['contact.html', 'Contact'],
    ['GIS_Training.html', 'GIS Training'],
    ['user-manual.html', 'User Manual'],
    ['guide-facebook-instagram.html', 'Facebook & Instagram Guide'],
    ['guide-linkedin.html', 'LinkedIn Guide'],
    ['guide-twitter-x.html', 'X (Twitter) Guide'],
    ['Privacy Policy.html', 'Privacy Policy'],
    ['Terms of Service.html', 'Terms of Service'],
  ];
  var CACHE_KEY = 'apex_site_search_v1';
  var CACHE_TTL = 10 * 60 * 1000;
  var MAX_RESULTS = 40;
  var BODY_CAP = 2000;
  var SKIP = 'nav, footer, header.site-header, .nav-mobile, script, style, noscript, template, svg, .site-search, #scroll-top, #whatsapp-btn, .opp-aside, .cat-picker';
  var TEXT_TAGS = /^(P|LI|TD|TH|DD|DT|BLOCKQUOTE|FIGCAPTION|SUMMARY)$/;

  var index = null;        // [{ t, b, u, p, nt, nb }]
  var indexPromise = null;
  var results = [];
  var highlight = 0;
  var ui = null;

  /* ── Helpers ───────────────────────────────────────────────────── */

  function escapeHtml(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function clean(text) { return String(text || '').replace(/\s+/g, ' ').trim(); }

  // Lower-case and strip accents so "cafe" finds "Café".
  function norm(text) {
    var s = String(text || '').toLowerCase();
    return s.normalize ? s.normalize('NFD').replace(/[̀-ͯ]/g, '') : s;
  }

  function pageUrl(file) { return '/' + encodeURI(file); }

  function currentFile() {
    var path = decodeURIComponent(window.location.pathname.replace(/^\//, ''));
    if (!path) return 'index.html';
    if (!/\.html$/i.test(path)) path += '.html';
    return path;
  }

  // Link straight to a heading: its id if it has one, otherwise a text
  // fragment (browsers scroll to and highlight the first match).
  function headingUrl(file, el, text) {
    if (el.id) return pageUrl(file) + '#' + encodeURIComponent(el.id);
    var words = text.split(' ').slice(0, 8).join(' ');
    var frag = encodeURIComponent(words).replace(/-/g, '%2D').replace(/,/g, '%2C').replace(/&/g, '%26');
    return pageUrl(file) + '#:~:text=' + frag;
  }

  /* ── Building the index ────────────────────────────────────────── */

  function extract(doc, file, label) {
    var records = [];
    var current = null;
    var root = doc.body;
    if (!root) return records;

    var walker = doc.createTreeWalker(root, 1 /* NodeFilter.SHOW_ELEMENT */, {
      acceptNode: function (el) {
        if (el.matches && el.matches(SKIP)) return 2; // FILTER_REJECT (skip subtree)
        if (/^H[1-4]$/.test(el.tagName)) return 1;     // FILTER_ACCEPT
        if (TEXT_TAGS.test(el.tagName)) return 1;
        return 3;                                       // FILTER_SKIP (look inside)
      },
    });

    var el;
    while ((el = walker.nextNode())) {
      if (/^H[1-4]$/.test(el.tagName)) {
        var heading = clean(el.textContent);
        if (!heading || heading.length > 220) continue;
        current = { t: heading, b: '', u: headingUrl(file, el, heading), p: label };
        records.push(current);
        continue;
      }
      // Text: skip nested text tags (e.g. <p> inside <li>) — the outer one already has it.
      if (el.parentElement && el.parentElement.closest('p, li, td, th, dd, blockquote')) continue;
      var text = clean(el.textContent);
      if (!text) continue;
      if (!current) {
        current = { t: clean(doc.title).split('|')[0].trim() || label, b: '', u: pageUrl(file), p: label };
        records.push(current);
      }
      if (current.b.length < BODY_CAP) current.b = (current.b + ' ' + text).slice(0, BODY_CAP).trim();
    }
    return records;
  }

  function fetchPage(file, label) {
    return fetch(pageUrl(file), { credentials: 'same-origin' })
      .then(function (res) { return res.ok ? res.text() : ''; })
      .then(function (html) {
        if (!html) return [];
        return extract(new DOMParser().parseFromString(html, 'text/html'), file, label);
      })
      .catch(function () { return []; });
  }

  function apiBase() {
    var s = document.querySelector('script[src*="cms-loader.js"]');
    return s ? (s.getAttribute('data-api') || '').replace(/\/$/, '') : '';
  }

  function fetchOpportunities() {
    var base = apiBase();
    if (!base) return Promise.resolve([]);
    return fetch(base + '/api/public/careers', { mode: 'cors' })
      .then(function (res) { return res.ok ? res.json() : { items: [] }; })
      .then(function (data) {
        return (data.items || []).filter(function (j) { return j.slug; }).map(function (j) {
          var desc = clean(String(j.description || '').replace(/<[^>]*>/g, ' '));
          var meta = [j.companyName, j.categoryLabel, j.location, j.type, j.deadlineText ? 'Deadline: ' + j.deadlineText : ''].filter(Boolean).join(' · ');
          return { t: clean(j.title), b: (meta + ' ' + desc).slice(0, BODY_CAP), u: '/careers/' + encodeURIComponent(j.slug), p: 'Opportunity' };
        });
      })
      .catch(function () { return []; });
  }

  function finalize(records) {
    var seen = {};
    return records.filter(function (r) {
      var key = r.u + '|' + r.t;
      if (seen[key]) return false;
      seen[key] = true;
      r.nt = norm(r.t);
      r.nb = norm(r.b);
      return true;
    });
  }

  function loadIndex() {
    if (index) return Promise.resolve(index);
    if (indexPromise) return indexPromise;

    var here = currentFile();
    try {
      var cached = JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null');
      if (cached && Date.now() - cached.at < CACHE_TTL && cached.records) {
        // Swap in the live version of the current page (fresh Admin Portal content).
        var label = (PAGES.filter(function (p) { return p[0] === here; })[0] || [])[1];
        var records = cached.records;
        if (label) {
          records = records.filter(function (r) { return r.p !== label; }).concat(extract(document, here, label));
        }
        index = finalize(records);
        return Promise.resolve(index);
      }
    } catch (e) { /* ignore broken cache */ }

    var jobs = PAGES.map(function (p) {
      if (p[0] === here) return Promise.resolve(extract(document, p[0], p[1]));
      return fetchPage(p[0], p[1]);
    });
    jobs.push(fetchOpportunities());

    indexPromise = Promise.all(jobs).then(function (lists) {
      var records = [].concat.apply([], lists);
      try {
        sessionStorage.setItem(CACHE_KEY, JSON.stringify({
          at: Date.now(),
          records: records.map(function (r) { return { t: r.t, b: r.b, u: r.u, p: r.p }; }),
        }));
      } catch (e) { /* storage full — fine */ }
      index = finalize(records);
      indexPromise = null;
      return index;
    });
    return indexPromise;
  }

  /* ── Searching ─────────────────────────────────────────────────── */

  function search(query) {
    var q = norm(clean(query));
    if (!q || !index) return [];
    var tokens = q.split(' ');
    var scored = [];
    index.forEach(function (r) {
      var all = r.nt + ' ' + r.nb;
      for (var i = 0; i < tokens.length; i++) if (all.indexOf(tokens[i]) === -1) return;
      var score = 0;
      var pos = r.nt.indexOf(q);
      if (pos === 0) score += 120;
      else if (pos > 0) score += (r.nt.charAt(pos - 1) === ' ' ? 90 : 70);
      tokens.forEach(function (t) { if (r.nt.indexOf(t) !== -1) score += 15; });
      if (r.nb.indexOf(q) !== -1) score += 10;
      score -= Math.min(20, r.t.length / 10); // prefer short, exact headings
      scored.push({ r: r, s: score });
    });
    scored.sort(function (a, b) { return b.s - a.s; });
    return scored.slice(0, MAX_RESULTS).map(function (x) { return x.r; });
  }

  function markTokens(text, tokens) {
    var html = escapeHtml(text);
    tokens.forEach(function (t) {
      if (!t) return;
      var re = new RegExp('(' + escapeHtml(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi');
      html = html.replace(/(<[^>]*>)|([^<]+)/g, function (m, tag, txt) { return tag || txt.replace(re, '<mark>$1</mark>'); });
    });
    return html;
  }

  // A short piece of the section text around the first match.
  function snippet(r, tokens) {
    var nb = r.nb;
    var at = -1;
    for (var i = 0; i < tokens.length && at === -1; i++) at = nb.indexOf(tokens[i]);
    if (at === -1) return r.nt.indexOf(tokens[0]) !== -1 ? r.b.slice(0, 110) + (r.b.length > 110 ? '…' : '') : '';
    var start = Math.max(0, at - 55);
    var end = Math.min(r.b.length, at + 95);
    return (start > 0 ? '…' : '') + r.b.slice(start, end).trim() + (end < r.b.length ? '…' : '');
  }

  /* ── UI ────────────────────────────────────────────────────────── */

  function buildUi() {
    var wrap = document.createElement('div');
    wrap.className = 'site-search';
    wrap.hidden = true;
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-label', 'Search the website');
    wrap.innerHTML =
      '<div class="site-search-backdrop"></div>' +
      '<div class="site-search-panel">' +
        '<div class="site-search-bar">' +
          '<i class="fa-solid fa-magnifying-glass"></i>' +
          '<input type="search" placeholder="Search the website…" aria-label="Search the website" autocomplete="off" spellcheck="false">' +
          '<button type="button" class="site-search-close" aria-label="Close search">Esc</button>' +
        '</div>' +
        '<div class="site-search-status" aria-live="polite"></div>' +
        '<ul class="site-search-results" role="listbox"></ul>' +
      '</div>';
    document.body.appendChild(wrap);

    var input = wrap.querySelector('input');
    var list = wrap.querySelector('.site-search-results');
    var status = wrap.querySelector('.site-search-status');

    wrap.querySelector('.site-search-backdrop').addEventListener('click', close);
    wrap.querySelector('.site-search-close').addEventListener('click', close);
    input.addEventListener('input', function () { highlight = 0; render(); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
      else if (e.key === 'Enter') { e.preventDefault(); go(results[highlight]); }
      else if (e.key === 'Escape') { e.preventDefault(); close(); }
    });
    list.addEventListener('mousemove', function (e) {
      var li = e.target.closest('li[data-i]');
      if (li && +li.getAttribute('data-i') !== highlight) { highlight = +li.getAttribute('data-i'); paintHighlight(); }
    });

    return { wrap: wrap, input: input, list: list, status: status };
  }

  function render() {
    var q = ui.input.value;
    var tokens = norm(clean(q)).split(' ').filter(Boolean);
    if (!tokens.length) {
      results = [];
      ui.list.innerHTML = '';
      ui.status.textContent = index ? 'Type a few letters to search every page.' : 'Loading the website…';
      return;
    }
    if (!index) { ui.status.textContent = 'Loading the website…'; return; }
    results = search(q);
    if (highlight >= results.length) highlight = 0;
    ui.status.textContent = results.length ? (results.length === MAX_RESULTS ? 'Top ' + MAX_RESULTS + ' results' : results.length + ' result' + (results.length === 1 ? '' : 's')) : 'No results for “' + clean(q) + '”';
    ui.list.innerHTML = results.map(function (r, i) {
      var snip = snippet(r, tokens);
      return '<li role="option" data-i="' + i + '"' + (i === highlight ? ' class="active" aria-selected="true"' : '') + '>' +
        '<a href="' + escapeHtml(r.u) + '">' +
          '<span class="site-search-page">' + escapeHtml(r.p) + '</span>' +
          '<span class="site-search-title">' + markTokens(r.t, tokens) + '</span>' +
          (snip ? '<span class="site-search-snippet">' + markTokens(snip, tokens) + '</span>' : '') +
        '</a></li>';
    }).join('');
  }

  function paintHighlight() {
    ui.list.querySelectorAll('li').forEach(function (li, i) {
      li.classList.toggle('active', i === highlight);
      li.setAttribute('aria-selected', i === highlight ? 'true' : 'false');
    });
    var active = ui.list.querySelector('li.active');
    if (active && active.scrollIntoView) active.scrollIntoView({ block: 'nearest' });
  }

  function move(step) {
    if (!results.length) return;
    highlight = (highlight + step + results.length) % results.length;
    paintHighlight();
  }

  function go(r) {
    if (!r) return;
    close();
    window.location.href = r.u;
  }

  function open() {
    if (!ui) ui = buildUi();
    ui.wrap.hidden = false;
    document.documentElement.classList.add('site-search-open');
    ui.input.value = '';
    highlight = 0;
    render();
    setTimeout(function () { ui.input.focus(); }, 0);
    loadIndex().then(function () { if (!ui.wrap.hidden) render(); });
  }

  function close() {
    if (!ui || ui.wrap.hidden) return;
    ui.wrap.hidden = true;
    document.documentElement.classList.remove('site-search-open');
  }

  function addButtons() {
    var navbar = document.getElementById('navbar');
    if (!navbar) return;
    // Inline SVG: the site's own icon set (css/icons.css) has no magnifying glass.
    var icon = '<svg class="site-search-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';

    // Desktop: last item of the menu.
    var links = navbar.querySelector('.nav-links');
    if (links) {
      var li = document.createElement('li');
      li.className = 'site-search-item';
      li.innerHTML = '<button type="button" class="site-search-toggle site-search-box" aria-label="Search the website" title="Search (Ctrl+K)">' + icon + '<span>Search</span></button>';
      links.appendChild(li);
    }
    // Phones: next to the menu button (the menu list is hidden there).
    var toggle = navbar.querySelector('.nav-toggle');
    var mobileBtn = document.createElement('button');
    mobileBtn.type = 'button';
    mobileBtn.className = 'site-search-toggle site-search-toggle-mobile';
    mobileBtn.setAttribute('aria-label', 'Search the website');
    mobileBtn.innerHTML = icon;
    if (toggle) navbar.insertBefore(mobileBtn, toggle); else navbar.appendChild(mobileBtn);

    navbar.addEventListener('click', function (e) {
      if (e.target.closest('.site-search-toggle')) { e.preventDefault(); open(); }
    });
  }

  document.addEventListener('keydown', function (e) {
    var typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '') || (e.target && e.target.isContentEditable);
    if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); open(); }
    else if (e.key === '/' && !typing) { e.preventDefault(); open(); }
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addButtons);
  else addButtons();
})();
