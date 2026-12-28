#!/usr/bin/env node
// Generates every page of the site from content/apps.mjs and
// content/apps/<slug>/*.html: home, apps index, app pages, legal and support
// documents, /legal/, 404 and the legacy URLs. Output is committed; the deployed site is still plain static files.
//
//   node tools/build.mjs          # write files
//   node tools/build.mjs --check  # exit 1 if anything is out of date
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APPS, DOC_TITLES } from '../content/apps.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ORIGIN = 'https://wilmoth.engineering';
const CHECK = process.argv.includes('--check');
const DOC_ORDER = ['privacy', 'terms', 'support'];
const stale = [];

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function out(rel, html) {
  const file = join(ROOT, rel);
  if (CHECK) {
    if (!existsSync(file) || readFileSync(file, 'utf8') !== html) stale.push(rel);
    return;
  }
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
}

// ---------------------------------------------------------------- partials

const JW = 'https://jacobwilmoth.com';

// Icons live at the site root; sources and the master mark are in the
// we-brand-claude repo (final/, built by tools/final.py).
const ICONS = `<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">`;

// image: a 1200x630 crop of a real capture in assets/og/.
function head({ title, description, canonical, noindex, image }) {
  const social = noindex || !canonical ? '' : `<meta property="og:type" content="website">
<meta property="og:site_name" content="Wilmoth Engineering">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${ORIGIN}${canonical}">
<meta property="og:image" content="${ORIGIN}/assets/og/${image.name}.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(image.alt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${ORIGIN}/assets/og/${image.name}.jpg">
`;
  return `<!DOCTYPE html>
<html lang="en" data-site="we">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)}</title>
${description ? `<meta name="description" content="${esc(description)}">\n` : ''}${canonical ? `<link rel="canonical" href="${ORIGIN}${canonical}">\n` : ''}${noindex ? '<meta name="robots" content="noindex">\n' : ''}<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#0e0d0c">
${social}${ICONS}
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..700&amp;family=B612+Mono&amp;display=swap">
<link rel="stylesheet" href="/css/tokens.css">
<link rel="stylesheet" href="/css/chrome.css">
<link rel="stylesheet" href="/css/style.css">
</head>`;
}

// The WE mark: one PCB trace (the W's right leg is the E's spine) starting at
// a via. Drawn lighter than the icon so its lines match the aperture mark on
// jacobwilmoth.com: both come out near 1.9px in the header.
const MARK = `<svg viewBox="8 15 48 34" width="34" height="24" aria-hidden="true"><path d="M14 25V45L25 34L36 45H52M36 45V21H52M36 33H48" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"/><path class="mark-dot" fill-rule="evenodd" d="M9 21a5 5 0 1 0 10 0a5 5 0 1 0-10 0ZM11.7 21a2.3 2.3 0 1 0 4.6 0a2.3 2.3 0 1 0-4.6 0Z"/></svg>`;

function header(current) {
  const item = (href, label, key) =>
    `<li><a href="${href}"${current === key ? ' aria-current="page"' : ''}>${label}</a></li>`;
  return `<a class="skip-link" href="#main">Skip to content</a>
<header class="bar">
  <div class="wrap bar-in">
    <a class="mark" href="/" aria-label="Wilmoth Engineering, home">${MARK}</a>
    <nav class="site-nav" aria-label="Primary">
      <ul>
        ${item('/apps/', 'Apps', 'apps')}
        ${item('/#consulting', 'Consulting', 'consulting')}
        ${item('/#support', 'Support', 'support')}
        ${item('/#contact', 'Contact', 'contact')}
      </ul>
    </nav>
    <nav class="sites" aria-label="Sites">
      <a href="${JW}/">Jacob Wilmoth</a><span aria-hidden="true">/</span><a href="/" aria-current="true">Wilmoth Engineering</a>
    </nav>
  </div>
</header>`;
}

// Only released apps reach the public site; see `draft` in content/apps.mjs.
const published = APPS.filter(a => !a.draft);
const drafts = APPS.filter(a => a.draft);
const docsOf = app => DOC_ORDER.filter(d => app.docs[d]);
// A draft's own URLs: the legacy addresses App Store Connect already has.
const legacyUrl = (app, d) => app.docs[d].legacy[0].replace(/(\/index)?\.html$/, '');
const appUrl = app => `/apps/${app.slug}/`;
const docUrl = (app, d) => `/apps/${app.slug}/${d}`;
const docTitle = (app, d) => app.docs[d].title || DOC_TITLES[d];
const fragmentOf = (app, d) => readFileSync(join(ROOT, 'content/apps', app.slug, `${d}.html`), 'utf8');
const imageOf = app => ({ name: app.slug, alt: app.lead?.alt || '' });

