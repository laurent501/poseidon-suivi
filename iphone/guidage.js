/* Dessin de l'écran de guidage, repris de GuidageView.java : flèche et carte « CAP BON ».
   Demande de Laurent après son essai du 23/12/2026 : la flèche continue jusqu'à 0 m, l'arrivée s'ajoute sans la remplacer. */
(function () {
  "use strict";
  var C = window.Calculs, RAD = Math.PI / 180;
  var NUIT = "#0A1724", NUIT2 = "#162A3E", IVOIRE = "#EFE9DC", OR = "#CDAA63", VERT = "#2ECC71", ROUGE = "#FF7566", JAUNE = "#FFD600", GRIS = "#A9B4BF";
  var TONS = { vert: VERT, jaune: JAUNE, rouge: ROUGE };

  window.dessinerGuidage = function (toile, v) {
    var w = toile.clientWidth, h = toile.clientHeight, r = window.devicePixelRatio || 1;
    if (!w || !h) return;
    if (toile.width !== Math.round(w * r) || toile.height !== Math.round(h * r)) { toile.width = Math.round(w * r); toile.height = Math.round(h * r); }
    var c = toile.getContext("2d");
    c.setTransform(r, 0, 0, r, 0, 0);
    c.fillStyle = NUIT;
    c.fillRect(0, 0, w, h);
    c.textBaseline = "alphabetic";

    function texte(t, x, y, taille, coul, gras, gauche, max) {
      max = max || w - 20;
      function police() { c.font = (gras ? "700 " : "400 ") + taille + "px -apple-system, system-ui, sans-serif"; }
      police();
      var l = c.measureText(t).width;
      if (l > max) { taille = taille * max / l; police(); }
      c.fillStyle = coul; c.textAlign = gauche ? "left" : "center"; c.fillText(t, x, y);
    }
    function bande(y, haut, coul, t, encre) {
      c.fillStyle = coul; c.beginPath();
      if (c.roundRect) c.roundRect(12, y, w - 24, haut, 16); else c.rect(12, y, w - 24, haut);
      c.fill(); texte(t, w / 2, y + haut / 2 + 10, 30, encre, true, false, w - 56);
    }
    function versEcran(e, n, ech, ox, oy) {
      var a = v.cap === null ? 0 : v.cap * RAD;
      return [ox + (e * Math.cos(a) - n * Math.sin(a)) * ech, oy - (e * Math.sin(a) + n * Math.cos(a)) * ech];
    }
    function balise(x, y) {
      c.fillStyle = c.strokeStyle = "#FF7800"; c.lineWidth = 3;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - 34); c.stroke(); c.fillRect(x, y - 34, 16, 10);
      c.beginPath(); c.arc(x, y, 13, 0, 7); c.fill();
      c.fillStyle = "#fff"; c.beginPath(); c.arc(x, y, 5, 0, 7); c.fill();
    }
    function bateau(x, y) {
      var t = 26; c.fillStyle = "#fff"; c.beginPath();
      if (v.cap === null) { c.arc(x, y, t * .45, 0, 7); c.fill(); return; }
      c.moveTo(x, y - t); c.quadraticCurveTo(x + t * .55, y - t * .2, x + t * .42, y + t * .8);
      c.lineTo(x - t * .42, y + t * .8); c.quadraticCurveTo(x - t * .55, y - t * .2, x, y - t); c.closePath(); c.fill();
      c.strokeStyle = NUIT; c.lineWidth = 2.5; c.stroke();
    }
    var ec = v.cap === null || v.capVoulu === null ? null : C.ecart(v.capVoulu, v.cap);

    texte(v.nom, w / 2, 32, 22, OR, true);
    if (!v.ok) {
      texte(v.message || "Attente du GPS…", w / 2, 58, 16, JAUNE);
      texte("Recherche de la position", w / 2, h * .42, 28, IVOIRE, true);
      texte("Reste à l'air libre,", w / 2, h * .50, 20, GRIS);
      texte("téléphone tourné vers le ciel.", w / 2, h * .56, 20, GRIS);
      return;
    }
    texte("GPS ± " + Math.round(v.prec) + " m · " + v.nd.toFixed(1).replace(".", ",") + " nd", w / 2, 57, 16, GRIS);

    if (v.ecran === "carte") {
      var bx = w / 2, by = h * .73, ech = h * .37 / Math.max(v.dist, 20), p = versEcran(-v.est, -v.nord, ech, bx, by);
      c.fillStyle = NUIT2; c.fillRect(0, 70, w, h * .84 - 70);
      c.fillStyle = GRIS;
      v.trace.forEach(function (t) { var s = versEcran(t[0] - v.est, t[1] - v.nord, ech, bx, by); if (s[1] < h * .84 && s[1] > 70) { c.beginPath(); c.arc(s[0], s[1], 2.5, 0, 7); c.fill(); } });
      c.strokeStyle = VERT; c.lineWidth = 5; c.setLineDash([18, 12]); c.beginPath(); c.moveTo(bx, by); c.lineTo(p[0], p[1]); c.stroke(); c.setLineDash([]);
      balise(p[0], p[1]); bateau(bx, by);
      texte(C.distanceTexte(v.dist), w / 2, 118, 48, "#fff", true);
      bande(h * .86, 62, VERT, "CAP BON · continue", NUIT);
    } else {
      var la = v.ecran === "arrivee";
      if (la) {
        bande(70, 58, VERT, "VOUS Y ÊTES · lâche la bouée", NUIT);
        c.strokeStyle = VERT; c.lineWidth = 10; c.strokeRect(5, 5, w - 10, h - 10);
      }
      texte(C.distanceTexte(v.dist), w / 2, la ? 128 + h * .11 : Math.max(h * .22, 122), la ? 52 : 60, "#fff", true);
      var fx = w / 2, fy = h * (la ? .57 : .51), f = Math.min(w * .36, h * (la ? .20 : .24));
      if (ec === null) {
        texte(v.cap === null ? "Avance tout droit" : "Tu es sur le point", fx, fy - 20, 30, JAUNE, true);
        if (v.cap !== null) return;
        texte("quelques secondes :", fx, fy + 16, 22, IVOIRE);
        texte("le GPS a besoin que tu avances", fx, fy + 46, 20, GRIS);
        texte("pour trouver la direction.", fx, fy + 72, 20, GRIS);
        return;
      }
      var cs = C.consigne(ec), coul = TONS[cs.ton];
      c.save(); c.translate(fx, fy); c.rotate(ec * RAD); c.beginPath();
      [[0, -1], [.62, -.05], [.24, -.05], [.24, .85], [-.24, .85], [-.24, -.05], [-.62, -.05]].forEach(function (m, i) { c[i ? "lineTo" : "moveTo"](m[0] * f, m[1] * f); });
      c.closePath(); c.fillStyle = coul; c.fill(); c.strokeStyle = "#fff"; c.lineWidth = 4; c.lineJoin = "round"; c.stroke(); c.restore();
      bande(h * .82, 64, coul, cs.texte, NUIT);
      // Plus près que la précision du GPS, la flèche reste affichée mais peut sauter : on le dit.
      if (v.dist < v.prec) texte("flèche moins sûre, si près du point", w / 2, h * .82 + 84, 15, JAUNE);
      else if (v.boussole) texte("direction de la boussole (approximative)", w / 2, h * .82 + 84, 15, GRIS);
    }
  };
})();
