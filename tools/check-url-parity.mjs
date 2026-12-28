#!/usr/bin/env node
// App Store listings and shipped apps link to these pages, so every address
// that worked before the Night Bench redesign has to keep returning 200 at the
// same path, with no redirect.
//
//   node tools/serve.mjs 8789 &
//   node tools/check-url-parity.mjs http://127.0.0.1:8789 [list] [ref]
//
// list  files to check, one per line (default tools/baseline-urls.txt, the
//       public .html files at ref)
// ref   the commit to compare legal text with (default 27ee985)
//
// For each file it requests the file, directory and extensionless forms, plus
// every address in sitemap.xml. It then compares the legal and support text
// with ref: the only allowed difference is the closing "Doodle privacy" link,
// which now names the page's own app.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const base = process.argv[2]?.replace(/\/$/, '');
if (!base) { console.error('usage: node tools/check-url-parity.mjs <base URL> [list] [ref]'); process.exit(2); }
const list = readFileSync(process.argv[3] || join(ROOT, 'tools/baseline-urls.txt'), 'utf8').split('\n').map(l => l.trim()).filter(Boolean);
const REF = process.argv[4] || '27ee985';

const forms = file => {
  if (file === 'index.html') return ['/', '/index.html'];
  if (file.endsWith('/index.html')) {
    const dir = '/' + file.slice(0, -'/index.html'.length);
    return [`/${file}`, `${dir}/`, dir];
  }
  return [`/${file}`, `/${file.slice(0, -'.html'.length)}`];
};

let failures = 0;
const titleOf = html => html.match(/<title>([^<]*)<\/title>/)?.[1];
const check = async (path, wantTitle) => {
  const res = await fetch(base + path, { redirect: 'manual' });
  const body = await res.text();
  const ok = res.status === 200 && (!wantTitle || titleOf(body) === wantTitle);
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${res.status} ${path}${ok ? '' : `  (title: ${titleOf(body)})`}`);
};

console.log(`# Baseline addresses (${list.length} files)`);
const seen = new Set();
for (const file of list) {
  const want = titleOf(readFileSync(join(ROOT, file), 'utf8'));
  for (const path of forms(file)) {
    if (seen.has(path)) continue;
    seen.add(path);
    await check(path, want);
  }
}

console.log('\n# Other addresses');
const sitemap = [...readFileSync(join(ROOT, 'sitemap.xml'), 'utf8').matchAll(/<loc>https:\/\/[^/]+([^<]*)<\/loc>/g)].map(m => m[1]);
for (const path of [...sitemap, '/legal', '/favicon.ico', '/favicon.svg', '/apple-touch-icon.png', '/icon-192.png', '/icon-512.png', '/icon-maskable-512.png', '/site.webmanifest', '/app-ads.txt', '/snap-and-wind/review-demo.mp4', '/email/we-mark-96.png', '/email/we-mark-192.png']) {
  if (seen.has(path)) continue;
  seen.add(path);
  await check(path);
}
const missing = await fetch(`${base}/no-such-page`, { redirect: 'manual' });
const missingOk = missing.status === 404 && /no page at this address/.test(await missing.text());
if (!missingOk) failures++;
console.log(`${missingOk ? 'ok  ' : 'FAIL'} ${missing.status} /no-such-page (expects 404.html)`);

console.log(`\n# Legal and support text against ${REF}`);
const article = html => html.match(/<article class="legal">([\s\S]*?)<\/article>/)?.[1];
const OLD_LINK = '<a href="/privacy.html">Doodle privacy</a>';
const OWN = {
  cannery: '<a href="/apps/cannery/privacy">CANnery privacy</a>',
  'snap-and-wind': '<a href="/apps/snap-and-wind/privacy">Snap &amp; Wind privacy</a>',
  lodebook: '<a href="/lodebook/privacy">Lodebook privacy</a>',
};
let same = 0, linkOnly = 0;
for (const file of list) {
  const old = article(execFileSync('git', ['show', `${REF}:${file}`], { cwd: ROOT, encoding: 'utf8' }));
  if (old === undefined) continue;
  const now = article(readFileSync(join(ROOT, file), 'utf8'));
  const app = Object.keys(OWN).find(slug => file.includes(`${slug}/`));
  if (now === old) { same++; console.log(`same       ${file}`); }
  else if (app && old.split(OLD_LINK).length === 2 && now === old.replace(OLD_LINK, OWN[app])) { linkOnly++; console.log(`link only  ${file}`); }
  else { failures++; console.log(`CHANGED    ${file}`); }
}
console.log(`\n${seen.size + 1} addresses checked. Legal text: ${same} pages identical, ${linkOnly} differ only in the closing link. ${failures} failure(s).`);
process.exit(failures ? 1 : 0);