function appIcon(app, size = 56) {
  if (app.icon) return `<img class="app-icon" src="${app.icon}" alt="" width="${size}" height="${size}" decoding="async">`;
  return `<span class="app-icon app-icon--mono" style="--size:${size}px" aria-hidden="true">${esc(app.monogram || app.name[0])}</span>`;
}

function shot(s, { sizes, eager = false, caption = true }) {
  const src = w => `/assets/screens/${s.file}-${w}.webp`;
  const small = s.widths[0];
  return `<figure class="shot">
      <img src="${src(small)}" srcset="${s.widths.map(w => `${src(w)} ${w}w`).join(', ')}" sizes="${sizes}" width="${s.w}" height="${s.h}" alt="${esc(s.alt)}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">${caption ? `
      <figcaption>${esc(s.caption)}</figcaption>` : ''}
    </figure>`;
}

function footer() {
  return `<footer class="foot">
  <div class="wrap">
    <div class="foot-grid">
      <div>
        <h2>Wilmoth Engineering</h2>
        <ul>
          <li><a href="/apps/">Apps</a></li>
          <li><a href="/#consulting">Consulting</a></li>
          <li><a href="/#support">Support</a></li>
          <li><a href="/legal/">Privacy and terms</a></li>
        </ul>
      </div>
      <div>
        <h2>Jacob Wilmoth</h2>
        <ul>
          <li><a href="${JW}/builds/">Builds</a></li>
          <li><a href="${JW}/photographs/">Photographs</a></li>
          <li><a href="${JW}/about/">About</a></li>
        </ul>
      </div>
      <div>
        <h2>Contact</h2>
        <ul>
          <li><a href="mailto:hello@wilmoth.engineering">hello@wilmoth.engineering</a></li>
        </ul>
      </div>
    </div>
    <p class="foot-legal">&copy; 2026 Wilmoth Engineering, LLC. All rights reserved. Made by Jacob Wilmoth.</p>
  </div>
</footer>`;
}

const page = (headHtml, current, main) => `${headHtml}
<body>
${header(current)}

${main}

${footer()}
</body>
</html>
`;

// ---------------------------------------------------------------- pages

