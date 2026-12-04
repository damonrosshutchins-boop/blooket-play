// Loads https://clients-blooket.x-network.lol/play through Scramjet.
// The Scramjet bundles are pulled in by bootstrap-init.js; this file only
// wires the controller to the frame and reports loading state.
(function () {
  'use strict';

  var TARGET = 'https://clients-blooket.x-network.lol/play';
  var frameEl = document.getElementById('game');
  var loading = document.getElementById('loading');
  var statusEl = document.getElementById('status');
  var hintEl = document.getElementById('hint');
  var retryEl = document.getElementById('retry');
  // idle -> connecting -> loading -> ready | failed
  var phase = 'idle';
  var watchTimer = null;
  // Surface Retry well before the browser gives up on a frame that never paints.
  var FRAME_DEADLINE_MS = 60000;

  var RELAY_INDEX_KEY = 'blooket-relay-index';
  var RELAY_TRIES_KEY = 'blooket-relay-tries';
  var RELAY_TIMEOUT_MS = 6000;
  var chosenRelay = null;

  function markReady() {
    if (phase === 'ready' || phase === 'failed') return;
    phase = 'ready';
    if (statusEl) statusEl.textContent = 'Blooket Play loaded.';
    try {
      sessionStorage.removeItem(RELAY_TRIES_KEY);
      sessionStorage.removeItem(RELAY_INDEX_KEY);
    } catch (e) {
      /* private mode */
    }
    loading.classList.add('done');
    loading.setAttribute('aria-hidden', 'true');
    setTimeout(function () {
      if (phase === 'ready') loading.hidden = true;
    }, 400);
  }

  function isProxyError(text) {
    return /Internal Service Worker Error|Service Worker error|SSL connect error|Request failed|Could not connect|Failed to fetch|net::ERR|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|ERR_SSL|ERR_CONNECTION|ERR_TIMED_OUT/i.test(text || '');
  }

  function fail(err) {
    if (phase === 'failed') return;
    phase = 'failed';
    if (watchTimer) clearInterval(watchTimer);
    console.error('Scramjet failed to load:', err);
    loading.hidden = false;
    loading.classList.remove('done');
    loading.setAttribute('aria-hidden', 'false');
    if (statusEl) statusEl.textContent = 'Scramjet could not load Blooket Play.';
    if (retryWithNextRelay()) {
      if (hintEl) {
        hintEl.textContent =
          'The relay ' + relayHost(chosenRelay) + ' did not answer. Retrying with another relay\u2026';
        hintEl.hidden = false;
      }
      setTimeout(function () {
        location.reload();
      }, 900);
      return;
    }
    if (hintEl) {
      var host = chosenRelay ? relayHost(chosenRelay) : 'relay';
      hintEl.innerHTML =
        'The public relay ' + host +
        ' may be busy. Try again, or use <strong>Open direct&nbsp;&#8599;</strong> above.';
      hintEl.hidden = false;
    }
    if (retryEl) retryEl.hidden = false;
  }

  function relayHost(url) {
    if (!url) return 'relay';
    return url.replace(/^wss?:\/\//, '').replace(/\/.*$/, '');
  }

  // Walk the relay list one reload at a time. A single boolean would strand
  // the page on the second bad relay even when a later one works.
  function retryWithNextRelay() {
    var list = Array.isArray(window.WISP_URLS) ? window.WISP_URLS : [];
    if (list.length < 2) return false;
    var tries = 0;
    try {
      tries = parseInt(sessionStorage.getItem(RELAY_TRIES_KEY) || '0', 10) || 0;
    } catch (e) {
      tries = 0;
    }
    if (tries >= list.length - 1) return false;
    try {
      sessionStorage.setItem(RELAY_TRIES_KEY, String(tries + 1));
      var index = list.indexOf(chosenRelay);
      sessionStorage.setItem(RELAY_INDEX_KEY, String((index + 1) % list.length));
      return true;
    } catch (e) {
      return false;
    }
  }

  // One read of the proxied document, shared by the watcher and frame load.
  function readFrame() {
    var doc;
    try {
      doc = frameEl.contentDocument;
    } catch (e) {
      return 'unknown';
    }
    if (!doc || !doc.body) return 'blank';
    var text = (doc.body.innerText || '').replace(/\s+/g, ' ').trim();
    if (isProxyError(text)) return 'error';
    if (!text || text.length < 12) return 'blank';
    // Do not uncover the splash on Scramjet's own "starting" shell.
    if (/^(starting|loading)\b/i.test(text) && text.length < 80) return 'blank';
    return 'content';
  }

  function checkFrame() {
    if (phase !== 'loading') return;
    var state = readFrame();
    if (state === 'content') {
      markReady();
    } else if (state === 'error') {
      fail(new Error('The proxy returned an error page.'));
    }
  }

  function watchFrame() {
    var startedAt = Date.now();
    if (watchTimer) clearInterval(watchTimer);
    watchTimer = setInterval(function () {
      if (phase !== 'loading') {
        clearInterval(watchTimer);
        watchTimer = null;
        return;
      }
      checkFrame();
      if (phase !== 'loading') return;
      if (Date.now() - startedAt > FRAME_DEADLINE_MS) {
        fail(new Error('The proxied page did not finish loading.'));
      }
    }, 750);
  }

  if (!frameEl || !loading || !statusEl) {
    console.error('Blooket Play shell is missing its frame or status elements.');
    return;
  }

  retryEl.addEventListener('click', function () {
    // A manual retry gets a fresh walk: clear the attempt count and start
    // probing after the relay that just failed, so pressing Retry can move
    // past a relay that stays down instead of reloading onto it forever.
    try {
      sessionStorage.removeItem(RELAY_TRIES_KEY);
      var list = Array.isArray(window.WISP_URLS) ? window.WISP_URLS : [];
      if (list.length > 1 && chosenRelay) {
        var index = list.indexOf(chosenRelay);
        sessionStorage.setItem(RELAY_INDEX_KEY, String((index + 1) % list.length));
      }
    } catch (e) {
      /* private mode */
    }
    location.reload();
  });

  frameEl.addEventListener('load', function () {
    if (phase !== 'loading') return;
    // Give the proxied app a moment to render before deciding whether it is blank.
    setTimeout(checkFrame, 300);
  });

  // Pick a working relay before Scramjet builds its transport. The old build
  // used one hard-coded public relay, so a single busy or blocked host left the
  // page stuck on "the public relay may be busy". Now every relay in config.js
  // is probed with a real WebSocket connect and the first one that answers is
  // used; the choice is remembered for the tab and for the next visit. A
  // refusal does not abort the load: the transport may still connect and the
  // frame watcher reports a relay that is really down.
  function probeRelay(url) {
    return new Promise(function (resolve) {
      var settled = false;
      var ws;
      var timer = setTimeout(function () { finish(false); }, RELAY_TIMEOUT_MS);
      function finish(ok) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try { ws.close(); } catch (e) { /* ignore */ }
        resolve(!!ok);
      }
      try {
        ws = new WebSocket(url);
      } catch (e) {
        finish(false);
        return;
      }
      ws.addEventListener('open', function () { finish(true); }, { once: true });
      ws.addEventListener('error', function () { finish(false); }, { once: true });
      ws.addEventListener('close', function () { finish(false); }, { once: true });
    });
  }

  async function chooseRelay() {
    var list = Array.isArray(window.WISP_URLS) && window.WISP_URLS.length
      ? window.WISP_URLS.slice()
      : (window.WISP_URL ? [window.WISP_URL] : []);
    if (!list.length) return null;
    var start = 0;
    try {
      start = parseInt(sessionStorage.getItem(RELAY_INDEX_KEY) || '0', 10) || 0;
    } catch (e) {
      start = 0;
    }
    // Probe the whole list at once, then take the first answer in preference
    // order. Sequential probes would add the timeout of every dead relay to a
    // cold load, which is exactly the slow path this is meant to avoid.
    var ordered = list.map(function (_, i) { return list[(start + i) % list.length]; });
    var results = await Promise.all(ordered.map(probeRelay));
    for (var i = 0; i < ordered.length; i++) {
      if (results[i]) return ordered[i];
    }
    return null;
  }

  // initBootstrap() registers sw.js again and waits for it to activate, but it
  // can return the active worker before this page is controlled by it. A frame
  // inherits control at navigation, so creating it early leaves an empty route
  // table and the request falls through to the static host as a 404. Wait for
  // control (and for the controller ack below) before any frame request.
  async function primeWorker() {
    if (!('serviceWorker' in navigator)) {
      throw new Error('This browser does not support service workers.');
    }
    var registration = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
    try {
      await registration.update();
    } catch (e) {
      // Offline or already current: keep the active worker.
    }
    var worker = registration.installing || registration.waiting;
    if (worker) {
      await new Promise(function (resolve) {
        function check() {
          if (worker.state === 'activated' || worker.state === 'redundant') {
            worker.removeEventListener('statechange', check);
            resolve();
          }
        }
        worker.addEventListener('statechange', check);
        check();
      });
    }
    await navigator.serviceWorker.ready;
    if (navigator.serviceWorker.controller !== registration.active) {
      await new Promise(function (resolve, reject) {
        var settled = false;
        var timer = setTimeout(function () {
          if (settled) return;
          settled = true;
          navigator.serviceWorker.removeEventListener('controllerchange', onChange);
          reject(new Error('The service worker did not take control of the page.'));
        }, 15000);
        function onChange() {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          navigator.serviceWorker.removeEventListener('controllerchange', onChange);
          resolve();
        }
        navigator.serviceWorker.addEventListener('controllerchange', onChange);
        if (navigator.serviceWorker.controller === registration.active) onChange();
      });
    }
    await new Promise(function (resolve) { setTimeout(resolve, 100); });
  }

  // Re-announce the project-scoped prefix and wait for the worker to confirm it
  // before any frame request can race ahead of the registration.
  function announceController(controller, prefix) {
    return new Promise(function (resolve, reject) {
      var timer = setTimeout(function () {
        navigator.serviceWorker.removeEventListener('message', onMessage);
        reject(new Error('The proxy worker did not acknowledge the controller.'));
      }, 5000);
      function onMessage(event) {
        var ack = event.data && event.data.$controller$initAck;
        if (!ack || ack.id !== controller.id) return;
        clearTimeout(timer);
        navigator.serviceWorker.removeEventListener('message', onMessage);
        resolve();
      }
      navigator.serviceWorker.addEventListener('message', onMessage);
      controller.config.prefix = prefix;
      controller.prefix = prefix + controller.id + '/';
      controller.setupMessagePort();
    });
  }

  (async function start() {
    try {
      statusEl.textContent = 'Connecting to the proxy relay\u2026';
      chosenRelay = await chooseRelay();
      if (chosenRelay) {
        window.WISP_URL = chosenRelay;
        console.info('Using Wisp relay ' + chosenRelay);
      } else {
        // A throttle or slow resolver must not abort a load the transport can
        // still complete; the frame watcher reports a relay that is really down.
        chosenRelay = window.WISP_URL;
        console.warn('No relay answered the preflight; trying ' + chosenRelay + ' anyway.');
      }
      await primeWorker();
      var controller = await initBootstrap();
      var base = new URL('.', location.href).pathname;
      var prefix = base + '~/sj/';
      await announceController(controller, prefix);

      var frame = controller.createFrame(frameEl, {
        plugins: [new $scramjetUtils.HttpCachePlugin()]
      });
      phase = 'loading';
      watchFrame();
      statusEl.textContent = 'Loading Blooket Play\u2026';
      await frame.go(TARGET);
    } catch (err) {
      fail(err);
    }
  })();
})();
