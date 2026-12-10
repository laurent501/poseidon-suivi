// Page de suivi Poséidon L&B.
// Lit les messages chiffrés déposés par le téléphone du bateau sur ntfy.sh, et les déchiffre ici,
// dans le téléphone du proche, avec la clé contenue après le # du lien (jamais envoyée à aucun serveur).
(function () {
  "use strict";
  var RELAIS = "https://ntfy.sh/";
  var PERIODE = 30000;          // relit toutes les 30 s
  var SILENCE = 15 * 60000;     // au-delà : « pas de nouvelles depuis… »

  function params() {
    var h = location.hash.replace(/^#/, ""), o = {};
    h.split("&").forEach(function (p) { var i = p.indexOf("="); if (i > 0) o[p.slice(0, i)] = decodeURIComponent(p.slice(i + 1)); });
    try {
      if (o.t && o.k) localStorage.setItem("poseidon", JSON.stringify({ t: o.t, k: o.k }));
      else { var m = JSON.parse(localStorage.getItem("poseidon") || "null"); if (m) { o.t = m.t; o.k = m.k; } }
    } catch (e) {}
    return o;
  }

  function b64url(s) {
    s = s.replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    var bin = atob(s), u = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u;
  }

  function heure(ms) {
    var d = new Date(ms);
    return d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  }
  function ilya(ms) {
    var m = Math.round((Date.now() - ms) / 60000);
    if (m < 1) return "à l'instant";
    if (m < 60) return "il y a " + m + " min";
    var h = Math.floor(m / 60), r = m % 60;
    return "il y a " + h + " h" + (r ? " " + (r < 10 ? "0" : "") + r : "");
  }
  function dm(v, pos, neg) {
    var s = v >= 0 ? pos : neg; v = Math.abs(v);
    var d = Math.floor(v), m = (v - d) * 60;
    var mt = m.toFixed(3).replace(".", ",");
    if (mt === "60,000") { d += 1; mt = "0,000"; }
    return d + "°" + (mt.length < 6 ? "0" : "") + mt + "' " + s;
  }

  var p = params();
  var etat = document.getElementById("etat"), infos = document.getElementById("infos"),
      majEl = document.getElementById("maj"), carteEl = document.getElementById("carte");

  if (!p.t || !p.k || !window.crypto || !crypto.subtle) {
    etat.className = "retard";
    etat.innerHTML = "Lien incomplet." +
      "<small>Rescannez le QR code affiché par le téléphone Poséidon (bouton FAIRE SUIVRE) ou imprimé sur votre fiche.</small>";
    return;
  }

  var cle = null, messages = {}, carte = null, trace = null, point = null, centree = false, dernierOk = 0, erreurs = 0;

  crypto.subtle.importKey("raw", b64url(p.k), { name: "AES-GCM" }, false, ["decrypt"]).then(function (k) {
    cle = k; lire(); setInterval(lire, PERIODE);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) lire(); });
  }, function () {
    etat.className = "retard"; etat.innerHTML = "Lien abîmé.<small>Rescannez le QR code.</small>";
  });

  function dechiffrer(txt) {
    var tout = b64url(txt.trim());
    return crypto.subtle.decrypt({ name: "AES-GCM", iv: tout.slice(0, 12) }, cle, tout.slice(12)).then(function (clair) {
      return JSON.parse(new TextDecoder().decode(clair));
    });
  }

  function lire() {
    fetch(RELAIS + encodeURIComponent(p.t) + "/json?poll=1&since=12h", { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("code " + r.status);
      return r.text();
    }).then(function (t) {
      var lignes = t.split("\n").filter(function (l) { return l.trim(); }), taches = [];
      lignes.forEach(function (l) {
        var o; try { o = JSON.parse(l); } catch (e) { return; }
        if (o.event !== "message" || !o.message || messages[o.id]) return;
        taches.push(dechiffrer(o.message).then(function (m) { messages[o.id] = m; }, function () { messages[o.id] = null; }));
      });
      return Promise.all(taches);
    }).then(function () {
      dernierOk = Date.now(); erreurs = 0; afficher();
    }).catch(function () {
      erreurs++; afficher();
    });
  }

  function afficher() {
    var l = Object.keys(messages).map(function (k) { return messages[k]; })
      .filter(function (m) { return m && m.v === 1; })
      .sort(function (a, b) { return a.t - b.t; });
    var vrais = l.filter(function (m) { return m.e !== "test"; });
    var tests = l.filter(function (m) { return m.e === "test"; });

    // La sortie en cours = tout ce qui suit le dernier « départ » (ou le début des 12 h).
    var debut = 0;
    vrais.forEach(function (m, i) { if (m.e === "depart") debut = i; });
    var sortie = vrais.slice(debut);
    var der = sortie.length ? sortie[sortie.length - 1] : null;
    var positions = sortie.filter(function (m) { return typeof m.lat === "number"; });
    var derPos = positions.length ? positions[positions.length - 1] : null;

    var html = "", classe = "";
    if (!der) {
      html = "Pas de sortie en cours." +
        "<small>Rien reçu du bateau ces 12 dernières heures. Le suivi démarre quand l'équipage touche « JE PARS ».</small>";
    } else if (der.e === "rentre") {
      html = "✓ Bateau rentré à " + heure(der.t) + "." + "<small>L'équipage a touché « RENTRÉS ». Le suivi est arrêté.</small>";
    } else {
      var silence = Date.now() - der.t;
      var ret = der.ret || 0, al = der.al || (ret ? ret + 2 * 3600000 : 0);
      if (al && Date.now() > al && silence > SILENCE) {
        classe = "retard";
        html = "Retour prévu à " + heure(ret) + ", pas encore de nouvelles." +
          "<small>Dernier message " + ilya(der.t) + ". Appelez l'équipage. Sans réponse, appelez le 196 et donnez la dernière position ci-dessous.</small>";
      } else if (ret && Date.now() > ret && silence > SILENCE) {
        classe = "attente";
        html = "Retour prévu à " + heure(ret) + " · pas encore de nouvelles." +
          "<small>Dernier message " + ilya(der.t) + ". Pas d'inquiétude tout de suite : le réseau coupe souvent en mer. " +
          "Si rien à " + heure(al) + ", appelez l'équipage, puis le 196 sans réponse.</small>";
      } else if (silence > SILENCE) {
        classe = "attente";
        html = "En mer · pas de nouvelles depuis " + ilya(der.t).replace("il y a ", "") + "." +
          "<small>Souvent normal : le réseau coupe au large. " + (ret ? "Retour prévu vers " + heure(ret) + "." : "") + "</small>";
      } else {
        classe = "mer";
        html = "● En mer · position " + (derPos ? ilya(derPos.t) : ilya(der.t)) +
          "<small>" + (ret ? "Retour prévu vers " + heure(ret) + ". " : "") + "Mise à jour toutes les 5 minutes environ.</small>";
      }
    }
    etat.className = classe;
    etat.innerHTML = html;

    // Carte
    var aMontrer = der && der.e !== "rentre" ? positions : (der && der.e === "rentre" && derPos ? [derPos] : []);
    if (aMontrer.length) {
      carteEl.classList.remove("cache");
      if (!carte) {
        carte = L.map(carteEl, { zoomControl: true, attributionControl: true });
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",
          { maxZoom: 18, attribution: "© OpenStreetMap" }).addTo(carte);
        L.tileLayer("https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png",
          { maxZoom: 18, attribution: "© OpenSeaMap" }).addTo(carte);
      }
      var pts = aMontrer.map(function (m) { return [m.lat, m.lon]; });
      if (trace) trace.remove();
      if (point) point.remove();
      trace = L.polyline(pts, { color: "#CDAA63", weight: 4, opacity: 0.9 }).addTo(carte);
      var dp = aMontrer[aMontrer.length - 1];
      point = L.circleMarker([dp.lat, dp.lon], { radius: 11, color: "#fff", weight: 3, fillColor: "#E74C3C", fillOpacity: 1 }).addTo(carte);
      if (!centree) { carte.setView([dp.lat, dp.lon], 12); centree = true; }
      else carte.panTo([dp.lat, dp.lon]);
      setTimeout(function () { carte.invalidateSize(); }, 50);

      var t = "<b>Dernière position</b> (" + heure(dp.tp || dp.t) + ") :<br>" + dm(dp.lat, "N", "S") + " · " + dm(dp.lon, "E", "O");
      if (typeof dp.nd === "number") t += "<br><b>Vitesse</b> : " + dp.nd.toFixed(1).replace(".", ",") + " nœuds";
      if (typeof dp.acc === "number") t += " · <b>précision</b> ± " + dp.acc + " m";
      if (typeof dp.bat === "number") t += "<br><b>Batterie du téléphone</b> : " + dp.bat + " %";
      infos.innerHTML = t;
    } else {
      carteEl.classList.add("cache");
      infos.innerHTML = "";
    }
    if (tests.length) {
      var dt = tests[tests.length - 1];
      infos.innerHTML += (infos.innerHTML ? "<br>" : "") + "<b>Test reçu</b> à " + heure(dt.t) + " : la page fonctionne ✓";
    }
    majEl.textContent = erreurs
      ? "Connexion impossible pour l'instant (votre téléphone a-t-il internet ?). Nouvel essai dans 30 s."
      : "Page relue à " + heure(dernierOk) + ".";
  }
  setInterval(function () { if (cle) afficher(); }, 60000);
})();