function homePage() {
  const [cannery] = published.filter(a => a.slug === 'cannery');
  const doodle = published.find(a => a.slug === 'doodle-a-day');
  const snap = published.find(a => a.slug === 'snap-and-wind');
  const title = 'Wilmoth Engineering: apps and electrical engineering';
  const description = 'A small studio by Jacob Wilmoth. Native apps for Mac, iPad and iPhone, including the CANnery CAN bus analyzer, and remote electrical and embedded consulting.';
  return page(head({ title, description, canonical: '/', image: imageOf(cannery) }), '', `<main id="main">
  <section class="front wrap" aria-labelledby="front-h">
    <div>
      <h1 id="front-h">Apps and electrical engineering from one small studio</h1>
      <p class="lede">Native apps for Mac, iPad and iPhone, and electrical and embedded work for clients. Made by <a href="${JW}/">Jacob Wilmoth</a>.</p>
      <p class="btn-row"><a class="btn btn-primary" href="${appUrl(cannery)}">See CANnery</a><a class="btn" href="#consulting">Consulting</a></p>
    </div>
    <ul class="front-apps" aria-label="Apps">
      ${published.slice(0, 3).map(app => `<li><a href="${appUrl(app)}">${appIcon(app, 64)}<span><strong>${esc(app.name)}</strong><span>${esc(app.kind)}</span><span>${esc(app.platforms)}</span></span></a></li>`).join('\n      ')}
    </ul>
    ${shot(cannery.lead, { sizes: '(max-width: 860px) 92vw, 840px', eager: true })}
  </section>

  <section class="section wrap pair" aria-labelledby="doodle-h">
    <div class="pair-copy">
      <h2 id="doodle-h">${esc(doodle.name)}</h2>
      <p>${esc(doodle.summary)}</p>
      <p class="more"><a href="${appUrl(doodle)}">More about ${esc(doodle.name)}</a></p>
    </div>
    ${shot(doodle.lead, { sizes: '(max-width: 860px) 92vw, 720px' })}
  </section>

  <section class="section wrap pair pair--flip" aria-labelledby="snap-h">
    <div class="pair-copy">
      <h2 id="snap-h">${esc(snap.name)}</h2>
      <p>${esc(snap.summary)}</p>
      <p class="more"><a href="${appUrl(snap)}">More about ${esc(snap.name)}</a></p>
    </div>
    ${shot(snap.lead, { sizes: '(max-width: 860px) 92vw, 720px' })}
  </section>

  <div class="wrap">
    <section class="plain-section" id="consulting" aria-labelledby="consulting-h">
      <h2 id="consulting-h">Consulting</h2>
      <div>
        <p class="lede">EV conversion planning, off-grid and solar electrical systems, circuit design, and iOS or embedded development, as a specialist or a full build partner.</p>
        <p>Wilmoth Engineering, LLC works remotely, by project or on retainer. There is more on EV engineering at <a href="https://evengineeringlab.com" rel="noopener">evengineeringlab.com</a>.</p>
      </div>
    </section>

    <section class="plain-section" id="support" aria-labelledby="support-h">
      <h2 id="support-h">Support</h2>
      <div>
        <p>Each app has its own support page. If that doesn&rsquo;t cover it, email and name the app.</p>
        <ul>
          ${published.map(app => `<li><a href="${docUrl(app, 'support')}">${esc(app.name)} support</a></li>`).join('\n          ')}
          <li><a href="/legal/">Privacy and terms</a></li>
        </ul>
      </div>
    </section>

    <section class="plain-section" id="contact" aria-labelledby="contact-h">
      <h2 id="contact-h">Contact</h2>
      <div>
        <p><a class="big-mail" href="mailto:hello@wilmoth.engineering">hello@wilmoth.engineering</a></p>
        <p class="muted">For consulting, say what you&rsquo;re building and where it is now.</p>
      </div>
    </section>
  </div>
</main>`);
}

// mode: 'public'  canonical /apps/<slug>/<doc> page (and its legacy copies)
//       'unlisted' a draft app's legacy URL: no overview, tabs between its
//                  own legacy URLs, noindex, nothing else links here
//       'preview'  local-only drafts/apps/<slug>/<doc>/
function docPage(app, d, mode = 'public') {
  const title = `${docTitle(app, d)} — ${app.name} | Wilmoth Engineering`;
  const unlisted = mode === 'unlisted';
  const url = x => unlisted ? legacyUrl(app, x) : docUrl(app, x);
  const tabs = (unlisted ? [] : [`<li><a href="${appUrl(app)}">Overview</a></li>`])
    .concat(docsOf(app).map(x => `<li><a href="${url(x)}"${x === d ? ' aria-current="page"' : ''}>${docTitle(app, x)}</a></li>`))
    .join('\n          ');
  const appTag = unlisted ? 'div' : 'a';
  return page(head({
    title, canonical: mode === 'public' ? docUrl(app, d) : null, noindex: mode !== 'public',
    description: mode === 'public' ? `${docTitle(app, d)} for ${app.name}, ${app.platforms}.` : '', image: imageOf(app),
  }), d === 'support' && !unlisted ? 'support' : '', `<main id="main" class="doc wrap">
  <aside class="doc-rail">
    <${appTag} class="doc-app"${unlisted ? '' : ` href="${appUrl(app)}"`}>
      ${appIcon(app, 44)}
      <span><span class="doc-app-name">${esc(app.name)}</span><span class="doc-app-meta">${esc(app.platforms)}</span></span>
    </${appTag}>
    <nav aria-label="${esc(app.name)} pages">
      <ul class="doc-tabs">
          ${tabs}
      </ul>
    </nav>
  </aside>

  <article class="legal">
${fragmentOf(app, d)}  </article>
</main>`);
}

