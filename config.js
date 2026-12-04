// Scramjet needs a Wisp WebSocket relay; GitHub Pages can only serve the static
// client. These public relays are probed in order at startup and the first one
// that answers is used, so a busy or blocked relay no longer stops the page.
// Replace them with your own Wisp server if you run one (for example wisp-js).
window.WISP_URLS = [
  'wss://wisp.mercurywork.shop/',
  'wss://admin.proxy.hydrovolter.com/scramjet/wisp/'
];

// The Scramjet bootstrap bundle reads window.WISP_URL. app.js points it at the
// relay it actually selected before Scramjet starts.
window.WISP_URL = window.WISP_URLS[0];
