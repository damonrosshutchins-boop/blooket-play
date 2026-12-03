// v4: acknowledge controller registration and normalize frame prefixes against the registration scope so the same
// controller works at the domain root and under a GitHub Pages project path.
importScripts("./controller/controller.sw.js?v=4");
addEventListener("fetch", (e) => {
  if ($scramjetController.shouldRoute(e)) {
    e.respondWith($scramjetController.route(e));
  }
});
