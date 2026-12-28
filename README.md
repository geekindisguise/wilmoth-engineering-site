# wilmoth.engineering

Static site for Wilmoth Engineering, LLC (Jacob Wilmoth). Plain HTML, CSS
and JavaScript modules. The deployed site has no build step; a small Node
script (no dependencies) generates the app pages, and its output is committed.

## Structure

```
css/tokens.css          Palette, type, spacing. Canonical copy, shared with jacobwilmoth.com
css/chrome.css          Base, header, footer, buttons
css/style.css           Page styles
js/field.js             The circuit board behind the home page hero and apps (three.js)
js/bench.js             The 3D bench on /projects/ (three.js)
js/bench-kit.js         Its parts bin: materials, fasteners, connectors, cables
js/diagram.js           Step buttons for Rosie's drawing on /projects/
js/vendor/three.js      Local three.js subset, built by tools/vendor-three.mjs
content/rosie.mjs       Rosie's drawing: step texts and SVG
assets/bench/           Still of the 3D bench on /projects/, shown without WebGL or JavaScript
assets/projects/        Rosie's photo, copied from jacobwilmoth.com
assets/screens/<app>/   Real app captures, two widths each
assets/og/              1200x630 pictures for link previews
content/apps.mjs        Per-app data: name, platforms, facts, screenshots, docs, legacy URLs
content/apps/<slug>/    Verbatim legal/support copy: privacy.html, terms.html, support.html
index.html, 404.html    GENERATED
apps/                   GENERATED: /apps/, /apps/<slug>/, /apps/<slug>/<doc>/ (released apps only)
projects/               GENERATED: /projects/, Rosie, Wall-E, the J1772 controller
legal/                  GENERATED: /legal/, every released app's documents
drafts/apps/<slug>/     GENERATED: local-only preview of draft apps. Never deployed.
privacy.html, terms.html, cannery/, lodebook/, snap-and-wind/
                        GENERATED legacy URLs (App Store links). Do not hand-edit.
favicon.ico, favicon.svg, apple-touch-icon.png, icon-*.png, site.webmanifest
                        WE mark icons, copied from the we-brand-claude repo
                        (final/; `python3 tools/final.py --site <this repo>`)
.dockerignore           Has a GENERATED block keeping drafts out of the image
tools/build.mjs         Generates every page. Home page copy is in here.
tools/check-legal.mjs   Compares legal text and links with the pre-overhaul pages
tools/check-url-parity.mjs  Every address in tools/baseline-urls.txt still returns 200
tools/sync-tokens.sh    Copies tokens.css to a jacobwilmoth.com checkout
tools/vendor-three.mjs  Rebuilds js/vendor/three.js when a scene needs another class
tools/serve.mjs         Local preview that resolves paths exactly like the Caddyfile
```

## Everyday commands

```sh
node tools/build.mjs          # regenerate pages after editing content/
node tools/build.mjs --check  # CI-style: exit 1 if generated files are stale
node tools/check-legal.mjs    # legal copy against the pre-overhaul pages
node tools/serve.mjs 8789     # preview on http://0.0.0.0:8789/
node tools/check-url-parity.mjs http://127.0.0.1:8789   # with the preview running
tools/sync-tokens.sh ../jacobwilmoth.com                # after editing tokens
```

## Adding an app

1. Add an entry to `APPS` in `content/apps.mjs` (slug, name, platforms, kind,
   icon, summary, facts, App Store link, lead and shots, docs). The build stops
   if a released app is missing one of these. Use real captures without prices.
2. Put its documents in `content/apps/<slug>/privacy.html` (and `terms.html`,
   `support.html` as needed). These are the `<main>` body only.
3. `node tools/build.mjs`, then commit the generated `apps/<slug>/` files.
4. In App Store Connect use `https://wilmoth.engineering/apps/<slug>/privacy`
   (and `/terms`, `/support`).

New apps need no legacy URLs and no Dockerfile change: everything lives under
`apps/`, which the Dockerfile already copies.

### Drafts (unreleased apps)

