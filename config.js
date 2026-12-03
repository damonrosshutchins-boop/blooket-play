// Scramjet needs a Wisp WebSocket relay; GitHub Pages can only serve the
// static client. This public relay accepts the site's origin. Replace it with
// your own Wisp server if you run one (for example wisp-js), then update this
// value and redeploy.
window.WISP_URL = 'wss://admin.proxy.hydrovolter.com/scramjet/wisp/';
