#!/usr/bin/env node
// Generates every page of the site from content/apps.mjs and
// content/apps/<slug>/*.html: home, projects, apps index, app pages, legal and support
// documents, /legal/, 404 and the legacy URLs. Output is committed; the deployed site is still plain static files.
//
//   node tools/build.mjs          # write files
//   node tools/build.mjs --check  # exit 1 if anything is out of date
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APPS, DOC_TITLES } from '../content/apps.mjs';
import { STEPS, diagram } from '../content/rosie.mjs';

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

// image: a 1200x630 picture in assets/og/.
function head({ title, description, canonical, noindex, image, scripts = '' }) {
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
${scripts}</head>`;
}

// The WE mark: one PCB trace (the W's right leg is the E's spine) starting at
// a via.
const MARK = `<svg viewBox="8 15 48 34" width="34" height="24" aria-hidden="true"><path d="M14 25V45L25 34L36 45H52M36 45V21H52M36 33H48" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"/><path class="mark-dot" fill-rule="evenodd" d="M9 21a5 5 0 1 0 10 0a5 5 0 1 0-10 0ZM11.7 21a2.3 2.3 0 1 0 4.6 0a2.3 2.3 0 1 0-4.6 0Z"/></svg>`;

function header(current) {
  const item = (href, label, key) =>
    `<li><a href="${href}"${current === key ? ' aria-current="page"' : ''}>${label}</a></li>`;
  return `<a class="skip-link" href="#main">Skip to content</a>
<header class="bar">
  <div class="wrap bar-in">
    <a class="brand" href="/">${MARK}<span>Wilmoth Engineering</span></a>
    <nav class="site-nav" aria-label="Primary">
      <ul>
        ${item('/apps/', 'Apps', 'apps')}
        ${item('/projects/', 'Projects', 'projects')}
        ${item('/#consulting', 'Consulting', 'consulting')}
        ${item('/#contact', 'Contact', 'contact')}
      </ul>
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
      <p class="foot-firm">${MARK}<span>Wilmoth Engineering, LLC<br>Made by Jacob Wilmoth</span></p>
      <div>
        <h2>Apps</h2>
        <ul>
          ${published.map(app => `<li><a href="${appUrl(app)}">${esc(app.name)}</a></li>`).join('\n          ')}
        </ul>
      </div>
      <div>
        <h2>Projects</h2>
        <ul>
          <li><a href="/projects/#rosie">Rosie</a></li>
          <li><a href="/projects/#wall-e">Wall-E</a></li>
          <li><a href="/projects/#j1772">J1772 controller</a></li>
        </ul>
      </div>
      <div>
        <h2>Help</h2>
        <ul>
          <li><a href="/#support">Support</a></li>
          <li><a href="/legal/">Privacy and terms</a></li>
          <li><a href="mailto:hello@wilmoth.engineering">hello@wilmoth.engineering</a></li>
        </ul>
      </div>
    </div>
    <p class="foot-legal"><span>&copy; 2026 Wilmoth Engineering, LLC. All rights reserved.</span><a href="${JW}/">Photography by Jacob Wilmoth at jacobwilmoth.com</a></p>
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

const ROSIE_ALT = 'Rosie, a red 1978 VW Beetle convertible, parked in the rain at dusk with one headlight glaring, a skull lit orange behind the windshield and fog on the hills';
// Rosie's photo is copied from jacobwilmoth.com. Sizes are named by long edge.
const rosiePhoto = (sizes, eager = false) => `<img src="/assets/projects/dsc06881-960.webp" srcset="${[960, 1600, 2400, 3200].map(e => `/assets/projects/dsc06881-${e}.webp ${Math.round(2133 * e / 3200)}w`).join(', ')}" sizes="${sizes}" width="2133" height="3200" alt="${ROSIE_ALT}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">`;

// The 3D bench on /projects/ (js/bench.js). The still image underneath is a
// render of the same scene, for browsers without WebGL or JavaScript.
const BENCH_STATES = [['off', 'Off'], ['pre', 'Precharge'], ['drive', 'Drive'], ['charge', 'Charge'], ['signals', 'Signals'], ['service', 'Service']];
const BENCH_ALT = 'A 3D drawing of a typical electric car drive system on a dark bench: battery pack, fuse and contactors on copper busbars, motor controller, motor, charger and J1772 inlet, joined by orange high-voltage cables';

const bench = () => `<section class="bench" id="bench" aria-labelledby="bench-h">
    <div class="wrap bench-head">
      <h2 id="bench-h">An electric drive system in 3D</h2>
      <p>This is a typical system, not Rosie or Wall-E. Change its state, open the cases, or pick a part.</p>
    </div>
    <div class="bench-stage">
      <div class="bench-view" id="bench-view">
        <img class="bench-still" src="/assets/bench/bench-1600.webp" width="1600" height="860" alt="${BENCH_ALT}" fetchpriority="high">
      </div>
      <aside class="bench-part" id="bench-part" aria-live="polite" hidden>
        <h3></h3>
        <p></p>
        <a href="/projects/" hidden></a>
        <button type="button" aria-label="Close and go back">Back</button>
      </aside>
    </div>
    <div class="bench-bar">
      <div class="wrap">
        <div class="bench-states" role="group" aria-label="System state">
          ${BENCH_STATES.map(([id, label]) => `<button type="button" data-state="${id}" aria-pressed="${id === 'drive'}">${label}</button>`).join('\n          ')}
        </div>
        <p class="bench-note" id="bench-note" aria-live="polite"></p>
        <div class="bench-tools">
          <button type="button" data-lids aria-pressed="false">Open the cases</button>
          <button type="button" data-reset>Reset view</button>
        </div>
      </div>
    </div>
  </section>`;

// The backdrop behind the hero and the apps (js/field.js) is decoration only.
// Without WebGL or JavaScript the plain dark page is the finished design.
function homePage() {
  const title = 'Wilmoth Engineering: apps, EVs and engineering projects';
  const description = 'A one-person studio by Jacob Wilmoth: native apps for Mac, iPad and iPhone, two electric cars, a J1772 charge controller, and electrical and embedded consulting.';
  return page(head({
    title, description, canonical: '/', image: { name: 'home', alt: 'Wilmoth Engineering: apps, EVs and engineering projects, over a dark circuit board' },
    scripts: '<link rel="modulepreload" href="/js/vendor/three.js">\n<script type="module" src="/js/field.js"></script>\n',
  }), '', `<main id="main">
  <div class="stage" id="stage">
    <div class="field" id="field" aria-hidden="true"></div>
    <section class="wrap hero" aria-labelledby="front-h">
      <h1 id="front-h">Apps, EVs and engineering projects</h1>
      <p class="lede">A one-person studio. Native apps for Mac, iPad and iPhone, two electric cars kept on the road, and hardware built from the ground up.</p>
      <p class="btn-row"><a class="btn btn-primary" href="/apps/">Apps</a><a class="btn" href="/projects/">Projects</a></p>
    </section>

    <section class="wrap home-apps" id="apps" aria-labelledby="apps-h">
      <h2 class="sr-only" id="apps-h">Apps</h2>
      <ul class="shelf">
        ${published.slice(0, 3).map(app => `<li><a href="${appUrl(app)}">
          <span class="shelf-head">${appIcon(app, 60)}<span><strong>${esc(app.name)}</strong><span>${esc(app.kind)}</span><span>${esc(app.platforms)}</span></span></span>
          <img class="shelf-shot" src="/assets/screens/${app.lead.file}-${app.lead.widths[0]}.webp" width="${app.lead.w}" height="${app.lead.h}" alt="${esc(app.lead.alt)}" loading="lazy" decoding="async">
        </a></li>`).join('\n        ')}
      </ul>
      <p class="more"><a href="/apps/">What each app does, with App Store links</a></p>
    </section>
  </div>

  <section class="wrap home-evs" id="evs" aria-labelledby="evs-h">
    <header>
      <h2 id="evs-h">Projects</h2>
      <p class="lede">Two electric cars I own, maintain and drive daily, and the hardware I&rsquo;m building around them.</p>
    </header>
    <a class="ev-photo" href="/projects/#rosie">
      ${rosiePhoto('(max-width: 860px) 92vw, 800px')}
      <span><strong>Rosie</strong>1978 VW Beetle, electric</span>
    </a>
    <ul class="ev-list">
      <li><a href="/projects/#wall-e"><strong>Wall-E</strong><span>1996 Subaru Outback, electric. The test bed for a custom dashboard and telematics.</span></a></li>
      <li><a href="/projects/#j1772"><strong>J1772 controller</strong><span>A charge controller of my own design, prototype proven, tested on Rosie.</span></a></li>
      <li><a href="/projects/#power-up"><strong>How Rosie powers up</strong><span>A step-by-step drawing, from key off to plugged in.</span></a></li>
      <li><a href="/projects/#bench"><strong>A drive system in 3D</strong><span>Precharge it, drive it, charge it, and open the cases.</span></a></li>
      <li><a href="/projects/#lab"><strong>EV Engineering Lab</strong><span>EV engineering, on its own site.</span></a></li>
    </ul>
  </section>

  <div class="wrap">
    <section class="plain-section" id="consulting" aria-labelledby="consulting-h">
      <h2 id="consulting-h">Consulting</h2>
      <div>
        <p class="lede">EV conversion planning, off-grid and solar electrical systems, circuit design, and iOS or embedded development, as a specialist or a full build partner.</p>
        <p>Wilmoth Engineering, LLC works remotely, by project or on retainer.</p>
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

// Jacob owns and maintains Rosie and Wall-E. He did not do the original
// electric conversions, so no copy here may say or imply that he did.
function projectsPage() {
  return page(head({
    title: 'Projects | Wilmoth Engineering', canonical: '/projects/', image: { name: 'rosie', alt: ROSIE_ALT },
    description: 'Rosie, an electric 1978 VW Beetle, Wall-E, an electric 1996 Subaru Outback, and a J1772 charge controller built from the ground up.',
    scripts: '<link rel="modulepreload" href="/js/vendor/three.js">\n<script type="module" src="/js/bench.js"></script>\n<script src="/js/diagram.js" defer></script>\n',
  }), 'projects', `<main id="main">
  <header class="wrap page-head page-head--split">
    <h1>Projects</h1>
    <p class="lede">Two electric cars I own, maintain and drive daily, and a charge controller I&rsquo;m building from the ground up. I didn&rsquo;t do the original conversions. Keeping the cars on the road and improving them is my part.</p>
    <nav aria-label="On this page"><ul class="on-page"><li><a href="#bench">3D bench</a></li><li><a href="#rosie">Rosie</a></li><li><a href="#wall-e">Wall-E</a></li><li><a href="#j1772">J1772 controller</a></li><li><a href="#lab">EV Engineering Lab</a></li></ul></nav>
  </header>

  ${bench()}

  <article class="wrap project" id="rosie" aria-labelledby="rosie-h">
    <div class="project-top">
      <div class="project-copy">
        <h2 id="rosie-h">Rosie</h2>
        <dl class="spec">
          <div><dt>Car</dt><dd>1978 VW Beetle</dd></div>
          <div><dt>Drive</dt><dd>Electric</dd></div>
          <div><dt>Use</dt><dd>Daily driver</dd></div>
        </dl>
        <p>Rosie is my red Beetle and one of my two daily drivers. Someone else did the electric conversion. I own and maintain the car.</p>
        <p>Rosie is also the test bed for my <a href="#j1772">J1772 charge controller</a>.</p>
      </div>
      <figure class="project-photo">${rosiePhoto('(max-width: 860px) 92vw, 760px', false)}</figure>
    </div>

    <section class="system" id="power-up" aria-labelledby="sys-h">
      <h3 id="sys-h">How Rosie powers up</h3>
      <p class="lede">Pick a step to see which parts are live.</p>
      <div class="system-grid" id="system" data-step="off">
        <div class="system-draw">
        ${diagram()}
        <ul class="key">
          <li><i class="k-hv"></i>High voltage</li>
          <li><i class="k-lv"></i>12 V and station power</li>
          <li><i class="k-off"></i>Not live</li>
        </ul>
        </div>
        <ol class="steps">
          ${STEPS.map(([id, name, body]) => `<li><h4><button type="button" data-step="${id}" aria-controls="step-${id}">${name}</button></h4><p id="step-${id}">${body}</p></li>`).join('\n          ')}
        </ol>
      </div>
      <p class="muted small">This is simplified. It shows what connects to what, not where parts sit in the car, and it leaves out control wiring, ratings and part numbers. The <a href="#bench">3D bench</a> above shows the same parts in a typical system.</p>
    </section>
  </article>

  <article class="wrap project project--text" id="wall-e" aria-labelledby="walle-h">
    <h2 id="walle-h">Wall-E</h2>
    <div class="project-copy">
      <dl class="spec">
        <div><dt>Car</dt><dd>1996 Subaru Outback</dd></div>
        <div><dt>Drive</dt><dd>Electric</dd></div>
        <div><dt>Use</dt><dd>Daily driver</dd></div>
      </dl>
      <p>Wall-E is my other daily driver, and the test bed for a new custom dashboard and telematics. As with Rosie, someone else did the conversion, and I own and maintain the car.</p>
    </div>
  </article>

  <article class="wrap project project--text" id="j1772" aria-labelledby="j-h">
    <h2 id="j-h">J1772 controller</h2>
    <div class="project-copy">
      <dl class="spec">
        <div><dt>What</dt><dd>EV charge controller</dd></div>
        <div><dt>Status</dt><dd>Prototype proven</dd></div>
        <div><dt>Tested on</dt><dd>Rosie</dd></div>
      </dl>
      <p>An EV charging controller built to the J1772 standard: pilot signaling, relay control and safety interlocks on custom hardware. It takes embedded C, power electronics and CAD.</p>
    </div>
  </article>

  <article class="wrap project project--text" id="lab" aria-labelledby="lab-h">
    <h2 id="lab-h">EV Engineering Lab</h2>
    <div class="project-copy">
      <p>EV engineering, on its own site: <a href="https://evengineeringlab.com" rel="noopener">evengineeringlab.com</a>.</p>
      <p>For help with a project of your own, see <a href="/#consulting">consulting</a>.</p>
    </div>
  </article>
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
  <p class="btn-row"><a class="btn btn-primary" href="/apps/">Apps</a><a class="btn" href="/projects/">Projects</a><a class="btn" href="/#support">Support</a><a class="btn" href="/legal/">Privacy and terms</a></p>
</main>`);
}

function sitemap() {
  const urls = ['/', '/apps/', '/projects/', '/legal/'];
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
out('projects/index.html', projectsPage());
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
