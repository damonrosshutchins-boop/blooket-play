# Blooket Play via Scramjet

A static GitHub Pages page that loads [Blooket Play](https://clients-blooket.x-network.lol/play) through [Scramjet](https://github.com/MercuryWorkshop/scramjet), the service-worker web proxy.

**Live site:** https://damonrosshutchins-boop.github.io/blooket-play/

## How it works

1. `index.html` loads `config.js`, `bootstrap-init.js`, and `gate.js`.
2. `gate.js` checks the access password, then shows a third-party warning that has to be acknowledged. Only after both does it load `app.js`; the proxy never starts behind the gate.
3. `app.js` warms the Wisp relay (best effort), registers `sw.js`, waits until the worker is active and controlling the page, then calls `initBootstrap()`.
4. It sets the frame prefix derived from the page's base path and waits for the worker to acknowledge the controller registration.
5. Only then does it create the frame and navigate it to `https://clients-blooket.x-network.lol/play`.
6. `sw.js` intercepts requests under that prefix (`<base>/~/sj/`, e.g. `/blooket-play/~/sj/` on a project page) and routes them through Scramjet.
7. Network traffic goes over the Wisp WebSocket configured in `config.js`.

The frame prefix is derived from the page's base path at runtime, so the same files work at a GitHub Pages project path without hardcoding the repository name.

## Proxy relay

GitHub Pages is static and cannot open the Wisp WebSocket itself. `config.js` lists public relays:

```text
wss://wisp.mercurywork.shop/
wss://wisp.freewisp.org/
wss://mci-wisp-node.sparkpowered.org/
wss://admin.proxy.hydrovolter.com/scramjet/wisp/
```

These are public relays, not services this repository controls. They may rate-limit, change, or disappear.

On startup `app.js` probes all of them at once with a real WebSocket connect and points Scramjet at the first one in list order that answers. If the page still fails to load, it retries once with the next relay before showing the error, which is why a single busy relay no longer produces a dead page. The selected relay is remembered for the tab, and the error text names the host that failed. To use a different relay, add it to `window.WISP_URLS` in `config.js` and redeploy.

## Access gate and warning step

`index.html` opens on a password prompt before the proxy starts. The two scripts
loaded ahead of the gate (`config.js` and `bootstrap-init.js`) only declare relay
URLs and the Scramjet bootstrap helper; `app.js` and the client are not
requested until the gate is cleared. `gate.js` verifies the password with
PBKDF2-SHA256 (600,000 iterations and a fixed salt) and compares the derived
hash with a constant in that file. Only the salt and hash are stored; the
password is not in this repository. This page has its own verifier, independent
of `blooket-client`; rotating one does not rotate the other. Update both if the
two pages should accept the same password.

A correct password does not start the proxy. The card swaps to a warning step
that names the real risks: the target is X-Network's mirrored client (including
X-GUI), logins are served by X-Network, traffic passes through a public Wisp
relay, and third-party clients can get an account banned or reset. **Open
Blooket Play** stays disabled until the acknowledgement box is ticked, and only
then is `app.js` requested.

A successful unlock lasts for the tab's session (`sessionStorage`), so reloads
stay open; a new tab or browser session asks again. The session unlock is only
recorded after `app.js` has actually loaded, so a failed proxy load is not
remembered. The gate fails closed: the
shell stays `inert`, and if `gate.js` cannot load the page shows an error
instead of the proxy. If `app.js` fails to load after unlocking, the warning
step returns with a visible error and a Retry button.

This is a client-side deterrent, not real access control. GitHub Pages serves
the files and the target URL publicly, and anyone who reads the JavaScript can
call `app.js` themselves. It stops casual visitors, not a determined one. For
real access control, put the site behind Cloudflare Access or another
server-side gate.

To change the password, compute a new PBKDF2-SHA256 salt and hash (600,000
iterations, 32-byte output) and update `SALT` and `HASH` in `gate.js`; never
commit the password itself. Update `blooket-client/gate.js` too if both pages
should keep the same password.

## Third-party warning

`clients-blooket.x-network.lol` is an X-Network mirror of Blooket, not Blooket itself. It includes the X-GUI client and routes requests through X-Network. Scramjet adds the public Wisp relay as another party in the path. The gate's warning step repeats this before the proxy starts.

Do not enter your Blooket password in this client. Use a disposable account if you use third-party clients at all.

This project is not affiliated with Blooket, X-Network, or Mercury Workshop.

## Deploying

The site is plain static files at the repository root and is deployed from `main` / `/` by GitHub Pages. Commit and push with `gate.js` included (`git add gate.js` when it is new, since `git commit -am` skips untracked files); Pages rebuilds automatically. Without that file every visitor is locked behind “The access gate could not load.” `.nojekyll` keeps Jekyll from processing the Scramjet bundles.

To change the target, edit `TARGET` in `app.js`. To change the relay, edit `config.js`. To change the access password, see [Access gate and warning step](#access-gate-and-warning-step).

## Third-party assets

`bootstrap-init.js`, `sw.js`, `scram/`, `controller/`, and `clients/` are built from the Scramjet packages via the static layout of [cappy-dev/scramjet-proxy](https://github.com/cappy-dev/scramjet-proxy). See `THIRD_PARTY_NOTICES.md` and `LICENSE-scramjet-proxy.txt`.
