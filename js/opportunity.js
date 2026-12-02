/* ════════════════════════════════════════════════════════════════
   OPPORTUNITY PAGE — one opportunity's own page (opportunity.html).

   Live address: /careers/<slug>  (worker.js serves opportunity.html there
   and fills in the link-preview tags). For local testing the page also
   accepts opportunity.html?job=<slug>.

   While the opportunity is OPEN in the Admin Portal it shows the photo,
   full description, details, Apply Now and share buttons. Once it is
   CLOSED (manually or because its deadline passed) the API returns no
   details and this page shows a "no longer open" notice instead.
   ════════════════════════════════════════════════════════════════ */
(function () {
  var FALLBACK_EMAIL = 'info@apexrmgroup.com';
  var SITE_ORIGIN = 'https://apexrmgroup.com';

  function getApiBase() {
    var loaderScript = document.querySelector('script[src*="cms-loader.js"]');
    return loaderScript ? (loaderScript.getAttribute('data-api') || '').replace(/\/$/, '') : '';
  }

  function getSlug() {
    var match = window.location.pathname.match(/\/careers\/([^\/]+)\/?$/);
    if (match) {
      try { return decodeURIComponent(match[1]); } catch (e) { return match[1]; }
    }
    return new URLSearchParams(window.location.search).get('job') || '';
  }

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function byId(id) { return document.getElementById(id); }

  function formatDate(value, withTime) {
    var d = new Date(value);
    if (isNaN(d.getTime())) return '';
    var opts = { day: 'numeric', month: 'long', year: 'numeric' };
    if (withTime && (d.getHours() || d.getMinutes())) { opts.hour = '2-digit'; opts.minute = '2-digit'; }
    return d.toLocaleString('en-GB', opts);
  }

  var STATES = {
    closed: {
      icon: 'fa-hourglass-end',
      title: 'This opportunity is no longer open',
      text: 'Applications for this opportunity have closed. Take a look at the opportunities that are open right now.',
    },
    missing: {
      icon: 'fa-magnifying-glass',
      title: 'Opportunity not found',
      text: 'We couldn’t find this opportunity. It may have been removed. Take a look at the opportunities that are open right now.',
    },
    error: {
      icon: 'fa-wifi',
      title: 'We couldn’t load this opportunity',
      text: 'Please check your connection and refresh the page, or browse all current opportunities.',
    },
  };

  function showState(kind) {
    var s = STATES[kind];
    byId('opp-content').hidden = true;
    byId('opp-state-icon').className = 'fa-solid ' + s.icon;
    byId('opp-state-title').textContent = s.title;
    byId('opp-state-text').textContent = s.text;
    byId('opp-state').hidden = false;

    var heading = kind === 'closed' ? 'Opportunity closed' : (kind === 'missing' ? 'Opportunity not found' : 'Opportunity');
    byId('opp-title').textContent = heading;
    byId('opp-crumb').textContent = heading;
    byId('opp-company').textContent = '';
    byId('opp-tags').innerHTML = '';
    document.title = heading + ' | Careers at APEX SRM GROUP Ltd';
  }

  function trackApplyClick(apiBase, jobId) {
    if (!apiBase || !jobId) return;
    fetch(apiBase + '/api/public/careers/' + encodeURIComponent(jobId) + '/track-apply', { method: 'POST', mode: 'cors', keepalive: true }).catch(function () {});
  }

  function fact(icon, label, value) {
    return '<li><i class="fa-solid ' + icon + '"></i><div><small>' + escapeHtml(label) + '</small>' + escapeHtml(value) + '</div></li>';
  }

  function render(job, apiBase) {
    var company = job.category === 'EXTERNAL' ? (job.companyName || '') : 'Apex SRM Group';
    var deadline = job.deadline ? formatDate(job.deadline, true) : '';
    var shareUrl = SITE_ORIGIN + '/careers/' + encodeURIComponent(job.slug);

    document.title = job.title + ' | Careers at APEX SRM GROUP Ltd';
    byId('opp-title').textContent = job.title;
    byId('opp-crumb').textContent = job.title;
    byId('opp-company').textContent = company;

    var tags = [];
    tags.push('<span class="job-tag">' + (job.category === 'EXTERNAL' ? 'External opportunity' : 'Internal opportunity') + '</span>');
    if (job.type) tags.push('<span class="job-tag type">' + escapeHtml(job.type) + '</span>');
    if (job.location) tags.push('<span class="job-tag location">📍 ' + escapeHtml(job.location) + '</span>');
    if (deadline) tags.push('<span class="job-tag deadline">⏳ Deadline: ' + escapeHtml(deadline) + '</span>');
    byId('opp-tags').innerHTML = tags.join('');

    var imageEl = byId('opp-image');
    if (job.imageUrl) {
      imageEl.innerHTML = '<img src="' + escapeHtml(job.imageUrl) + '" alt="' + escapeHtml(job.title) + '" fetchpriority="high">';
      imageEl.hidden = false;
    }

    // Description is rich text written by staff in the Admin Portal.
    var hasDescription = job.description && job.description.replace(/<[^>]*>/g, '').trim().length > 0;
    byId('opp-description').innerHTML = hasDescription
      ? job.description
      : '<p>For full details about this opportunity, please use the Apply Now button.</p>';

    var facts = [];
    if (company) facts.push(fact('fa-building', 'Organisation', company));
    if (job.department) facts.push(fact('fa-layer-group', 'Department', job.department));
    if (job.type) facts.push(fact('fa-briefcase', 'Type', job.type));
    if (job.location) facts.push(fact('fa-location-dot', 'Location', job.location));
    if (job.createdAt) facts.push(fact('fa-calendar-plus', 'Posted', formatDate(job.createdAt, false)));
    if (deadline) facts.push(fact('fa-hourglass-half', 'Deadline', deadline));
    byId('opp-facts').innerHTML = facts.join('');

    var apply = byId('opp-apply');
    apply.href = job.externalUrl || ('mailto:' + FALLBACK_EMAIL + '?subject=' + encodeURIComponent(job.title + ' Application'));
    apply.addEventListener('click', function () { trackApplyClick(apiBase, job.id); });

    var shareText = job.title + (company ? ' at ' + company : '') + ' — ' + shareUrl;
    byId('opp-share-whatsapp').href = 'https://wa.me/?text=' + encodeURIComponent(shareText);
    byId('opp-share-linkedin').href = 'https://www.linkedin.com/sharing/share-offsite/?url=' + encodeURIComponent(shareUrl);
    var copyBtn = byId('opp-share-copy');
    copyBtn.addEventListener('click', function () {
      var label = copyBtn.querySelector('span');
      function done(text) { label.textContent = text; setTimeout(function () { label.textContent = 'Copy'; }, 2000); }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(shareUrl).then(function () { done('Copied!'); }, function () { window.prompt('Copy this link:', shareUrl); });
      } else {
        window.prompt('Copy this link:', shareUrl);
      }
    });

    byId('opp-state').hidden = true;
    byId('opp-content').hidden = false;
  }

  function init() {
    var slug = getSlug();
    var apiBase = getApiBase();
    if (!slug) { showState('missing'); return; }
    if (!apiBase) { showState('error'); return; }

    fetch(apiBase + '/api/public/careers?slug=' + encodeURIComponent(slug), { mode: 'cors' })
      .then(function (res) {
        if (res.status === 410) return showState('closed');
        if (res.status === 404) return showState('missing');
        if (!res.ok) return showState('error');
        return res.json().then(function (data) {
          if (data && data.item) render(data.item, apiBase);
          else showState('missing');
        });
      })
      .catch(function () { showState('error'); });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
