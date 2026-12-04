# Blooket Play via Scramjet

A static GitHub Pages page that loads [Blooket Play](https://clients-blooket.x-network.lol/play) through [Scramjet](https://github.com/MercuryWorkshop/scramjet), the service-worker web proxy.

**Live site:** https://damonrosshutchins-boop.github.io/blooket-play/

## How it works

1. `index.html` loads `config.js`, `bootstrap-init.js`, and `app.js`.
2. `app.js` warms the Wisp relay (best effort), registers `sw.js`, waits until the worker is active and controlling the page, then calls `initBootstrap()`.
3. It sets the frame prefix derived from the page's base path and waits for the worker to acknowledge the controller registration.
4. Only then does it create the frame and navigate it to `https://clients-blooket.x-network.lol/play`.
5. `sw.js` intercepts requests under that prefix (`<base>/~/sj/`, e.g. `/blooket-play/~/sj/` on a project page) and routes them through Scramjet.
6. Network traffic goes over the Wisp WebSocket configured in `config.js`.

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

## Third-party warning

`clients-blooket.x-network.lol` is an X-Network mirror of Blooket, not Blooket itself. It includes the X-GUI client and routes requests through X-Network. Scramjet adds the public Wisp relay as another party in the path.

Do not enter your Blooket password in this client. Use a disposable account if you use third-party clients at all.

This project is not affiliated with Blooket, X-Network, or Mercury Workshop.

## Deploying

The site is plain static files at the repository root and is deployed from `main` / `/` by GitHub Pages. Commit and push; Pages rebuilds automatically. `.nojekyll` keeps Jekyll from processing the Scramjet bundles.

To change the target, edit `TARGET` in `app.js`. To change the relay, edit `config.js`.

## Third-party assets

`bootstrap-init.js`, `sw.js`, `scram/`, `controller/`, and `clients/` are built from the Scramjet packages via the static layout of [cappy-dev/scramjet-proxy](https://github.com/cappy-dev/scramjet-proxy). See `THIRD_PARTY_NOTICES.md` and `LICENSE-scramjet-proxy.txt`.