Only released apps appear on the public site. Today that's **CANnery**,
**Snap & Wind**, and **Doodle A Day**. An entry with `draft: true` (Lodebook,
Keepsake) gets no `/apps/<slug>/` pages, no listing on the home page or
`/apps/`, no footer link and no sitemap entry. If it already has `legacy`
URLs that App Store Connect or App Review uses, those keep serving the
verbatim copy, **unlisted** (nothing links to them) and `noindex`, as they did
before the redesign. A full preview of the draft's pages is written to
`drafts/apps/<slug>/` (open `http://localhost:8789/drafts/apps/<slug>/`).
`tools/build.mjs` keeps a generated block in `.dockerignore` so neither
`drafts/` nor any draft's `apps/<slug>/` can ship.

To release a draft: delete `draft: true`, run `node tools/build.mjs`, commit.

## Legal pages

Legal and support copy lives in `content/apps/<slug>/*.html`. The layout
around it (header, document rail, footer) is shared and can change freely.
In December 2026 the closing "Doodle privacy" link on the CANnery, Snap & Wind
and Lodebook pages was changed to each app's own privacy page. That is the only
change, but `tools/check-legal.mjs` compares with the older pages and reports it
as a text and link difference on each of them. `tools/check-url-parity.mjs`
checks that nothing else in those pages moved.

`tools/check-legal.mjs` still compares unchanged apps with the pre-overhaul
pages. Doodle A Day's privacy and terms were revised for version 1.1.1 on
October 20, 2026. For those two documents the check compares the public
pages with `content/apps/doodle-a-day/`.

Every URL that App Store listings or the apps already link to still returns
the page with a 200, with a `<link rel="canonical">` pointing at the new
`/apps/...` address:

| Old URL (still live) | Canonical |
|---|---|
| `/privacy.html` | `/apps/doodle-a-day/privacy` |
| `/terms.html` | `/apps/doodle-a-day/terms` |
| `/cannery/privacy`, `/cannery/privacy.html`, `/cannery/privacy/` | `/apps/cannery/privacy` |
| `/cannery/support` (+ `.html`, `/`) | `/apps/cannery/support` |
| `/lodebook/privacy`, `/lodebook/support` (+ `.html`, `/`) | none: draft, unlisted + `noindex` |
| `/snap-and-wind/privacy`, `/terms`, `/support` (+ `.html`, `/`) | `/apps/snap-and-wind/privacy`, `/terms`, `/support` |

`/snap-and-wind/review-demo.mp4` is unchanged and still served `noindex`.

## Design

Dark only and matte, with one orange accent (`#f2601d`) for primary actions and
high voltage. Blue is for CAN signals only. Type is Archivo, set wide, plus B612
Mono for real values and IDs only.

This site is the studio: apps, EVs and engineering projects. Photography and
anything personal belong on jacobwilmoth.com, which has its own look. Each site
links to the other once, in the footer. There is no shared header or switcher.

**The bench** (`js/bench.js`) is a typical EV drive system, not Rosie or Wall-E.
It is an illustration, so it must never show made-up values: no voltages, part
numbers, CAN IDs or traces. The laptop's screen is a real CANnery capture, and
it is the only app on the bench. Every cable ends in a connector, a gland or a
lug from `js/bench-kit.js`; never run a wire straight into a box. It must not
take over the wheel or a vertical swipe. Under `prefers-reduced-motion` it
stays still until someone uses it. After changing how it looks, redo
`assets/bench/bench-1600.webp` from a 1600x860 screenshot of the view, without
labels.

**The backdrop** (`js/field.js`) is decoration behind the home page hero and
apps. Keep it dark enough that the words always win. It never listens to the
wheel or blocks a touch, and it draws one still frame under `prefers-reduced-motion`. After
changing it, redo `assets/og/home.jpg`.

**Rosie and Wall-E:** Jacob owns and maintains both. He did not do the original
electric conversions, so no copy may say or imply that he did.

## Hosting

Live on Railway (`wilmoth-engineering`), served by Caddy (see `Caddyfile`,
`Dockerfile`). Apex is `wilmoth.engineering`. `content/`, `tools/`,
`design-pass/` and `drafts/` are not copied into the image. Do not serve `luke/` (local only).
