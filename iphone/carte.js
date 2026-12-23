/* Carte hors réseau de Poséidon : dessine sur un canevas les fichiers cartes/*.json (données OpenStreetMap). */
(function () {
  "use strict";
  var C = window.Calculs, RAD = Math.PI / 180;
  var ZONES = { nosybe: [47.75, -13.75, 48.85, -12.9], tamatave: [49.1, -18.55, 49.75, -17.75], soulac: [-2, 44.6, -.6, 46.2] };
  var DEPART = { nosybe: [48.2, -13.38], tamatave: [49.43, -18.15], soulac: [-1.13, 45.53] };
  var COUL = { terre: "#E9DDB8", mer: "#A9D3EE", bas: "#B9CFA0", mangrove: "#8DB58A", banc: "#C9D7A6", recif: "#F08A6B", route: "#B98E4E", digue: "#4A4A4A" };
  function mercY(lat) { return Math.log(Math.tan(Math.PI / 4 + lat * RAD / 2)) / RAD; }
  function mercLat(y) { return (2 * Math.atan(Math.exp(y * RAD)) - Math.PI / 2) / RAD; }

  /** Déplie les différences successives et projette (x = longitude, y = Mercator en degrés, vers le bas). */
  function deplier(l) {
    var n = l.length / 2, p = new Float64Array(l.length), x = 0, y = 0, b = [1e9, 1e9, -1e9, -1e9];
    for (var i = 0; i < n; i++) {
      x += l[2 * i]; y += l[2 * i + 1];
      var X = x / 1e5, Y = -mercY(y / 1e5);
      p[2 * i] = X; p[2 * i + 1] = Y;
      if (X < b[0]) b[0] = X; if (Y < b[1]) b[1] = Y; if (X > b[2]) b[2] = X; if (Y > b[3]) b[3] = Y;
    }
    p.boite = b;
    return p;
  }

  window.Carte = function (toile, auMouvement) {
    var self = this, zone = null, d = null, vue = { x: 0, y: 0, e: 3000 }, doigts = {}, prevu = false, cache = {};
    this.donnees = {}; // position, points, cible, trace : fournis par l'appli
    this.zone = function () { return zone; };
    this.zonePour = function (lat, lon) { for (var z in ZONES) { var b = ZONES[z]; if (lon >= b[0] && lon <= b[2] && lat >= b[1] && lat <= b[3]) return z; } return null; };

    this.ouvrir = function (z) {
      if (cache[z]) { zone = z; d = cache[z]; return Promise.resolve(); }
      return fetch("cartes/" + z + ".json").then(function (r) { if (!r.ok) throw new Error("carte " + z + " " + r.status); return r.json(); }).then(function (j) {
        ["mer", "recif", "bas", "mangrove", "banc"].forEach(function (k) { j[k] = j[k].map(function (p) { return p.map(deplier); }); });
        ["route", "digue"].forEach(function (k) { j[k] = j[k].map(deplier); });
        cache[z] = j; d = j; zone = z;
      });
    };
    this.centrer = function (lat, lon, echelle) { vue.x = lon; vue.y = -mercY(lat); if (echelle) vue.e = echelle; borner(); self.demander(); };
    this.centrerZone = function (z) { this.centrer(DEPART[z][1], DEPART[z][0], z === "soulac" ? 1500 : 1800); };
    this.zoomer = function (f) { zoomSur(toile.clientWidth / 2, toile.clientHeight / 2, f); };
    this.demander = function () { if (prevu) return; prevu = true; requestAnimationFrame(function () { prevu = false; dessiner(); }); };

    function borner() { vue.e = Math.max(250, Math.min(400000, vue.e)); if (zone) { var b = ZONES[zone]; vue.x = Math.max(b[0], Math.min(b[2], vue.x)); vue.y = Math.max(-mercY(b[3]), Math.min(-mercY(b[1]), vue.y)); } }
    function zoomSur(px, py, f) {
      var w = toile.clientWidth / 2, h = toile.clientHeight / 2, x = vue.x + (px - w) / vue.e, y = vue.y + (py - h) / vue.e;
      vue.e = Math.max(250, Math.min(400000, vue.e * f)); vue.x = x - (px - w) / vue.e; vue.y = y - (py - h) / vue.e; borner(); self.demander();
    }
    function ecran(lat, lon) { return [(lon - vue.x) * vue.e + toile.clientWidth / 2, (-mercY(lat) - vue.y) * vue.e + toile.clientHeight / 2]; }

    // ----- Gestes : un doigt déplace, deux doigts zooment -----
    toile.addEventListener("pointerdown", function (e) { try { toile.setPointerCapture(e.pointerId); } catch (x) { /* doigt déjà levé */ } doigts[e.pointerId] = [e.offsetX, e.offsetY]; });
    toile.addEventListener("pointermove", function (e) {
      var a = doigts[e.pointerId]; if (!a) return;
      var ids = Object.keys(doigts), n = [e.offsetX, e.offsetY];
      if (ids.length === 1) { vue.x -= (n[0] - a[0]) / vue.e; vue.y -= (n[1] - a[1]) / vue.e; borner(); }
      else if (ids.length === 2) {
        var b = doigts[ids[0] === String(e.pointerId) ? ids[1] : ids[0]], av = Math.hypot(a[0] - b[0], a[1] - b[1]), ap = Math.hypot(n[0] - b[0], n[1] - b[1]);
        vue.x -= (n[0] - a[0]) / 2 / vue.e; vue.y -= (n[1] - a[1]) / 2 / vue.e;
        if (av > 10 && ap > 10) zoomSur((n[0] + b[0]) / 2, (n[1] + b[1]) / 2, ap / av);
      }
      doigts[e.pointerId] = n; if (auMouvement) auMouvement(); self.demander();
    });
    ["pointerup", "pointercancel"].forEach(function (t) { toile.addEventListener(t, function (e) { delete doigts[e.pointerId]; }); });
    toile.addEventListener("wheel", function (e) { e.preventDefault(); zoomSur(e.offsetX, e.offsetY, e.deltaY < 0 ? 1.2 : 1 / 1.2); }, { passive: false });

    // ----- Dessin -----
    function dessiner() {
      var w = toile.clientWidth, h = toile.clientHeight, r = window.devicePixelRatio || 1, c = toile.getContext("2d");
      if (!w || !d) return;
      if (toile.width !== Math.round(w * r) || toile.height !== Math.round(h * r)) { toile.width = Math.round(w * r); toile.height = Math.round(h * r); }
      c.setTransform(r, 0, 0, r, 0, 0);
      c.fillStyle = "#5B6670"; c.fillRect(0, 0, w, h); // hors de la carte
      var ox = w / 2 - vue.x * vue.e, oy = h / 2 - vue.y * vue.e, e = vue.e, Z = ZONES[zone];
      var g = -w / 2 / e + vue.x, hh = -h / 2 / e + vue.y, dr = g + w / e, ba = hh + h / e;
      function visible(p) { var b = p.boite; return b[2] >= g && b[0] <= dr && b[3] >= hh && b[1] <= ba; }
      function chemin(p, ferme) {
        var lx = 1e9, ly = 1e9, n = p.length;
        for (var i = 0; i < n; i += 2) {
          var x = p[i] * e + ox, y = p[i + 1] * e + oy;
          if (i && i < n - 2 && Math.abs(x - lx) < .7 && Math.abs(y - ly) < .7) continue;
          if (i) c.lineTo(x, y); else c.moveTo(x, y);
          lx = x; ly = y;
        }
        if (ferme) c.closePath();
      }
      function surfaces(l, coul, trait, ep) {
        c.beginPath();
        l.forEach(function (p) { if (visible(p[0])) p.forEach(function (a) { chemin(a, true); }); });
        c.fillStyle = coul; c.fill("evenodd");
        if (trait) { c.strokeStyle = trait; c.lineWidth = ep || 1; c.lineJoin = "round"; c.stroke(); }
      }
      function traits(l, coul, ep) { c.beginPath(); l.forEach(function (p) { if (visible(p)) chemin(p); }); c.strokeStyle = coul; c.lineWidth = ep; c.lineJoin = c.lineCap = "round"; c.stroke(); }

      c.save(); c.beginPath(); c.rect(Z[0] * e + ox, -mercY(Z[3]) * e + oy, (Z[2] - Z[0]) * e, (mercY(Z[3]) - mercY(Z[1])) * e); c.clip();
      c.fillStyle = COUL.terre; c.fillRect(0, 0, w, h);
      surfaces(d.mer, COUL.mer, "#6E5F3C", 1);
      surfaces(d.bas, COUL.bas); surfaces(d.mangrove, COUL.mangrove); surfaces(d.banc, COUL.banc, "#7E8B4E", 1);
      surfaces(d.recif, "rgba(240,138,107,.6)", "#C4401C", 1.5);
      if (e > 2500) traits(d.route, COUL.route, e > 20000 ? 2.5 : 1.2);
      traits(d.digue, COUL.digue, e > 20000 ? 3 : 1.5);
      c.restore();
      noms(c, w, h); marques(c, w, h); superposer(c, w, h); echelle(c, w, h);
    }
    function ecrire(c, t, x, y, taille, coul, gras) {
      c.font = (gras ? "700 " : "500 ") + taille + "px -apple-system, system-ui, sans-serif"; c.textAlign = "center"; c.lineJoin = "round";
      c.strokeStyle = "rgba(255,255,255,.9)"; c.lineWidth = 4; c.strokeText(t, x, y); c.fillStyle = coul; c.fillText(t, x, y);
    }
    function noms(c, w, h) {
      var pris = [], mini = [0, 1200, 4000, 5000, 14000];
      d.noms.forEach(function (n) {
        if (vue.e < mini[n[3]]) return;
        var x = (n[1] / 1e5 - vue.x) * vue.e + w / 2, y = (-mercY(n[2] / 1e5) - vue.y) * vue.e + h / 2, t = n[3] < 2 ? 16 : 14, l = n[0].length * t * .3 + 6;
        if (x < -50 || x > w + 50 || y < 0 || y > h + 20 || pris.some(function (p) { return Math.abs(p[0] - x) < p[2] + l && Math.abs(p[1] - y) < 19; })) return;
        pris.push([x, y, l]); ecrire(c, n[0], x, y, t, n[3] === 3 ? "#14507A" : "#33291A", n[3] < 2);
      });
    }
    var TEINTE = { red: "#D22", green: "#0A8A3A", yellow: "#E8B800", white: "#fff", black: "#111" };
    function marques(c, w, h) {
      if (vue.e < 1000) return;
      d.marques.forEach(function (m) {
        var p = ecran(m[1] / 1e5, m[0] / 1e5); if (p[0] < -10 || p[0] > w + 10 || p[1] < -10 || p[1] > h + 10) return;
        c.beginPath();
        if (m[2] === "phare") { for (var i = 0; i < 10; i++) { var a = i * Math.PI / 5 - Math.PI / 2, q = i % 2 ? 4 : 10; c.lineTo(p[0] + q * Math.cos(a), p[1] + q * Math.sin(a)); } c.closePath(); c.fillStyle = "#C2189B"; }
        else if (m[2] === "danger") { c.arc(p[0], p[1], 7, 0, 7); c.fillStyle = "#E03A00"; }
        else { c.arc(p[0], p[1], 6, 0, 7); c.fillStyle = TEINTE[m[3]] || "#888"; }
        c.fill(); c.strokeStyle = "#111"; c.lineWidth = 1.5; c.stroke();
        if (m[4] && vue.e > 30000) ecrire(c, m[4], p[0], p[1] + 22, 13, "#111");
      });
    }
    function superposer(c, w, h) {
      var s = self.donnees, p, q;
      (s.points || []).forEach(function (o) {
        p = ecran(o.lat, o.lon); if (p[0] < -20 || p[0] > w + 20 || p[1] < -20 || p[1] > h + 40) return;
        c.fillStyle = c.strokeStyle = "#E85D00"; c.lineWidth = 2.5; c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(p[0], p[1] - 24); c.stroke(); c.fillRect(p[0], p[1] - 24, 14, 9);
        c.beginPath(); c.arc(p[0], p[1], 6, 0, 7); c.fill(); c.strokeStyle = "#fff"; c.lineWidth = 2; c.stroke();
        if (vue.e > 8000 || o === s.cible) ecrire(c, o.nom, p[0], p[1] + 22, 14, "#8A3600", true);
      });
      if (s.position) {
        p = ecran(s.position.lat, s.position.lon);
        if (s.cible) { q = ecran(s.cible.lat, s.cible.lon); c.strokeStyle = "#E85D00"; c.lineWidth = 3; c.setLineDash([10, 7]); c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); c.stroke(); c.setLineDash([]); }
        var ray = s.position.prec / (111320 * Math.cos(s.position.lat * RAD)) * vue.e;
        if (ray > 12) { c.fillStyle = "rgba(20,90,200,.18)"; c.beginPath(); c.arc(p[0], p[1], Math.min(ray, 2000), 0, 7); c.fill(); }
        c.fillStyle = s.frais ? "#145AC8" : "#7A7A7A"; c.strokeStyle = "#fff"; c.lineWidth = 3; c.beginPath();
        if (typeof s.cap === "number") { c.save(); c.translate(p[0], p[1]); c.rotate(s.cap * RAD); c.moveTo(0, -17); c.lineTo(11, 12); c.lineTo(0, 6); c.lineTo(-11, 12); c.closePath(); c.fill(); c.stroke(); c.restore(); }
        else { c.arc(p[0], p[1], 9, 0, 7); c.fill(); c.stroke(); }
      }
    }
    function echelle(c, w, h) {
      var mpp = 111320 * Math.cos(mercLat(-vue.y) * RAD) / vue.e, choix = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000], m = choix[0];
      choix.forEach(function (v) { if (v / mpp <= 120) m = v; });
      var l = m / mpp; c.fillStyle = "rgba(255,255,255,.85)"; c.fillRect(10, h - 58, l + 20, 28); c.fillStyle = "#111"; c.fillRect(20, h - 38, l, 3); c.fillRect(20, h - 43, 2, 8); c.fillRect(18 + l, h - 43, 2, 8);
      c.font = "600 13px -apple-system, system-ui, sans-serif"; c.textAlign = "center"; c.fillText(C.distanceTexte(m), 20 + l / 2, h - 44);
    }
  };
})();
