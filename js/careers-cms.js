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

  // Tab order from Admin Portal → Careers → Categories; null until loaded.
  var categoryOrder = null;

  // "All Opportunities" + every category (in the admin's order) that has at
  // least one open opportunity. Rebuilt whenever jobs or the order arrive.
  function renderTabs() {
    var tabsEl = document.getElementById('jobs-tabs');
    if (!tabsEl) return;
    var used = [];
    allJobs.forEach(function (j) { var c = categoryOf(j); if (used.indexOf(c) === -1) used.push(c); });
    var ordered = (categoryOrder || []).filter(function (c) { return used.indexOf(c) !== -1; });
    used.forEach(function (c) { if (ordered.indexOf(c) === -1) ordered.push(c); });
    if (activeTab !== 'all' && ordered.indexOf(activeTab) === -1) activeTab = 'all';

    var tabs = [{ key: 'all', label: 'All Opportunities' }].concat(ordered.map(function (c) { return { key: c, label: c }; }));
    tabsEl.innerHTML = tabs.map(function (t) {
      return '<button type="button" class="jobs-tab-btn' + (t.key === activeTab ? ' active' : '') + '" data-tab="' + escapeHtml(t.key) + '">' + escapeHtml(t.label) + '</button>';
    }).join('');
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

  function wireTabs() {
    var tabsEl = document.getElementById('jobs-tabs');
    if (!tabsEl) return;
    // Delegated: the tab buttons are re-created whenever categories change.
    tabsEl.addEventListener('click', function (e) {
      var btn = e.target.closest('.jobs-tab-btn');
      if (!btn) return;
      tabsEl.querySelectorAll('.jobs-tab-btn').forEach(function (b) { b.classList.remove('active'); });
      btn.classList.add('active');
      activeTab = btn.getAttribute('data-tab') || 'all';
      renderJobsList();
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
