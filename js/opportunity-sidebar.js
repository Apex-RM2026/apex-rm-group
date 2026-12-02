/* ════════════════════════════════════════════════════════════════
   OPPORTUNITY SIDEBAR — shared by careers.html and opportunity.html.

   Renders the right-hand column (advertisements, follow buttons,
   information boxes) managed in Admin Portal → Careers → Opportunity Page
   (PageContent page "opportunity", field "layout"), and keeps it sticky
   just under the navbar while the visitor scrolls. Because the aside is a
   grid item stretched to the row height, the sticky column stops where the
   opportunity content ends — it never runs over the footer.

   Usage:
     ApexOpportunitySidebar.load(apiBase, asideEl, layoutEl, onLayout)
       asideEl  — the <aside class="opp-aside"> to fill
       layoutEl — the grid container; gets class "no-aside" when empty
       onLayout — optional callback(layout) every time a layout is applied
   ════════════════════════════════════════════════════════════════ */
window.ApexOpportunitySidebar = (function () {
  var CACHE_KEY = 'apex_opportunity_layout';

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

  function parseLayout(raw) {
    if (!raw) return null;
    try {
      var data = typeof raw === 'string' ? JSON.parse(raw) : raw;
      var layout = {};
      Object.keys(DEFAULT_LAYOUT).forEach(function (k) {
        layout[k] = data[k] !== undefined && data[k] !== null ? data[k] : DEFAULT_LAYOUT[k];
      });
      return layout;
    } catch (e) { return null; }
  }

  /* ── Boxes ─────────────────────────────────────────────────────── */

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

  /* ── Ad photo slideshows ───────────────────────────────────────── */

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

  /* ── Sticky position ───────────────────────────────────────────── */

  // Sticks just below the (fixed, size-changing) navbar. If the sidebar is
  // taller than the space left on screen, it sticks by its bottom edge
  // instead, so the visitor can still scroll through all of it.
  function keepSticky(aside) {
    var GAP = 16;
    var navbar = document.getElementById('navbar');
    var ticking = false;
    function update() {
      ticking = false;
      var inner = aside.querySelector('.opp-aside-inner');
      if (!inner) return;
      var navBottom = navbar ? Math.max(0, navbar.getBoundingClientRect().bottom) : 0;
      var top = navBottom + GAP;
      var spare = window.innerHeight - top - GAP;
      if (inner.offsetHeight > spare) top = window.innerHeight - inner.offsetHeight - GAP;
      aside.style.setProperty('--aside-top', Math.round(top) + 'px');
    }
    function schedule() {
      if (!ticking) { ticking = true; window.requestAnimationFrame(update); }
    }
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    aside.addEventListener('load', schedule, true); // ad images finishing changes the height
    if (window.ResizeObserver) new ResizeObserver(schedule).observe(aside);
    return schedule;
  }

  /* ── Public API ────────────────────────────────────────────────── */

  function load(apiBase, aside, layoutEl, onLayout) {
    if (!aside) return;
    var refreshSticky = keepSticky(aside);

    function apply(layout) {
      var builders = { ads: adsBox, follow: followBox, info: infoBoxes };
      var order = (layout.sidebarOrder || DEFAULT_LAYOUT.sidebarOrder).filter(function (k) { return builders[k]; });
      var html = order.map(function (k) { return builders[k](layout); }).join('');
      aside.innerHTML = html ? '<div class="opp-aside-inner">' + html + '</div>' : '';
      aside.hidden = !html;
      if (layoutEl) layoutEl.classList.toggle('no-aside', !html);
      startAdSliders(aside);
      refreshSticky();
      if (onLayout) onLayout(layout);
    }

    var cached = null;
    try { cached = parseLayout(localStorage.getItem(CACHE_KEY)); } catch (e) {}
    apply(cached || DEFAULT_LAYOUT);

    if (!apiBase) return;
    fetch(apiBase + '/api/public/content?page=opportunity', { mode: 'cors' })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (data) {
        if (!data) return;
        var raw = data.content && data.content.layout;
        apply(parseLayout(raw) || DEFAULT_LAYOUT);
        try {
          if (raw) localStorage.setItem(CACHE_KEY, raw);
          else localStorage.removeItem(CACHE_KEY);
        } catch (e) {}
      })
      .catch(function () {});
  }

  return { load: load, DEFAULT_LAYOUT: DEFAULT_LAYOUT, safeUrl: safeUrl, escapeHtml: escapeHtml };
})();
