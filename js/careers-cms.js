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

    var companyName = job.category === 'EXTERNAL' ? (job.companyName || '') : 'Apex R&M Group';
    var thumb = job.imageUrl
      ? '<img class="job-thumb" src="' + escapeHtml(job.imageUrl) + '" alt="" loading="lazy">'
      : '';

    return (
      '<a class="job-card job-card-link" href="' + escapeHtml(opportunityUrl(job)) + '" data-category="' + escapeHtml(job.category || 'INTERNAL') + '">' +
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

  function renderJobsList() {
    var list = document.getElementById('jobs-list');
    if (!list) return;

    var jobs = allJobs.filter(function (j) {
      if (!j.slug) return false;
      if (activeTab === 'internal') return j.category !== 'EXTERNAL';
      if (activeTab === 'external') return j.category === 'EXTERNAL';
      return true;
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
    tabsEl.querySelectorAll('.jobs-tab-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        tabsEl.querySelectorAll('.jobs-tab-btn').forEach(function (b) { b.classList.remove('active'); });
        btn.classList.add('active');
        activeTab = btn.getAttribute('data-tab') || 'all';
        renderJobsList();
      });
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
        renderJobsList();
      })
      .catch(function () { /* keep static fallback markup */ });

    fetch(apiBase + '/api/public/content?page=careers', { mode: 'cors' })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (data) { renderPageContent(data && data.content); })
      .catch(function () { /* keep static fallback markup */ });
  });
})();