function landingPage(app) {
  const store = app.appStore
    ? `<a class="btn btn-primary" href="${app.appStore}" rel="noopener">View on the App Store</a>`
    : '';
  const overviewPath = join(ROOT, 'content/apps', app.slug, 'overview.html');
  const spec = existsSync(overviewPath) ? readFileSync(overviewPath, 'utf8').trimEnd() : `  <section class="features" aria-labelledby="spec-h">
    <h2 id="spec-h">What it does</h2>
    <ul class="spec-list">
      ${app.facts.map(f => `<li>${esc(f)}</li>`).join('\n      ')}
    </ul>
  </section>`;
  const shotSizes = app.layout === 'phone' ? '(max-width: 1080px) 44vw, 310px' : '(max-width: 860px) 92vw, 650px';
  // Phone captures open the page as a row; a wide lead capture opens it alone.
  const phones = app.layout === 'phone';
  const lead = !app.lead ? '' : `
  <div class="app-lead${phones ? ' app-lead--later' : app.layout === 'landscape' ? ' app-lead--mid' : ''}">
    ${shot(app.lead, { sizes: phones ? '(max-width: 1080px) 92vw, 1000px' : '(max-width: 1440px) 92vw, 1328px', eager: !phones })}
  </div>
`;
  const shots = !app.shots ? '' : `
  <section class="shots shots--${app.layout}" aria-label="Screenshots">
    ${app.shots.map(s => shot(s, { sizes: shotSizes, eager: phones })).join('\n    ')}
  </section>
`;
  return page(head({
    title: `${app.name} — ${app.kind} | Wilmoth Engineering`, description: app.summary,
    canonical: app.draft ? null : appUrl(app), noindex: app.draft, image: imageOf(app),
  }), 'apps', `<main id="main" class="wrap">
  <header class="app-top">
    ${appIcon(app, 96)}
    <div>
      <h1>${esc(app.name)}</h1>
      <p class="kind">${esc(app.kind)} for ${esc(app.platforms)}</p>
    </div>
    ${store}
  </header>
  <p class="app-sum">${esc(app.summary)}</p>
${phones ? shots : lead}
${spec}
${phones ? lead : shots}
  <section class="features" aria-labelledby="docs-h">
    <h2 id="docs-h">Documents and support</h2>
    <ul class="doc-links">
      ${docsOf(app).map(d => `<li><a href="${docUrl(app, d)}">${docTitle(app, d)}</a></li>`).join('\n      ')}
    </ul>
  </section>
</main>`);
}

// One compact row per app, so the page still works with twenty of them.
function appsIndex() {
  return page(head({
    title: 'Apps | Wilmoth Engineering', canonical: '/apps/', image: imageOf(published[0]),
    description: 'Mac, iPad and iPhone apps from Wilmoth Engineering, with their privacy, terms and support pages.',
  }), 'apps', `<main id="main" class="wrap">
  <header class="page-head">
    <h1>Apps</h1>
    <p class="lede">For Mac, iPad and iPhone. None of them need an account.</p>
  </header>
  <ul class="rows">
    ${published.map(app => `<li class="app-row">
      ${appIcon(app, 72)}
      <div>
        <h2><a href="${appUrl(app)}">${esc(app.name)}</a></h2>
        <p>${esc(app.summary)}</p>
      </div>
      <p class="meta">${esc(app.kind)}<span>${esc(app.platforms)}</span></p>
      <a class="btn" href="${app.appStore}" rel="noopener" aria-label="${esc(app.name)} on the App Store">App Store</a>
    </li>`).join('\n    ')}
  </ul>
  <p class="app-close"><a href="/legal/">Privacy, terms and support for every app</a></p>
</main>`);
}

// Every released app's documents in one place. Dates come from the documents.
function legalIndex() {
  const updated = (app, d) => fragmentOf(app, d).match(/Last updated: ([^<]+?)\.?</)?.[1];
  return page(head({
    title: 'Privacy and terms | Wilmoth Engineering', canonical: '/legal/', image: imageOf(published[0]),
    description: 'Privacy policies, terms and support pages for every Wilmoth Engineering app.',
  }), '', `<main id="main" class="wrap">
  <header class="page-head">
    <h1>Privacy and terms</h1>
    <p class="lede">The documents for each app, with the date each was last updated.</p>
  </header>
  <ul class="rows">
    ${published.map(app => `<li class="legal-row">
      ${appIcon(app, 48)}
      <h2><a href="${appUrl(app)}">${esc(app.name)}</a></h2>
      <ul class="legal-docs">
        ${docsOf(app).map(d => `<li><a href="${docUrl(app, d)}">${docTitle(app, d)}</a>${updated(app, d) ? `<span>${updated(app, d)}</span>` : ''}</li>`).join('\n        ')}
      </ul>
    </li>`).join('\n    ')}
  </ul>
  <p class="app-close">Privacy questions: <a href="mailto:privacy@wilmoth.engineering">privacy@wilmoth.engineering</a></p>
</main>`);
}

