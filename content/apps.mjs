// Per-app data. tools/build.mjs turns this into:
//   /apps/                       apps index
//   /apps/<slug>/                app landing page
//   /apps/<slug>/<doc>/          privacy / terms / support (one shared legal layout)
//   every URL in `legacy`        same page, kept alive for App Store links
// plus the apps shelf on the home page, the footer directory and sitemap.xml.
//
// Legal and support copy lives in content/apps/<slug>/<doc>.html and is
// reproduced verbatim. Do not reword it here or there.
//
// TO ADD AN APP: add an entry below, drop its doc fragments in
// content/apps/<slug>/, run `node tools/build.mjs`, commit the output.
// The doc's canonical URL is /apps/<slug>/<doc>; point App Store Connect there.
//
// draft: true keeps an app out of the public site entirely: no /apps/<slug>/
// pages, no listing on the home page or /apps/, no footer link, not in the
// sitemap. Its `legacy` URLs (already given to App Store Connect / App
// Review) keep serving the verbatim copy, unlisted and noindex, exactly as
// they did before the redesign. A local-only preview of the full app pages
// is written to drafts/apps/<slug>/ (never copied into the Docker image).
// To release an app, delete its `draft: true` and rebuild.

// Default document names; an app's doc can override with `title`.
export const DOC_TITLES = {
  privacy: 'Privacy Policy',
  terms: 'Terms',
  support: 'Support',
};

export const APPS = [
  {
    slug: 'cannery',
    name: 'CANnery',
    platforms: 'Mac & iPad',
    kind: 'CAN bus analyzer',
    icon: '/assets/cannery-icon-256.png', // 256px copy of CANnery_Icon_Dock_Light.png
    accent: 'hv',
    summary: 'A native CAN bus analyzer for Mac and iPad. Import ASC, BLF or CSV logs, load DBC files, and read every decoded signal as a chart or a raw trace.',
    // Lines sourced from the CANnery privacy and support pages.
    facts: [
      'Opens logs and traces, loads a DBC, decodes and charts signals.',
      'Demo Bus runs locally so you can learn the layout on the device.',
      'Plus adds live adapters, transmit, J1939, UDS, and export.',
      'No account. Logs, DBC files and bus traffic stay on your device.',
    ],
    appStore: 'https://apps.apple.com/us/app/cannery/id6807928738',
    // CANnery is U6 in the hero drawing.
    xref: { text: 'Drawn as U6 on the system drawing', href: '/#system' },
    docs: {
      privacy: { legacy: ['/cannery/privacy.html', '/cannery/privacy/index.html'] },
      support: { legacy: ['/cannery/support.html', '/cannery/support/index.html'] },
    },
  },
  {
    slug: 'lodebook',
    draft: true,
    name: 'Lodebook',
    platforms: 'iPhone, iPad & Mac',
    kind: 'Field notebook for mining claims',
    monogram: 'Lb',
    accent: 'ore',
    summary: 'A field notebook for spots, finds, notes, and mining claims on iPhone, iPad, and Mac.',
    // Lines sourced from the Lodebook privacy and support pages.
    facts: [
      'Spots, finds, field notes, and Lode, Placer, Mill site or Tunnel site claims.',
      'Satellite, USGS topographic, lidar relief and public-land layers.',
      'Offline field kits for a spot or a claim.',
      'Stake Day: a field aide for corners, monuments, and a GPS walk-in.',
    ],
    docs: {
      privacy: { legacy: ['/lodebook/privacy.html', '/lodebook/privacy/index.html'] },
      support: { legacy: ['/lodebook/support.html', '/lodebook/support/index.html'] },
    },
  },
  {
    slug: 'snap-and-wind',
    name: 'Snap & Wind',
    platforms: 'iPhone',
    kind: 'Film-roll camera',
    icon: '/assets/snap-and-wind-icon-256.png', // 256px copy of the App Store artwork (artworkUrl512)
    accent: 'film',
    summary: 'Shoot a roll, wait, then see. Snap & Wind turns an iPhone into a film camera. Load a roll, take the shots, and wait for them to develop.',
    facts: [
      'Load a roll, wind after every shot, and rewind at the end.',
      'Photos come back developed after a wait. No peeking, no retakes.',
      'A realistic camera body with tilt lighting, sounds and haptics.',
      'Five color themes for the camera body.',
    ],
    appStore: 'https://apps.apple.com/us/app/snap-wind/id6818291040',
    docs: {
      privacy: { legacy: ['/snap-and-wind/privacy.html', '/snap-and-wind/privacy/index.html'] },
      terms: { title: 'Terms of Use', legacy: ['/snap-and-wind/terms.html', '/snap-and-wind/terms/index.html'] },
      support: { legacy: ['/snap-and-wind/support.html', '/snap-and-wind/support/index.html'] },
    },
  },
  {
    slug: 'doodle-a-day',
    name: 'Doodle A Day',
    platforms: 'iPhone & iPad',
    kind: 'Daily doodle journal',
    icon: '/assets/doodle-a-day-icon-256.png', // 256px copy of DoodleADay-AppIcon-1024.png
    accent: 'pencil',
    summary: 'One tiny drawing a day. A year later, a hand-drawn journal you\'ll love flipping back through.',
    // Short notes for the home shelf. The app page uses content/apps/doodle-a-day/overview.html.
    facts: [
      'Pencil and pen are free. Watercolor and brush come with Artist.',
      'A daily mood, with a watercolor summary of the month. Artist adds a written mood reading.',
      'Private iCloud sync between iPhone and iPad, plus widgets and sharing.',
      'Artist is $2.99 once and removes ads.',
    ],
    appStore: 'https://apps.apple.com/us/app/doodle-a-day/id6757352682',
    docs: {
      // The original App Store URLs for Doodle are at the site root.
      privacy: { legacy: ['/privacy.html'] },
      terms: { title: 'Terms of Service', legacy: ['/terms.html'] },
      support: {},
    },
  },
  {
    slug: 'keepsake',
    name: 'Keepsake',
    platforms: '',
    kind: '',
    monogram: 'K',
    accent: 'ink',
    // No copy yet: nothing is generated, not even a draft preview.
    draft: true,
    summary: '',
    facts: [],
    docs: {},
  },
];
