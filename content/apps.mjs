// Per-app data. tools/build.mjs turns this into:
//   /                            home: the first three released apps
//   /apps/                       apps index, one compact row per app
//   /apps/<slug>/                app page with real screenshots
//   /apps/<slug>/<doc>/          privacy / terms / support (one shared legal layout)
//   /legal/                      index of every released app's documents
//   every URL in `legacy`        same page, kept alive for App Store links
// plus sitemap.xml. A released app must have a privacy and support page, an
// icon, screenshots and an App Store link, or the build stops.
//
// Legal and support copy lives in content/apps/<slug>/<doc>.html and is
// reproduced verbatim. Do not reword it here or there.
//
// TO ADD AN APP: add an entry below, drop its doc fragments in
// content/apps/<slug>/, run `node tools/build.mjs`, commit the output.
// The doc's canonical URL is /apps/<slug>/<doc>; point App Store Connect there.
//
// lead, shots: real captures of the app, never mock-ups. Each is
// /assets/screens/<file>-<width>.webp in the two widths listed, w and h being
// the size of the larger one. Leave prices out of captures.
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
    summary: 'A native CAN bus analyzer for Mac and iPad. Import ASC, BLF or CSV logs, load DBC files, and read every decoded signal as a chart or a raw trace.',
    // Lines sourced from the CANnery privacy and support pages.
    facts: [
      'Opens logs and traces, loads a DBC, decodes and charts signals.',
      'Demo Bus runs locally so you can learn the layout on the device.',
      'Plus adds live adapters, transmit, J1939, UDS, and export.',
      'No account. Logs, DBC files and bus traffic stay on your device.',
    ],
    appStore: 'https://apps.apple.com/us/app/cannery/id6807928738',
    lead: { file: 'cannery/live', widths: [1000, 2000], w: 2000, h: 1250,
      alt: 'The CANnery window on a Mac: a signal list on the left, a line chart of engine speed, vehicle speed and coolant temperature in the middle, and a trace of CAN frames with their hex data below it.',
      caption: 'CANnery on a Mac, running its built-in Demo Bus.' },
    layout: 'wide',
    shots: [
      { file: 'cannery/ipad-signals', widths: [800, 1600], w: 1600, h: 1200,
        alt: 'CANnery on iPad with every signal in a DBC file listed beside its current value and unit.',
        caption: 'On iPad, with each signal in the DBC listed beside its value.' },
      { file: 'cannery/ipad-trace', widths: [800, 1600], w: 1600, h: 1200,
        alt: 'The CANnery trace on iPad: a table of CAN IDs, names, data bytes, cycle times and counts.',
        caption: 'The trace, grouped by ID, with raw bytes next to decoded names.' },
      { file: 'cannery/j1939', widths: [800, 1600], w: 1600, h: 1000,
        alt: 'The J1939 page in CANnery on a Mac, with a trace, two fault lanes, a node map and diagnostics.',
        caption: 'J1939 faults, node map and diagnostics, part of Plus.' },
      { file: 'cannery/transmit', widths: [800, 1600], w: 1600, h: 1000,
        alt: 'The CANnery transmit panel on a Mac, listing four messages with signal values, hex bytes and cycle times.',
        caption: 'Building messages to transmit, also part of Plus.' },
    ],
    docs: {
      privacy: { legacy: ['/cannery/privacy.html', '/cannery/privacy/index.html'] },
      support: { legacy: ['/cannery/support.html', '/cannery/support/index.html'] },
    },
  },
  {
    slug: 'doodle-a-day',
    name: 'Doodle A Day',
    platforms: 'iPhone & iPad',
    kind: 'Daily doodle journal',
    icon: '/assets/doodle-a-day-icon-256.png', // 256px copy of DoodleADay-AppIcon-1024.png
    summary: 'One tiny drawing a day. A year later, a hand-drawn journal you\'ll love flipping back through.',
    // Not shown while overview.html exists; the app page uses content/apps/doodle-a-day/overview.html.
    facts: [
      'Pencil and pen are free. Watercolor and brush come with Artist.',
      'A daily mood, with a watercolor summary of the month. Artist adds a written mood reading.',
      'Private iCloud sync between iPhone and iPad, plus widgets and sharing.',
      'Artist is $2.99 once and removes ads.',
    ],
    appStore: 'https://apps.apple.com/us/app/doodle-a-day/id6757352682',
    lead: { file: 'doodle-a-day/ipad-month', widths: [800, 1600], w: 1600, h: 1200,
      alt: 'A month in Doodle A Day on iPad: a calendar where each day holds a small drawing on a colored square, among them a mushroom, a pumpkin, an umbrella and a cat.',
      caption: 'October on iPad. Each color is that day\'s mood.' },
    layout: 'phone',
    shots: [
      { file: 'doodle-a-day/today', widths: [420, 840], w: 840, h: 1825,
        alt: 'Today\'s page in Doodle A Day on iPhone, with a pencil and watercolor cat and the tool picker open.',
        caption: 'Today\'s page and the drawing tools.' },
      { file: 'doodle-a-day/month', widths: [420, 840], w: 840, h: 1825,
        alt: 'The month view on iPhone, with small drawings on the calendar and a plant whose leaves show recent moods.',
        caption: 'The month so far.' },
      { file: 'doodle-a-day/mood-reading', widths: [420, 840], w: 840, h: 1825,
        alt: 'A mood reading on iPhone: painted strokes for each mood in October above a short written reading.',
        caption: 'A mood reading for the month.' },
      { file: 'doodle-a-day/share', widths: [420, 840], w: 840, h: 1825,
        alt: 'The share sheet on iPhone, offering this page, a scrapbook or a flip-book.',
        caption: 'Share a page, a scrapbook or a flip-book.' },
    ],
    docs: {
      // The original App Store URLs for Doodle are at the site root.
      privacy: { legacy: ['/privacy.html'] },
      terms: { title: 'Terms of Service', legacy: ['/terms.html'] },
      support: {},
    },
  },
  {
    slug: 'snap-and-wind',
    name: 'Snap & Wind',
    platforms: 'iPhone',
    kind: 'Film-roll camera',
    icon: '/assets/snap-and-wind-icon-256.png', // 256px copy of the App Store artwork (artworkUrl512)
    summary: 'Shoot a roll, wait, then see. Snap & Wind turns an iPhone into a film camera. Load a roll, take the shots, and wait for them to develop.',
    facts: [
      'Load a roll, wind after every shot, and rewind at the end.',
      'Photos come back developed after a wait. No peeking, no retakes.',
      'A realistic camera body with tilt lighting, sounds and haptics.',
      'Five color themes for the camera body.',
    ],
    appStore: 'https://apps.apple.com/us/app/snap-wind/id6818291040',
    lead: { file: 'snap-and-wind/camera', widths: [800, 1600], w: 1600, h: 999,
      alt: 'The back of the Snap & Wind camera: a yellow body with a small viewfinder, exposure dial, frame counter at 12, wind wheel and red shutter button.',
      caption: 'A loaded camera with twelve frames to go.' },
    layout: 'landscape',
    shots: [
      { file: 'snap-and-wind/choose-roll', widths: [800, 1600], w: 1600, h: 999,
        alt: 'Choosing a roll of film in Snap & Wind. The strip reads Warm 200, daylight color with a warm cast.',
        caption: 'Pick a roll. Each one has its own look.' },
      { file: 'snap-and-wind/drop-off', widths: [800, 1600], w: 1600, h: 999,
        alt: 'The open camera back in Snap & Wind with a paper envelope to name the roll and a Drop off button.',
        caption: 'Name the finished roll and drop it off.' },
    ],
    docs: {
      privacy: { legacy: ['/snap-and-wind/privacy.html', '/snap-and-wind/privacy/index.html'] },
      terms: { title: 'Terms of Use', legacy: ['/snap-and-wind/terms.html', '/snap-and-wind/terms/index.html'] },
      support: { legacy: ['/snap-and-wind/support.html', '/snap-and-wind/support/index.html'] },
    },
  },
  {
    slug: 'lodebook',
    draft: true,
    name: 'Lodebook',
    platforms: 'iPhone, iPad & Mac',
    kind: 'Field notebook for mining claims',
    monogram: 'Lb',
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
    slug: 'keepsake',
    name: 'Keepsake',
    platforms: '',
    kind: '',
    monogram: 'K',
    // No copy yet: nothing is generated, not even a draft preview.
    draft: true,
    summary: '',
    facts: [],
    docs: {},
  },
];