function notFound() {
  return page(head({ title: 'Page not found | Wilmoth Engineering', noindex: true }), '', `<main id="main" class="lost wrap">
  <h1>There&rsquo;s no page at this address</h1>
  <p class="lede">It may have moved, or the link may have a typo.</p>
  <p class="btn-row"><a class="btn btn-primary" href="/apps/">Apps</a><a class="btn" href="/#support">Support</a><a class="btn" href="/legal/">Privacy and terms</a></p>
</main>`);
}

function sitemap() {
  const urls = ['/', '/apps/', '/legal/'];
  for (const app of published) {
    urls.push(appUrl(app));
    for (const d of docsOf(app)) urls.push(docUrl(app, d));
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url><loc>${ORIGIN}${u}</loc></url>`).join('\n')}
</urlset>
`;
}

// ---------------------------------------------------------------- run

for (const app of published) {
  const missing = ['privacy', 'support'].filter(d => !app.docs[d])
    .concat(['icon', 'lead', 'shots', 'appStore'].filter(k => !app[k]));
  if (missing.length) { console.error(`${app.name} is released but has no ${missing.join(', ')}.`); process.exit(1); }
  if (!app.docs.terms) console.warn(`Note: ${app.name} has no terms page.`);
  out(`apps/${app.slug}/index.html`, landingPage(app));
  for (const d of docsOf(app)) {
    const page = docPage(app, d);
    out(`apps/${app.slug}/${d}/index.html`, page);
    for (const legacy of app.docs[d].legacy || []) out(legacy.slice(1), page);
  }
}

// Drafts: unlisted legacy URLs only, plus a local preview under drafts/.
const toPreview = (app, html) => html.replaceAll(`"/apps/${app.slug}/`, `"/drafts/apps/${app.slug}/`)
  .replace('<main id="main" class="', '<p class="draft-flag wrap">Draft, not published. Local preview only.</p>\n<main id="main" class="');
for (const app of drafts) {
  const docs = docsOf(app);
  if (!docs.length) continue;
  out(`drafts/apps/${app.slug}/index.html`, toPreview(app, landingPage(app)));
  for (const d of docs) {
    out(`drafts/apps/${app.slug}/${d}/index.html`, toPreview(app, docPage(app, d, 'preview')));
    const page = docPage(app, d, 'unlisted');
    for (const legacy of app.docs[d].legacy || []) out(legacy.slice(1), page);
  }
}

out('apps/index.html', appsIndex());
out('sitemap.xml', sitemap());

out('index.html', homePage());
out('legal/index.html', legalIndex());
out('404.html', notFound());

// A draft must never ship /apps/<slug>/ (the Dockerfile copies all of apps/).
// .dockerignore excludes each draft's folder from the image even if old
// generated files are still in the tree, and drafts/ is never shipped.
const ignorePath = join(ROOT, '.dockerignore');
const ignoreBlock = `# build:drafts (generated by tools/build.mjs: draft apps never ship)\ndrafts\n${drafts.map(a => `apps/${a.slug}`).join('\n')}\n# /build:drafts`;
let ignore = readFileSync(ignorePath, 'utf8');
const ignoreRe = /# build:drafts[\s\S]*?# \/build:drafts/;
ignore = ignoreRe.test(ignore) ? ignore.replace(ignoreRe, ignoreBlock) : ignore.replace(/\n*$/, '\n') + ignoreBlock + '\n';
out('.dockerignore', ignore);
const leftover = drafts.filter(a => existsSync(join(ROOT, 'apps', a.slug))).map(a => `apps/${a.slug}`);
if (leftover.length) {
  console.warn(`Note: old public pages for draft apps are still in the tree (excluded from the image by .dockerignore):\n  git rm -r ${leftover.join(' ')}`);
}

if (CHECK) {
  if (stale.length) { console.error('Out of date:\n  ' + stale.join('\n  ')); process.exit(1); }
  console.log('All generated files are up to date.');
} else {
  console.log(`Built ${published.length} public apps; ${drafts.length} drafts kept off the public site.`);
}
