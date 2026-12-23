/* Garde la page dans l'iPhone pour qu'elle s'ouvre sans réseau. Ne s'occupe que du dossier iphone/. */
"use strict";
var CACHE = "poseidon-iphone-2.1";
var FICHIERS = ["./", "calculs.js", "guidage.js", "carte.js", "cartes/nosybe.json", "cartes/tamatave.json", "cartes/soulac.json", "appli.js", "appli.css", "manifest.json", "logo.png", "icone-bombee-180.png", "icone-bombee-512.png"];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return c.addAll(FICHIERS.map(function (f) { return new Request(f, { cache: "reload" }); }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (noms) {
    return Promise.all(noms.map(function (n) {
      if (n.indexOf("poseidon-iphone-") === 0 && n !== CACHE) return caches.delete(n);
    }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener("fetch", function (e) {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(function (c) {
    return c.match(e.request, { ignoreSearch: true }).then(function (r) { return r || fetch(e.request); });
  }));
});
