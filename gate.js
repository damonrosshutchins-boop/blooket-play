// Access gate and warning step for the blooket-play wrapper.
//
// Only a salted PBKDF2-SHA256 verifier is stored here; the access password is
// not in this repository or its history. This page has its own verifier,
// independent of blooket-client/gate.js; update both if the two pages should
// share a password.
//
// The proxy does not start until the password matches and the third-party
// warning is acknowledged. A successful unlock lasts for the tab's session,
// so reloads stay open; a new tab or browser session asks again.
(function () {
  'use strict';

  var unlockKeyEl = document.querySelector('meta[name="blooket-play-unlock-key"]');
  var STORAGE_KEY = unlockKeyEl ? unlockKeyEl.content : 'blooket-play-unlocked';
  var ITERATIONS = 600000;
  var SALT = '9f1804968cc8621a71b9bb67c662cc5e';
  var HASH = 'a7461a42d88aa1563cf7471b2553713be4bf68c8939235816475ffa94cab0cb0';

  var gate = document.getElementById('gate');
  var site = document.getElementById('site');
  var passwordStep = document.getElementById('gate-password-step');
  var warningStep = document.getElementById('gate-warning-step');
  var warningTitle = document.getElementById('gate-warning-title');
  var form = document.getElementById('gate-form');
  var input = document.getElementById('gate-password');
  var errorEl = document.getElementById('gate-error');
  var submit = document.getElementById('gate-submit');
  var ack = document.getElementById('gate-ack');
  var openButton = document.getElementById('gate-open');
  var backButton = document.getElementById('gate-back');
  var statusEl = document.getElementById('gate-status');

  var busy = false;
  var appLoaded = false;
  var loadFailed = false;

  function showError(message) {
    if (!errorEl) return;
    errorEl.textContent = message;
    errorEl.hidden = false;
  }

  function clearError() {
    if (!errorEl) return;
    errorEl.textContent = '';
    errorEl.hidden = true;
  }

  function setStatus(message) {
    if (statusEl) statusEl.textContent = message || '';
  }

  function showWarningStep() {
    loadFailed = false;
    passwordStep.hidden = true;
    warningStep.hidden = false;
    gate.setAttribute('aria-labelledby', 'gate-warning-title');
    clearError();
    setStatus('');
    ack.checked = false;
    openButton.disabled = true;
    openButton.textContent = 'Open Blooket Play';
    warningTitle.focus();
  }

  function showPasswordStep() {
    loadFailed = false;
    warningStep.hidden = true;
    passwordStep.hidden = false;
    gate.setAttribute('aria-labelledby', 'gate-title');
    clearError();
    setStatus('');
    input.value = '';
    input.focus();
  }

  // One owner for the three locked-state mechanisms: the pre-paint class, the
  // gate visibility, and the inert background shell.
  function setLocked(locked) {
    document.documentElement.classList.toggle('unlocked', !locked);
    gate.hidden = !locked;
    if (locked) {
      site.setAttribute('inert', '');
      site.setAttribute('aria-hidden', 'true');
    } else {
      site.removeAttribute('inert');
      site.setAttribute('aria-hidden', 'false');
    }
  }

  // If the proxy script fails to load, put the gate back on the warning step,
  // which owns the visible status line, so the failure can be read and retried.
  function failAppLoad() {
    appLoaded = false;
    loadFailed = true;
    setLocked(true);
    passwordStep.hidden = true;
    warningStep.hidden = false;
    gate.setAttribute('aria-labelledby', 'gate-warning-title');
    openButton.disabled = !ack.checked;
    openButton.textContent = 'Retry';
    setStatus(
      ack.checked
        ? 'The proxy script could not load. Check your connection, then press Retry.'
        : 'The proxy script could not load. Check your connection, tick the box, then press Retry.'
    );
    warningTitle.focus();
  }

  function loadApp(remember) {
    if (appLoaded) return;
    appLoaded = true;
    var script = document.createElement('script');
    script.src = 'app.js?v=6';
    script.async = true;
    // Only a script that actually loaded earns a session unlock, so a failed
    // proxy load still asks for the password after a reload.
    script.onload = function () {
      if (!remember) return;
      try { sessionStorage.setItem(STORAGE_KEY, '1'); } catch (e) { /* private mode */ }
    };
    script.onerror = function () {
      if (script.parentNode) script.parentNode.removeChild(script);
      failAppLoad();
    };
    document.body.appendChild(script);
  }

  function openSite(remember) {
    loadFailed = false;
    setLocked(false);
    var main = site.querySelector('main');
    if (main) main.focus();
    loadApp(remember);
  }

  function hexToBytes(hex) {
    var bytes = new Uint8Array(hex.length / 2);
    for (var i = 0; i < bytes.length; i++) {
      bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    }
    return bytes;
  }

  function toHex(bytes) {
    var out = '';
    for (var i = 0; i < bytes.length; i++) {
      out += bytes[i].toString(16).padStart(2, '0');
    }
    return out;
  }

  async function verify(password) {
    if (!window.crypto || !window.crypto.subtle) {
      throw new Error('Web Crypto is unavailable');
    }
    var key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(password),
      { name: 'PBKDF2' },
      false,
      ['deriveBits']
    );
    var bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: hexToBytes(SALT), iterations: ITERATIONS, hash: 'SHA-256' },
      key,
      256
    );
    return toHex(new Uint8Array(bits)) === HASH;
  }

  function setBusy(value) {
    busy = value;
    submit.disabled = value;
    submit.textContent = value ? 'Checking\u2026' : 'Continue';
  }

  async function attemptUnlock() {
    if (busy) return;
    if (!input.value) {
      showError('Enter the access password.');
      input.focus();
      return;
    }
    clearError();
    setBusy(true);
    try {
      if (await verify(input.value)) {
        input.value = '';
        showWarningStep();
        return;
      }
      showError('Incorrect password. Try again.');
      input.value = '';
      input.focus();
    } catch (e) {
      input.value = '';
      showError('This browser cannot verify the password. Try a current browser.');
      input.focus();
      console.error('Access gate error:', e);
    } finally {
      setBusy(false);
    }
  }

  if (
    !gate || !site || !passwordStep || !warningStep || !warningTitle || !form ||
    !input || !submit || !ack || !openButton
  ) {
    showError('The access gate is unavailable. Reload the page.');
    return;
  }

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    attemptUnlock();
  });

  // Handle the button explicitly as well, so the gate still works in contexts
  // that do not fire a form submission for synthetic clicks.
  submit.addEventListener('click', function (event) {
    event.preventDefault();
    attemptUnlock();
  });

  input.addEventListener('keydown', function (event) {
    if (event.key === 'Enter') {
      event.preventDefault();
      attemptUnlock();
    }
  });

  ack.addEventListener('change', function () {
    openButton.disabled = !ack.checked;
    if (loadFailed) {
      setStatus(
        ack.checked
          ? 'The proxy script could not load. Check your connection, then press Retry.'
          : 'The proxy script could not load. Check your connection, tick the box, then press Retry.'
      );
    }
  });

  openButton.addEventListener('click', function () {
    if (!ack.checked) return;
    setStatus('Opening Blooket Play\u2026');
    openSite(true);
  });

  if (backButton) backButton.addEventListener('click', showPasswordStep);

  // Keep Tab inside the modal gate while it is open.
  gate.addEventListener('keydown', function (event) {
    if (event.key !== 'Tab') return;
    var candidates = gate.querySelectorAll(
      'button:not([disabled]), input:not([disabled]), a[href], select:not([disabled]), ' +
      'textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    );
    var list = [];
    for (var i = 0; i < candidates.length; i++) {
      if (candidates[i].offsetParent !== null) list.push(candidates[i]);
    }
    if (!list.length) return;
    var first = list[0];
    var last = list[list.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  if (document.documentElement.classList.contains('unlocked')) {
    openSite(false);
  } else {
    input.focus();
  }

  // Set last: the inline fallback uses this flag to catch a gate.js that
  // loaded but failed before it was ready.
  window.__blooketPlayGateLoaded = true;
})();
