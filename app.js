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
  var started = false;
  var done = false;
  var failed = false;
  var frameTimer = null;
  var watchTimer = null;

  function hideLoading() {
    if (done || failed) return;
    done = true;
    loading.classList.add('done');
    loading.setAttribute('aria-hidden', 'true');
    setTimeout(function () {
      if (!failed) loading.hidden = true;
    }, 400);
  }

  function isProxyError(text) {
    return /Internal Service Worker Error|Service Worker error|SSL connect error|Request failed|Could not connect|Failed to fetch|net::ERR|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|ERR_SSL|ERR_CONNECTION|ERR_TIMED_OUT/i.test(text || '');
  }

  function fail(err) {
    if (failed) return;
    failed = true;
    done = false;
    if (frameTimer) clearTimeout(frameTimer);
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

  function frameHasContent() {
    var doc;
    try {
      doc = frameEl.contentDocument;
    } catch (e) {
      return false;
    }
    if (!doc || !doc.body) return false;
    var text = (doc.body.innerText || '').replace(/\s+/g, ' ').trim();
    if (!text || text.length < 12) return false;
    // Do not uncover the splash on Scramjet's own "starting" shell.
    if (/^(starting|loading)\b/i.test(text) && text.length < 80) return false;
    return true;
  }

  function checkFrame() {
    if (failed || done) return;
    var doc;
    try {
      doc = frameEl.contentDocument;
    } catch (e) {
      return;
    }
    if (!doc || !doc.body) return;
    var text = (doc.body.innerText || '').replace(/\s+/g, ' ').trim();
    if (isProxyError(text)) {
      fail(new Error('The proxy returned an error page.'));
      return;
    }
    if (frameHasContent()) hideLoading();
  }

  function watchFrame() {
    var startedAt = Date.now();
    if (watchTimer) clearInterval(watchTimer);
    watchTimer = setInterval(function () {
      if (failed || done) {
        clearInterval(watchTimer);
        watchTimer = null;
        return;
      }
      checkFrame();
      if (!done && !failed && Date.now() - startedAt > 120000) {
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
    if (!started || failed) return;
    if (frameTimer) clearTimeout(frameTimer);
    // Give the proxied app a moment to render before deciding whether it is blank.
    setTimeout(checkFrame, 300);
  });

  // Warm the relay connection before Scramjet opens its transport. On a cold
  // page load Chromium can otherwise race the first Wisp DNS lookup and report
  // ERR_NAME_NOT_RESOLVED before the resolver has an answer; the next attempt
  // succeeds. A short WebSocket open/close makes the first proxied request
  // reliable and fails fast when the relay is genuinely unavailable.
  function preflightRelay() {
    return new Promise(function (resolve, reject) {
      var wisp = window.WISP_URL;
      if (!wisp) {
        reject(new Error('No Wisp relay is configured.'));
        return;
      }
      var settled = false;
      var ws;
      var timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        try { ws.close(); } catch (e) { /* ignore */ }
        reject(new Error('The Wisp relay did not answer in time.'));
      }, 10000);
      function finish(err) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try { ws.close(); } catch (e) { /* ignore */ }
        if (err) reject(err);
        else resolve();
      }
      try {
        ws = new WebSocket(wisp);
      } catch (e) {
        finish(new Error('The Wisp relay URL is invalid.'));
        return;
      }
      ws.addEventListener('open', function () { finish(); }, { once: true });
      ws.addEventListener('error', function () {
        finish(new Error('The Wisp relay is not reachable.'));
      }, { once: true });
    });
  }

  // On a first visit (or after a service-worker update) the frame must not be
  // created until the new worker is active; otherwise its route table is empty
  // and the frame request falls through to the static host as a 404.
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
      await preflightRelay();
      await primeWorker();
      var controller = await initBootstrap();
      var base = new URL('.', location.href).pathname;
      var prefix = base + '~/sj/';
      await announceController(controller, prefix);

      var frame = controller.createFrame(frameEl, {
        plugins: [new $scramjetUtils.HttpCachePlugin()]
      });
      watchFrame();
      statusEl.textContent = 'Loading Blooket Play\u2026';
      started = true;
      await frame.go(TARGET);
    } catch (err) {
      fail(err);
    }
  })();
})();
