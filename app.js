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

  function markReady() {
    if (phase === 'ready' || phase === 'failed') return;
    phase = 'ready';
    if (statusEl) statusEl.textContent = 'Blooket Play loaded.';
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
    if (hintEl) {
      hintEl.innerHTML = 'The public relay may be busy. Try again, or use <strong>Open direct&nbsp;&#8599;</strong> above.';
      hintEl.hidden = false;
    }
    if (retryEl) retryEl.hidden = false;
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
    location.reload();
  });

  frameEl.addEventListener('load', function () {
    if (phase !== 'loading') return;
    // Give the proxied app a moment to render before deciding whether it is blank.
    setTimeout(checkFrame, 300);
  });

  // Warm the relay connection before Scramjet opens its transport. On a cold
  // page load Chromium can otherwise race the first Wisp DNS lookup and report
  // ERR_NAME_NOT_RESOLVED before the resolver has an answer; the next attempt
  // succeeds. This is a best-effort handshake: it reports whether the relay
  // answered, and a refusal or slow resolver never blocks the load, because the
  // transport may still connect and the frame watcher reports real failures.
  function preflightRelay() {
    return new Promise(function (resolve) {
      var wisp = window.WISP_URL;
      if (!wisp) {
        resolve(false);
        return;
      }
      var settled = false;
      var ws;
      var timer = setTimeout(function () { finish(false); }, 10000);
      function finish(ok) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try { ws.close(); } catch (e) { /* ignore */ }
        resolve(!!ok);
      }
      try {
        ws = new WebSocket(wisp);
      } catch (e) {
        finish(false);
        return;
      }
      ws.addEventListener('open', function () { finish(true); }, { once: true });
      ws.addEventListener('error', function () { finish(false); }, { once: true });
    });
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
      if (!(await preflightRelay())) {
        // A throttle or slow resolver must not abort a load the transport can
        // still complete; the frame watcher reports a relay that is really down.
        console.warn('The relay preflight did not succeed; continuing anyway.');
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
