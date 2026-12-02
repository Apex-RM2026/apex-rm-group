/* ════════════════════════════════════════════════════════════════
   OPPORTUNITY PAGE — one opportunity's own page (opportunity.html).

   Live address: /careers/<slug>  (worker.js serves opportunity.html there
   and fills in the link-preview tags, including the full-size photo).
   For local testing the page also accepts opportunity.html?job=<slug>.

   While the opportunity is OPEN in the Admin Portal it shows a small photo
   (click to enlarge), the details, the description, Apply Now and share
   buttons. Once it is CLOSED (manually or because its deadline passed) the
   API returns no details and this page shows a "no longer open" notice.

   The right-hand sidebar (advertisements, follow buttons, information
   boxes) and the page's headings come from Admin Portal → Careers →
   Opportunity Page, stored as PageContent page "opportunity" / "layout".
   ════════════════════════════════════════════════════════════════ */
(function () {
  var FALLBACK_EMAIL = 'info@apexrmgroup.com';
  var SITE_ORIGIN = 'https://apexrmgroup.com';
  var LAYOUT_CACHE_KEY = 'apex_cms_opportunity'; // written by cms-loader.js

  // Used until the Admin Portal's saved layout arrives (and if it never does).
  // Keep in sync with DEFAULT_LAYOUT in apex-admin-portal/components/OpportunityPageEditor.tsx.
  var DEFAULT_LAYOUT = {
    detailsTitle: 'Opportunity Details',
    descriptionTitle: 'About This Opportunity',
    applyLabel: 'Apply Now',
    applyNote: '',
    shareTitle: 'Share This Opportunity',
    sidebarOrder: ['ads', 'follow', 'info'],
    adsLabel: 'Sponsored',
    ads: [],
    followTitle: 'Follow Apex SRM Group',
    followSubtitle: 'Be the first to hear about new opportunities.',
    followLinks: [
      { label: 'WhatsApp Channel', url: 'https://whatsapp.com/channel/0029VbD2onpA89MfY4KJcG19', icon: 'whatsapp', iconUrl: '' },
      { label: 'LinkedIn Page', url: 'https://www.linkedin.com/company/116016508', icon: 'linkedin', iconUrl: '' },
    ],
    infoBlocks: [],
  };

  var ICONS = {
    whatsapp:  { cls: 'fa-brands fa-whatsapp',    color: '#25D366' },
    linkedin:  { cls: 'fa-brands fa-linkedin-in', color: '#0A66C2' },
    facebook:  { cls: 'fa-brands fa-facebook-f',  color: '#1877F2' },
    x:         { cls: 'fa-brands fa-x-twitter',   color: '#000000' },
    instagram: { cls: 'fa-brands fa-instagram',   color: '#E4405F' },
    youtube:   { cls: 'fa-brands fa-youtube',     color: '#FF0000' },
    tiktok:    { cls: 'fa-brands fa-tiktok',      color: '#010101' },
    telegram:  { cls: 'fa-brands fa-telegram',    color: '#26A5E4' },
    email:     { cls: 'fa-solid fa-envelope',     color: '#0A1628' },
    link:      { cls: 'fa-solid fa-link',         color: '#1A6B8A' },
  };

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
    return String(str == null ? '' : str).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // Only allow ordinary link types from admin-entered URLs.
  function safeUrl(url) {
    url = String(url || '').trim();
    if (!url) return '';
    if (/^(https?:|mailto:|tel:)/i.test(url)) return url;
    if (/^[^\s@\/]+@[^\s@\/]+\.[^\s@\/]+$/.test(url)) return 'mailto:' + url;
    if (/^(www\.|[a-z0-9-]+\.[a-z]{2,})/i.test(url)) return 'https://' + url;
    return '';
  }

  function byId(id) { return document.getElementById(id); }
  function setText(id, value) { var el = byId(id); if (el && value) el.textContent = value; }

  function formatDate(value, withTime) {
    var d = new Date(value);
    if (isNaN(d.getTime())) return '';
    var opts = { day: 'numeric', month: 'long', year: 'numeric' };
    if (withTime && (d.getHours() || d.getMinutes())) { opts.hour = '2-digit'; opts.minute = '2-digit'; }
    return d.toLocaleString('en-GB', opts);
  }

  /* ── Page layout & sidebar (from the Admin Portal) ─────────────── */

  function parseLayout(content) {
    if (!content || !content.layout) return null;
    try {
      var raw = JSON.parse(content.layout);
      var layout = {};
      Object.keys(DEFAULT_LAYOUT).forEach(function (k) {
        layout[k] = raw[k] !== undefined && raw[k] !== null ? raw[k] : DEFAULT_LAYOUT[k];
      });
      return layout;
    } catch (e) { return null; }
  }

  // An ad's photos: newline-separated `images` (current) or a single `imageUrl` (older saves).
  function adImages(a) {
    var list = String(a.images || '').split('\n').map(function (u) { return u.trim(); }).filter(Boolean);
    if (!list.length && a.imageUrl) list = [a.imageUrl];
    return list;
  }

  // One photo -> fixed image. Two or more -> they cross-fade one after another every 4 seconds.
  function adMediaHtml(images, alt) {
    if (!images.length) return '';
    if (images.length === 1) return '<img src="' + escapeHtml(images[0]) + '" alt="' + escapeHtml(alt) + '" loading="lazy">';
    return '<div class="opp-ad-slider" data-slider>' +
      images.map(function (src, i) {
        return '<img src="' + escapeHtml(src) + '" alt="' + escapeHtml(alt) + '"' + (i === 0 ? ' class="active"' : ' loading="lazy"') + '>';
      }).join('') +
      '<div class="opp-ad-dots">' + images.map(function (_, i) { return '<span' + (i === 0 ? ' class="active"' : '') + '></span>'; }).join('') + '</div>' +
    '</div>';
  }

  var sliderTimers = [];
  function startAdSliders(root) {
    sliderTimers.forEach(clearInterval);
    sliderTimers = [];
    root.querySelectorAll('[data-slider]').forEach(function (slider) {
      var imgs = slider.querySelectorAll('img');
      var dots = slider.querySelectorAll('.opp-ad-dots span');
      var current = 0;
      sliderTimers.push(setInterval(function () {
        imgs[current].classList.remove('active');
        dots[current].classList.remove('active');
        current = (current + 1) % imgs.length;
        imgs[current].classList.add('active');
        dots[current].classList.add('active');
      }, 4000));
    });
  }

  function adsBox(layout) {
    var ads = (layout.ads || []).filter(function (a) { return adImages(a).length || a.title || a.text; });
    if (!ads.length) return '';
    var html = ads.map(function (a) {
      var inner =
        adMediaHtml(adImages(a), a.title || 'Advertisement') +
        (a.title ? '<div class="opp-ad-title">' + escapeHtml(a.title) + '</div>' : '') +
        (a.text ? '<div class="opp-ad-text">' + escapeHtml(a.text) + '</div>' : '');
      var href = safeUrl(a.linkUrl);
      return href
        ? '<a class="opp-ad" href="' + escapeHtml(href) + '" target="_blank" rel="noopener sponsored">' + inner + '</a>'
        : '<div class="opp-ad">' + inner + '</div>';
    }).join('');
    return '<div class="opp-box">' + (layout.adsLabel ? '<span class="opp-label">' + escapeHtml(layout.adsLabel) + '</span>' : '') + html + '</div>';
  }

  function followBox(layout) {
    var links = (layout.followLinks || []).filter(function (l) { return safeUrl(l.url); });
    if (!links.length) return '';
    var buttons = links.map(function (l) {
      var icon = ICONS[l.icon] || ICONS.link;
      var iconHtml = l.iconUrl
        ? '<img src="' + escapeHtml(l.iconUrl) + '" alt="">'
        : '<i class="' + icon.cls + '"></i>';
      return '<a href="' + escapeHtml(safeUrl(l.url)) + '" target="_blank" rel="noopener noreferrer" style="--brand:' + icon.color + '">' +
        '<span class="opp-follow-icon">' + iconHtml + '</span>' +
        '<span class="opp-follow-label">' + escapeHtml(l.label || 'Follow us') + '</span>' +
        '<i class="fa-solid fa-arrow-right"></i>' +
      '</a>';
    }).join('');
    return '<div class="opp-box">' +
      (layout.followTitle ? '<h3 class="opp-box-title">' + escapeHtml(layout.followTitle) + '</h3>' : '') +
      (layout.followSubtitle ? '<p class="opp-box-text">' + escapeHtml(layout.followSubtitle) + '</p>' : '') +
      '<div class="opp-follow">' + buttons + '</div>' +
    '</div>';
  }

  function infoBoxes(layout) {
    return (layout.infoBlocks || []).filter(function (b) { return b.title || b.body; }).map(function (b) {
      var href = safeUrl(b.buttonUrl);
      return '<div class="opp-box">' +
        (b.title ? '<h3 class="opp-box-title">' + escapeHtml(b.title) + '</h3>' : '') +
        (b.body ? '<p class="opp-box-text">' + escapeHtml(b.body) + '</p>' : '') +
        (href && b.buttonLabel ? '<a class="btn-outline" href="' + escapeHtml(href) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(b.buttonLabel) + '</a>' : '') +
      '</div>';
    }).join('');
  }

  // The shared layout from the Admin Portal, and this opportunity's own text
  // overrides (set per opportunity in its edit form). Overrides win when filled.
  var currentLayout = DEFAULT_LAYOUT;
  var jobLabels = {};

  function label(key) {
    var own = jobLabels && typeof jobLabels[key] === 'string' ? jobLabels[key].trim() : '';
    return own || currentLayout[key] || DEFAULT_LAYOUT[key] || '';
  }

  function applyLabels() {
    setText('opp-details-title', label('detailsTitle'));
    setText('opp-description-title', label('descriptionTitle'));
    setText('opp-apply-label', label('applyLabel'));
    setText('opp-share-title', label('shareTitle'));
    var noteText = label('applyNote');
    var note = byId('opp-apply-note');
    note.textContent = noteText;
    note.hidden = !noteText;
  }

  function applyLayout(layout) {
    currentLayout = layout;
    applyLabels();

    var builders = { ads: adsBox, follow: followBox, info: infoBoxes };
    var order = (layout.sidebarOrder || DEFAULT_LAYOUT.sidebarOrder).filter(function (k) { return builders[k]; });
    var html = order.map(function (k) { return builders[k](layout); }).join('');
    var aside = byId('opp-aside');
    aside.innerHTML = html;
    aside.hidden = !html;
    startAdSliders(aside);
    byId('opp-content').classList.toggle('no-aside', !html);
  }

  function loadLayout(apiBase) {
    var cached = null;
    try { cached = parseLayout((JSON.parse(localStorage.getItem(LAYOUT_CACHE_KEY) || 'null') || {}).content); } catch (e) {}
    applyLayout(cached || DEFAULT_LAYOUT);
    if (!apiBase) return;
    fetch(apiBase + '/api/public/content?page=opportunity', { mode: 'cors' })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (data) {
        if (!data) return;
        applyLayout(parseLayout(data.content) || DEFAULT_LAYOUT);
      })
      .catch(function () {});
  }

  /* ── Closed / missing / error states ───────────────────────────── */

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

  /* ── The opportunity itself ────────────────────────────────────── */

  function trackApplyClick(apiBase, jobId) {
    if (!apiBase || !jobId) return;
    fetch(apiBase + '/api/public/careers/' + encodeURIComponent(jobId) + '/track-apply', { method: 'POST', mode: 'cors', keepalive: true }).catch(function () {});
  }

  function fact(icon, label, value, highlight) {
    return '<li' + (highlight ? ' class="highlight"' : '') + '><i class="fa-solid ' + icon + '"></i><div><small>' + escapeHtml(label) + '</small>' + escapeHtml(value) + '</div></li>';
  }

  function wireLightbox(imageUrl, alt) {
    var box = byId('opp-lightbox');
    var img = box.querySelector('img');
    function close() { box.hidden = true; document.body.style.overflow = ''; }
    byId('opp-image').addEventListener('click', function () {
      img.src = imageUrl;
      img.alt = alt;
      box.hidden = false;
      document.body.style.overflow = 'hidden';
    });
    box.addEventListener('click', close);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !box.hidden) close(); });
  }

  function render(job, apiBase) {
    var company = job.category === 'EXTERNAL' ? (job.companyName || '') : 'Apex SRM Group';
    // Only the deadline wording typed in the Admin Portal is shown; the real
    // closing date/time is never sent to the website.
    var deadline = String(job.deadlineText || '').trim();
    jobLabels = job.pageLabels && typeof job.pageLabels === 'object' ? job.pageLabels : {};
    applyLabels();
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

    // Small photo on the page — click to see it full size.
    var imageEl = byId('opp-image');
    if (job.imageUrl) {
      imageEl.innerHTML =
        '<img src="' + escapeHtml(job.imageUrl) + '" alt="' + escapeHtml(job.title) + '" fetchpriority="high">' +
        '<span class="opp-image-zoom"><i class="fa-solid fa-expand"></i> View full image</span>';
      imageEl.hidden = false;
      wireLightbox(job.imageUrl, job.title);
    }

    // Details first, right under the photo.
    var facts = [];
    if (company) facts.push(fact('fa-building', 'Organisation', company));
    if (job.type) facts.push(fact('fa-briefcase', 'Type', job.type));
    if (job.location) facts.push(fact('fa-location-dot', 'Location', job.location));
    if (job.createdAt) facts.push(fact('fa-calendar-plus', 'Posted', formatDate(job.createdAt, false)));
    if (deadline) facts.push(fact('fa-hourglass-half', 'Deadline', deadline, true));
    byId('opp-facts').innerHTML = facts.join('');

    // Description is rich text written by staff in the Admin Portal.
    var hasDescription = job.description && job.description.replace(/<[^>]*>/g, '').trim().length > 0;
    byId('opp-description').innerHTML = hasDescription
      ? job.description
      : '<p>For full details about this opportunity, please use the button below.</p>';

    // Apply Now comes after all the information.
    var apply = byId('opp-apply');
    apply.href = safeUrl(job.externalUrl) || ('mailto:' + FALLBACK_EMAIL + '?subject=' + encodeURIComponent(job.title + ' Application'));
    apply.addEventListener('click', function () { trackApplyClick(apiBase, job.id); });
    var deadlineEl = byId('opp-apply-deadline');
    if (deadline) {
      deadlineEl.textContent = 'Deadline: ' + deadline;
      deadlineEl.hidden = false;
    }

    var shareText = job.title + (company ? ' at ' + company : '') + ' — ' + shareUrl;
    byId('opp-share-whatsapp').href = 'https://wa.me/?text=' + encodeURIComponent(shareText);
    byId('opp-share-linkedin').href = 'https://www.linkedin.com/sharing/share-offsite/?url=' + encodeURIComponent(shareUrl);
    var copyBtn = byId('opp-share-copy');
    copyBtn.addEventListener('click', function () {
      var label = copyBtn.querySelector('span');
      function done(text) { label.textContent = text; setTimeout(function () { label.textContent = 'Copy link'; }, 2000); }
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
    loadLayout(apiBase);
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
