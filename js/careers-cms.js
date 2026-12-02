/* ════════════════════════════════════════════════════════════════
   CAREERS — dynamic job listings (All / Internal / External tabs)
   Pulls open vacancies from the Admin Portal. Each card links to the
   opportunity's own page at /careers/<slug> (opportunity.html, served
   by worker.js), which holds the photo, full description and the
   Apply Now button. Old ?job=<slug> links are forwarded there.
   Fails silently to the static fallback markup if the API is unreachable.
   ════════════════════════════════════════════════════════════════ */
(function () {
  // Links shared before opportunities had their own pages used
  // careers?job=<slug>; worker.js redirects those on the live site, and
  // this covers anywhere the worker doesn't run.
  var legacySlug = new URLSearchParams(window.location.search).get('job');
  if (legacySlug) {
    window.location.replace('/careers/' + encodeURIComponent(legacySlug));
    return;
  }

  var allJobs = [];
  var apiBase = '';
  var activeTab = 'all';

  function getApiBase() {
    var loaderScript = document.querySelector('script[src*="cms-loader.js"]');
    return loaderScript ? (loaderScript.getAttribute('data-api') || '').replace(/\/$/, '') : '';
  }

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function iconHtml(icon, iconUrl) {
    var url = iconUrl && (iconUrl.indexOf('http') === 0 || iconUrl.indexOf('//') === 0) ? iconUrl
            : (icon && (icon.indexOf('http') === 0 || icon.indexOf('//') === 0) ? icon : '');
    if (url) return '<img src="' + escapeHtml(url) + '" alt="" loading="lazy">';
    return icon ? escapeHtml(icon) : '';
  }

  function opportunityUrl(job) {
    return '/careers/' + encodeURIComponent(job.slug);
  }

  // The whole card is a link to the opportunity's own page — no more
  // expanding the description inside the list.
  function jobCardHtml(job) {
    var meta = [];
    if (job.type) meta.push('<span class="job-tag type">' + escapeHtml(job.type) + '</span>');
    if (job.location) meta.push('<span class="job-tag location">📍 ' + escapeHtml(job.location) + '</span>');
    // Only the deadline wording typed in the Admin Portal is public.
    var deadlineText = String(job.deadlineText || '').trim();
    if (deadlineText) meta.push('<span class="job-tag deadline">⏳ Deadline: ' + escapeHtml(deadlineText) + '</span>');

    var companyName = String(job.companyName || '').trim() || 'Apex SRM Group';
    var thumb = job.imageUrl
      ? '<img class="job-thumb" src="' + escapeHtml(job.imageUrl) + '" alt="" loading="lazy">'
      : '';

    return (
      '<a class="job-card job-card-link" href="' + escapeHtml(opportunityUrl(job)) + '" data-category="' + escapeHtml(categoryOf(job)) + '">' +
        thumb +
        '<div class="job-info">' +
          '<div class="job-title">' + escapeHtml(job.title) + '</div>' +
          (companyName ? '<div class="job-company">' + escapeHtml(companyName) + '</div>' : '') +
          '<div class="job-meta">' + meta.join('') + '</div>' +
        '</div>' +
        '<span class="job-view">View opportunity <i class="fa-solid fa-arrow-right"></i></span>' +
      '</a>'
    );
  }

  // Category of an opportunity (older ones without a label use the Internal/External flag).
  function categoryOf(job) {
    return String(job.categoryLabel || '').trim() || (job.category === 'EXTERNAL' ? 'External Opportunities' : 'Internal Opportunities');
  }

  function renderJobsList() {
    var list = document.getElementById('jobs-list');
    if (!list) return;

    var jobs = allJobs.filter(function (j) {
      if (!j.slug) return false;
      return activeTab === 'all' || categoryOf(j) === activeTab;
    });

    if (!jobs.length) {
      list.innerHTML = '<p style="text-align:center;color:var(--gray);padding:1.5rem 0;">No open opportunities in this category right now — check back soon.</p>';
      return;
    }

    list.innerHTML = jobs.map(jobCardHtml).join('');
  }

  // Category order from the Admin Portal (PageContent careers/categories); null until loaded.
  var categoryOrder = null;

  // Choices for the category dropdown: "All Opportunities" + every category
  // (in the admin's order) that has at least one open opportunity, with counts.
  var pickerOptions = [{ key: 'all', label: 'All Opportunities', count: 0 }];
  var pickerHighlight = 0;

  function pickerEls() {
    var root = document.getElementById('jobs-category');
    if (!root) return null;
    return {
      root: root,
      btn: root.querySelector('.cat-picker-btn'),
      value: root.querySelector('.cat-picker-value'),
      panel: root.querySelector('.cat-picker-panel'),
      search: root.querySelector('.cat-picker-search input'),
      list: root.querySelector('.cat-picker-list'),
    };
  }

  function renderTabs() {
    var els = pickerEls();
    if (!els) return;
    var counts = {};
    var used = [];
    allJobs.forEach(function (j) {
      if (!j.slug) return;
      var c = categoryOf(j);
      if (!counts[c]) { counts[c] = 0; used.push(c); }
      counts[c]++;
    });
    var ordered = (categoryOrder || []).filter(function (c) { return used.indexOf(c) !== -1; });
    used.forEach(function (c) { if (ordered.indexOf(c) === -1) ordered.push(c); });
    if (activeTab !== 'all' && ordered.indexOf(activeTab) === -1) activeTab = 'all';

    var total = used.reduce(function (sum, c) { return sum + counts[c]; }, 0);
    pickerOptions = [{ key: 'all', label: 'All Opportunities', count: total }].concat(
      ordered.map(function (c) { return { key: c, label: c, count: counts[c] }; })
    );
    var current = pickerOptions.filter(function (o) { return o.key === activeTab; })[0] || pickerOptions[0];
    els.value.innerHTML = escapeHtml(current.label) + '<span class="cat-picker-count">(' + current.count + ')</span>';
    if (!els.panel.hidden) renderPickerList();
  }

  function filteredOptions() {
    var els = pickerEls();
    var q = els ? els.search.value.trim().toLowerCase() : '';
    if (!q) return pickerOptions;
    return pickerOptions.filter(function (o) { return o.label.toLowerCase().indexOf(q) !== -1; });
  }

  function renderPickerList() {
    var els = pickerEls();
    if (!els) return;
    var opts = filteredOptions();
    if (pickerHighlight >= opts.length) pickerHighlight = Math.max(0, opts.length - 1);
    els.list.innerHTML = opts.length
      ? opts.map(function (o, i) {
          return '<li role="option" data-key="' + escapeHtml(o.key) + '" aria-selected="' + (o.key === activeTab) + '"' +
            (i === pickerHighlight ? ' class="highlight"' : '') + '>' +
            '<span>' + escapeHtml(o.label) + '<span class="cat-picker-count">(' + o.count + ')</span></span></li>';
        }).join('')
      : '<li class="empty">No matching category</li>';
  }

  function openPicker() {
    var els = pickerEls();
    if (!els) return;
    els.panel.hidden = false;
    els.btn.setAttribute('aria-expanded', 'true');
    els.search.value = '';
    pickerHighlight = Math.max(0, pickerOptions.map(function (o) { return o.key; }).indexOf(activeTab));
    renderPickerList();
    els.search.focus();
  }

  function closePicker(focusButton) {
    var els = pickerEls();
    if (!els || els.panel.hidden) return;
    els.panel.hidden = true;
    els.btn.setAttribute('aria-expanded', 'false');
    if (focusButton) els.btn.focus();
  }

  function selectCategory(key) {
    activeTab = key || 'all';
    closePicker(true);
    renderTabs();
    renderJobsList();
  }

  function wireTabs() {
    var els = pickerEls();
    if (!els) return;
    els.btn.addEventListener('click', function () {
      if (els.panel.hidden) openPicker(); else closePicker(false);
    });
    els.search.addEventListener('input', function () { pickerHighlight = 0; renderPickerList(); });
    els.search.addEventListener('keydown', function (e) {
      var opts = filteredOptions();
      if (e.key === 'ArrowDown') { e.preventDefault(); pickerHighlight = Math.min(opts.length - 1, pickerHighlight + 1); renderPickerList(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); pickerHighlight = Math.max(0, pickerHighlight - 1); renderPickerList(); }
      else if (e.key === 'Enter') { e.preventDefault(); if (opts[pickerHighlight]) selectCategory(opts[pickerHighlight].key); }
      else if (e.key === 'Escape') { e.preventDefault(); closePicker(true); }
    });
    els.list.addEventListener('click', function (e) {
      var li = e.target.closest('li[data-key]');
      if (li) selectCategory(li.getAttribute('data-key'));
    });
    document.addEventListener('click', function (e) {
      if (!els.root.contains(e.target)) closePicker(false);
    });
  }

  function setText(id, value) {
    var el = document.getElementById(id);
    if (el && value) el.textContent = value;
  }

  function renderIconCards(containerId, cards, cardClass, iconClass, titleTag) {
    var container = document.getElementById(containerId);
    if (!container || !cards || !cards.length) return;
    container.innerHTML = cards.map(function (c) {
      return (
        '<div class="' + cardClass + ' reveal">' +
          '<div class="' + iconClass + '">' + iconHtml(c.icon, c.iconUrl) + '</div>' +
          '<' + titleTag + '>' + escapeHtml(c.title) + '</' + titleTag + '>' +
          '<p>' + escapeHtml(c.description) + '</p>' +
        '</div>'
      );
    }).join('');
  }

  function renderPageContent(content) {
    if (!content) return;

    if (content.categories) {
      try {
        var order = JSON.parse(content.categories);
        if (Array.isArray(order)) {
          categoryOrder = order.map(function (c) { return String(c || '').trim(); }).filter(Boolean);
          if (allJobs.length) renderTabs();
        }
      } catch (e) { /* keep default order */ }
    }

    if (content.culture) {
      try {
        var culture = JSON.parse(content.culture);
        setText('culture-label', culture.sectionLabel);
        setText('culture-title', culture.title);
        setText('culture-subtitle', culture.subtitle);
        renderIconCards('culture-grid', culture.cards, 'culture-card', 'culture-icon', 'h3');
      } catch (e) { /* keep static fallback markup */ }
    }

    if (content.benefits) {
      try {
        var benefits = JSON.parse(content.benefits);
        setText('benefits-label', benefits.sectionLabel);
        setText('benefits-title', benefits.title);
        renderIconCards('benefits-grid', benefits.cards, 'benefit-item', 'benefit-icon', 'h4');
      } catch (e) { /* keep static fallback markup */ }
    }

    if (content.graduate) {
      try {
        var graduate = JSON.parse(content.graduate);
        setText('graduate-label', graduate.label);
        setText('graduate-title', graduate.title);
        setText('graduate-paragraph1', graduate.paragraph1);
        setText('graduate-paragraph2', graduate.paragraph2);
        setText('graduate-button', graduate.buttonText);
        var boxesEl = document.getElementById('graduate-info-boxes');
        if (boxesEl && graduate.infoBoxes && graduate.infoBoxes.length) {
          boxesEl.innerHTML = graduate.infoBoxes.map(function (b) {
            return (
              '<div class="glass-card" style="padding:1.2rem;">' +
                '<div style="font-family:var(--font-ui);font-size:0.65rem;font-weight:700;letter-spacing:0.15em;text-transform:uppercase;color:var(--gold);margin-bottom:0.5rem;">' + escapeHtml(b.label) + '</div>' +
                '<div style="color:white;font-size:0.9rem;">' + escapeHtml(b.value) + '</div>' +
              '</div>'
            );
          }).join('');
        }
      } catch (e) { /* keep static fallback markup */ }
    }

    if (content.cta) {
      try {
        var cta = JSON.parse(content.cta);
        setText('cta-heading', cta.heading);
        setText('cta-emphasis', cta.emphasis);
        setText('cta-paragraph', cta.paragraph);
        setText('cta-button1-text', cta.button1Text);
        setText('cta-button2-text', cta.button2Text);
      } catch (e) { /* keep static fallback markup */ }
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    apiBase = getApiBase();
    wireTabs();

    // Right-hand sidebar (ads, follow buttons, info boxes) — shared with every opportunity page.
    if (window.ApexOpportunitySidebar) {
      window.ApexOpportunitySidebar.load(apiBase, document.getElementById('careers-aside'), document.getElementById('careers-layout'));
    }

    if (!apiBase) return;

    fetch(apiBase + '/api/public/careers', { mode: 'cors' })
      .then(function (res) { return res.ok ? res.json() : { items: [] }; })
      .then(function (data) {
        allJobs = data.items || [];
        renderTabs();
        renderJobsList();
      })
      .catch(function () { /* keep static fallback markup */ });

    fetch(apiBase + '/api/public/content?page=careers', { mode: 'cors' })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (data) { renderPageContent(data && data.content); })
      .catch(function () { /* keep static fallback markup */ });
  });
})();
