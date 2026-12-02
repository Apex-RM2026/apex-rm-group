// Serves the static site as-is, except for careers opportunity links:
//
//   /careers/<slug>        -> serves opportunity.html (that opportunity's own page)
//                             with <title>, description, og:* and twitter:* tags
//                             rewritten server-side so link previews (WhatsApp,
//                             LinkedIn, etc.) show the specific opportunity —
//                             those crawlers don't run opportunity.js.
//                             A CLOSED opportunity gets a generic "closed"
//                             preview and no details; the page itself shows
//                             the "no longer open" notice.
//   /careers?job=<slug>    -> 301 to /careers/<slug> (links shared before
//                             opportunities had their own pages).
//
// Requires "run_worker_first": ["/careers", "/careers.html", "/careers/*"] in
// wrangler.jsonc — otherwise Cloudflare serves those paths straight from the
// asset store and this script never runs for them.
const ADMIN_API = 'https://admin.apexrmgroup.com';
const SITE_ORIGIN = 'https://apexrmgroup.com';
const SITE_NAME = 'APEX SRM GROUP Ltd';

function stripHtml(html) {
  return String(html || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
}

// -> { state: 'open', job } | { state: 'closed' } | { state: 'missing' } | { state: 'error' }
async function fetchOpportunity(slug) {
  try {
    const res = await fetch(ADMIN_API + '/api/public/careers?slug=' + encodeURIComponent(slug));
    if (res.status === 410) return { state: 'closed' };
    if (res.status === 404) return { state: 'missing' };
    if (!res.ok) return { state: 'error' };
    const data = await res.json();
    return data && data.item ? { state: 'open', job: data.item } : { state: 'missing' };
  } catch (e) {
    return { state: 'error' };
  }
}

function setMeta(rewriter, selector, value) {
  return rewriter.on(selector, { element(el) { el.setAttribute('content', value); } });
}

async function serveOpportunity(request, env, url, slug) {
  // Fetch the page from the asset store. '/opportunity' (not '.html') because
  // Cloudflare's default html_handling redirects '/x.html' to '/x'.
  const assetResponse = await env.ASSETS.fetch(new Request(new URL('/opportunity', url), request));
  const contentType = assetResponse.headers.get('content-type') || '';
  if (!assetResponse.ok || !contentType.includes('text/html')) return assetResponse;

  const result = await fetchOpportunity(slug);
  // Admin API unreachable — serve the page untouched; opportunity.js retries in the browser.
  if (result.state === 'error') return assetResponse;

  const pageUrl = SITE_ORIGIN + '/careers/' + encodeURIComponent(slug);
  const rewriter = new HTMLRewriter();
  let title;
  let description;

  if (result.state === 'open') {
    const job = result.job;
    const company = job.category === 'EXTERNAL' ? (job.companyName || '') : 'Apex SRM Group';
    title = job.title + (company ? ' — ' + company : '') + ' | Careers at ' + SITE_NAME;
    const subtitle = [job.type, job.location].filter(Boolean).join(' · ');
    const descSource = stripHtml(job.description) || ('Apply for ' + job.title + ' at ' + (company || SITE_NAME) + '.');
    description = (subtitle ? subtitle + ' — ' : '') + descSource;
    if (description.length > 200) description = description.slice(0, 197) + '...';

    if (job.imageUrl) {
      setMeta(rewriter, 'meta[property="og:image"]', job.imageUrl);
      setMeta(rewriter, 'meta[name="twitter:image"]', job.imageUrl);
    }
    rewriter.on('link[rel="canonical"]', { element(el) { el.setAttribute('href', pageUrl); } });
  } else {
    title = (result.state === 'closed' ? 'Opportunity closed' : 'Opportunity not found') + ' | Careers at ' + SITE_NAME;
    description = 'This opportunity is no longer open. See the current opportunities at ' + SITE_NAME + '.';
    rewriter.on('head', { element(el) { el.append('<meta name="robots" content="noindex">', { html: true }); } });
  }

  rewriter.on('title', { element(el) { el.setInnerContent(title); } });
  setMeta(rewriter, 'meta[name="description"]', description);
  setMeta(rewriter, 'meta[property="og:title"]', title);
  setMeta(rewriter, 'meta[property="og:description"]', description);
  setMeta(rewriter, 'meta[property="og:url"]', pageUrl);
  setMeta(rewriter, 'meta[name="twitter:title"]', title);
  setMeta(rewriter, 'meta[name="twitter:description"]', description);

  const transformed = rewriter.transform(assetResponse);
  const headers = new Headers(transformed.headers);
  // The page changes when the opportunity is edited or closed — never let
  // browsers or shared caches hold on to a stale copy.
  headers.set('Cache-Control', 'no-store');
  const status = result.state === 'open' ? 200 : 404;
  return new Response(transformed.body, { status, headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    // Legacy share links: /careers?job=<slug> -> /careers/<slug>
    if (path === '/careers' || path === '/careers.html') {
      const slug = url.searchParams.get('job');
      if (slug) {
        return Response.redirect(url.origin + '/careers/' + encodeURIComponent(slug), 301);
      }
      return env.ASSETS.fetch(request);
    }

    // One opportunity's own page: /careers/<slug>
    const match = path.match(/^\/careers\/([^\/]+)\/?$/);
    if (match && (request.method === 'GET' || request.method === 'HEAD')) {
      let slug;
      try { slug = decodeURIComponent(match[1]); } catch (e) { slug = match[1]; }
      return serveOpportunity(request, env, url, slug);
    }

    return env.ASSETS.fetch(request);
  },
};
