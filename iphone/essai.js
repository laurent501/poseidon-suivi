/* Essai Poséidon sur iPhone : GPS, boussole, retour vers un point, ouverture sans réseau. */
(function () {
  "use strict";
  var C = window.Calculs, CLE = "poseidon-iphone-point";
  function $(id) { return document.getElementById(id); }
  function etat(id, texte, ton) { $(id).textContent = texte; $(id).className = "etat " + (ton || ""); }

  var icone = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
  $("mode").textContent = icone ? "Ouvert depuis l'icône" : "Ouvert dans le navigateur";

  var demarre = false, suivi = null, fix = null, lanceA = 0, premierFix = null, positions = 0, meilleure = null;
  var erreurGps = "", erreurMax = null, bous = null, precBous = null, bousA = 0, bousAutor = "non demandée", evtSansCap = false;
  var verrou = null, veille = "non", horsReseau = "non", cacheA = 0, coupures = [], minDist = null, maxDist = null;
  var point = null, derniereRelance = 0;
  try { point = JSON.parse(localStorage.getItem(CLE)); } catch (e) { /* mémoire indisponible ou illisible */ }
  var pointRetrouve = !!point;

  // ---------- GPS ----------
  function lancerGps() {
    if (!navigator.geolocation) { erreurGps = "absent"; etat("gpsEtat", "Ce navigateur ne donne pas la position.", "rouge"); return; }
    if (suivi !== null) navigator.geolocation.clearWatch(suivi);
    derniereRelance = Date.now();
    suivi = navigator.geolocation.watchPosition(recuPosition, erreurPosition,
      { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
  }

  function recuPosition(p) {
    var c = p.coords;
    fix = { lat: c.latitude, lon: c.longitude, prec: c.accuracy, quand: Date.now(),
      vit: c.speed !== null && c.speed >= 0 ? c.speed : null,
      cap: c.heading !== null && c.heading >= 0 ? c.heading : null };
    positions++;
    if (premierFix === null) premierFix = (Date.now() - lanceA) / 1000;
    if (meilleure === null || fix.prec < meilleure) meilleure = fix.prec;
    erreurGps = "";
    $("relancer").hidden = true;
    dessiner();
  }

  function erreurPosition(e) {
    erreurGps = e.code === 1 ? "refusée" : e.code === 2 ? "introuvable" : "trop long";
    erreurMax = erreurGps;
    $("relancer").hidden = false;
    dessiner();
  }

  // ---------- Boussole ----------
  function demanderBoussole() {
    var D = window.DeviceOrientationEvent;
    if (!D) { bousAutor = "absente"; return Promise.resolve(); }
    if (typeof D.requestPermission !== "function") { bousAutor = "sans demande"; ecouter(); return Promise.resolve(); }
    return D.requestPermission().then(function (r) {
      bousAutor = r === "granted" ? "accordée" : "refusée";
      if (r === "granted") ecouter();
    }).catch(function (e) { bousAutor = "erreur " + e.name; });
  }

  function ecouter() { window.addEventListener("deviceorientation", recuBoussole); }

  function recuBoussole(e) {
    var h = e.webkitCompassHeading;
    if (typeof h !== "number" || isNaN(h) || h < 0) { evtSansCap = true; return; }
    // Le cap est donné par rapport au haut du téléphone : on corrige si l'écran a tourné.
    var angle = screen.orientation && typeof screen.orientation.angle === "number" ? screen.orientation.angle : (window.orientation || 0);
    h = C.norm(h + angle);
    bous = bous === null || Date.now() - bousA > 3000 ? h : C.norm(bous + 0.25 * C.ecart(h, bous));
    precBous = typeof e.webkitCompassAccuracy === "number" ? e.webkitCompassAccuracy : null;
    bousA = Date.now();
    demanderDessin();
  }

  /** Cap vrai utilisable : la route GPS si on avance, sinon la boussole corrigée. */
  function capActuel() {
    if (fix && fix.cap !== null && fix.vit !== null && fix.vit >= 1 && gpsFrais()) return { cap: fix.cap, gps: true };
    if (bous !== null && Date.now() - bousA < 3000 && fix) return { cap: C.norm(bous + C.declinaison(fix.lat, fix.lon)), gps: false };
    return null;
  }

  // ---------- Affichage ----------
  var prevu = false;
  function demanderDessin() {
    if (prevu) return;
    prevu = true;
    requestAnimationFrame(function () { prevu = false; dessiner(); });
  }
  function gpsFrais() { return !!fix && Date.now() - fix.quand < 10000; }
  function degres(v) { return Math.round(v) % 360 + "°"; }

  function dessiner() {
    if (!demarre) return;
    if (erreurGps === "refusée") {
      etat("gpsEtat", "Position refusée. Ouvre Réglages, Confidentialité et sécurité, Service de localisation, puis Sites web Safari (ou Poséidon s'il est dans la liste) : choisis « Lorsque l'app est active » et active « Position exacte ». Reviens ensuite ici.", "rouge");
    } else if (erreurGps && erreurGps !== "absent") {
      etat("gpsEtat", erreurGps === "introuvable" ? "Position introuvable. Va à l'air libre, puis relance." : "Le GPS met trop de temps. Va à l'air libre, puis relance.", "jaune");
    } else if (fix) {
      var age = Math.round((Date.now() - fix.quand) / 1000);
      if (age >= 10) etat("gpsEtat", "Plus de nouvelle position depuis " + age + " s", "jaune");
      else if (fix.prec > 1000) etat("gpsEtat", "Position approximative : active « Position exacte » dans les réglages de localisation.", "rouge");
      else if (fix.prec > 25) etat("gpsEtat", "Position reçue, précision encore faible", "jaune");
      else etat("gpsEtat", "GPS reçu", "vert");
    }
    if (fix) {
      $("lat").textContent = C.dm(fix.lat, true);
      $("lon").textContent = C.dm(fix.lon, false);
      $("precision").textContent = "± " + C.distanceTexte(fix.prec);
      $("vitesse").textContent = fix.vit === null ? "--" : C.noeuds(fix.vit).toFixed(1).replace(".", ",") + " nd";
    }

    var vive = bous !== null && Date.now() - bousA < 3000;
    if (vive) {
      if (precBous !== null && precBous < 0) etat("bousEtat", "Boussole à calibrer : fais des 8 dans l'air avec l'iPhone", "jaune");
      else etat("bousEtat", "Boussole reçue" + (precBous ? " (± " + Math.round(precBous) + "°)" : ""), "vert");
      $("rose").setAttribute("transform", "rotate(" + (-bous).toFixed(1) + ")");
      $("capMag").textContent = degres(bous);
      $("capVrai").textContent = fix ? "Nord vrai, utilisé par la flèche : " + degres(C.norm(bous + C.declinaison(fix.lat, fix.lon))) : "";
    } else if (bousAutor === "refusée" || bousAutor.indexOf("erreur") === 0) {
      etat("bousEtat", "Boussole refusée. Touche « Autoriser la boussole ». Si rien ne s'affiche, ferme complètement Poséidon et rouvre-le.", "rouge");
      $("relancerBous").hidden = false;
    } else if (bousAutor === "absente" || (evtSansCap && bous === null)) {
      etat("bousEtat", "Pas de boussole sur cet appareil.", "rouge");
    } else if (bous !== null) {
      etat("bousEtat", "La boussole ne répond plus", "jaune");
    }

    $("sansPoint").hidden = !!point;
    $("avecPoint").hidden = !point;
    if (point) dessinerFleche();
  }

  function dessinerFleche() {
    var f = $("fleche"), k = $("consigne");
    function neutre(t) { k.textContent = t; k.className = "consigne"; f.setAttribute("fill", "#A9B4BF"); f.setAttribute("opacity", ".35"); $("source").textContent = ""; }
    if (!gpsFrais()) { $("dist").textContent = "--"; neutre("Attente du GPS…"); return; }
    var d = C.distance(fix.lat, fix.lon, point.lat, point.lon), a = capActuel();
    $("dist").textContent = C.distanceTexte(d);
    if (maxDist === null || d > maxDist) { maxDist = d; minDist = d; }
    if (d < minDist) minDist = d;
    // Sous la précision du GPS, une flèche serait un mensonge.
    if (d <= Math.max(6, fix.prec)) { neutre("TU Y ES, à ± " + Math.round(Math.max(6, fix.prec)) + " m"); k.className = "consigne vert"; return; }
    if (!a) { neutre("Avance tout droit"); $("source").textContent = "Il faut avancer un peu, ou autoriser la boussole."; return; }
    var e = C.ecart(C.cap(fix.lat, fix.lon, point.lat, point.lon), a.cap), c = C.consigne(e);
    f.setAttribute("transform", "rotate(" + e.toFixed(1) + ")");
    f.setAttribute("opacity", "1");
    f.setAttribute("fill", c.ton === "vert" ? "#2ECC71" : c.ton === "jaune" ? "#FFD600" : "#FF7566");
    k.textContent = c.texte;
    k.className = "consigne " + c.ton;
    $("source").textContent = a.gps ? "Direction donnée par ton déplacement" : "Direction donnée par la boussole";
  }

  // ---------- Écran allumé ----------
  function garderAllume() {
    if (!navigator.wakeLock) { veille = "impossible"; etat("veille", "Cet iPhone ne peut pas garder l'écran allumé ici.", "jaune"); return; }
    if (verrou && !verrou.released) return;
    navigator.wakeLock.request("screen").then(function (v) {
      verrou = v; veille = "oui"; etat("veille", "L'écran reste allumé tant que Poséidon est ouvert", "vert");
    }).catch(function (e) { veille = "refusé (" + e.name + ")"; etat("veille", "L'écran peut s'éteindre tout seul (mode économie d'énergie ?)", "jaune"); });
  }

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) { if (demarre) cacheA = Date.now(); return; }
    if (!demarre) return;
    if (cacheA) {
      coupures.push(Math.round((Date.now() - cacheA) / 1000));
      cacheA = 0;
      $("coupures").textContent = "Poséidon a été mis en pause " + coupures.length + " fois. Dernière pause : " + coupures[coupures.length - 1] + " s sans suivi.";
    }
    garderAllume();
    lancerGps(); // Le suivi peut rester bloqué après une pause : on le relance.
  });

  // ---------- Ouverture sans réseau ----------
  function preparerHorsReseau() {
    if (!("serviceWorker" in navigator)) { horsReseau = "impossible"; etat("horsReseau", "Ouverture sans réseau impossible ici.", "rouge"); return; }
    navigator.serviceWorker.register("sw.js").then(function () { return navigator.serviceWorker.ready; }).then(function () {
      horsReseau = navigator.onLine === false ? "ouvert sans réseau" : "prêt";
      etat("horsReseau", horsReseau === "prêt" ? "Prêt à s'ouvrir sans réseau. Essaie en mode avion." : "Ouvert sans réseau : ça marche", "vert");
    }).catch(function (e) { horsReseau = "échec (" + e.name + ")"; etat("horsReseau", "La copie dans l'iPhone a échoué. Recharge la page avec du réseau.", "rouge"); });
  }
  preparerHorsReseau();

  // ---------- Résultat ----------
  function rapport() {
    var ios = /OS (\d+[_\d]*) like/.exec(navigator.userAgent), v = /Version\/([\d.]+)/.exec(navigator.userAgent);
    function m(x) { return x === null ? "aucune" : Math.round(x) + " m"; }
    return ["Essai Poséidon iPhone, version 1",
      "Ouvert : " + (icone ? "icône" : "navigateur"),
      "Système annoncé : " + (ios ? ios[1].replace(/_/g, ".") : "inconnu") + ", Safari " + (v ? v[1] : "inconnu"),
      "GPS : " + positions + " positions, première en " + (premierFix === null ? "jamais" : premierFix.toFixed(1) + " s"),
      "Précision : meilleure " + m(meilleure) + ", actuelle " + m(fix ? fix.prec : null),
      "Dernière erreur GPS : " + (erreurMax || "aucune"),
      "Vitesse fournie : " + (fix && fix.vit !== null ? "oui" : "non"),
      "Boussole : autorisation " + bousAutor + ", " + (bous === null ? "aucun cap" : "cap reçu, précision " + (precBous === null ? "inconnue" : Math.round(precBous) + "°")),
      "Point : " + (point ? (pointRetrouve ? "retrouvé à l'ouverture" : "marqué pendant l'essai") + ", éloignement max " + m(maxDist) + ", puis retour à " + m(minDist) : "aucun"),
      "Sans réseau : " + horsReseau,
      "Écran gardé allumé : " + veille,
      "Pauses : " + (coupures.length ? coupures.join(" s, ") + " s" : "aucune")].join("\n");
  }

  // ---------- Boutons ----------
  $("commencer").addEventListener("click", function () {
    demarre = true;
    lanceA = Date.now();
    $("depart").hidden = true;
    $("essai").hidden = false;
    // La demande de boussole doit partir directement du toucher ; la position suit, pour ne pas empiler deux fenêtres.
    garderAllume();
    demanderBoussole().then(function () { lanceA = Date.now(); lancerGps(); dessiner(); });
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
    if (point) $("pointInfo").textContent = "Point marqué lors d'une ouverture précédente : il a bien été gardé.";
    dessiner();
    setInterval(function () {
      if (document.hidden) return;
      // Aucune position depuis 20 s sans erreur : on relance le suivi.
      if (!erreurGps && Date.now() - Math.max(fix ? fix.quand : 0, derniereRelance) > 20000 && derniereRelance) lancerGps();
      dessiner();
    }, 1000);
  });
  $("relancer").addEventListener("click", function () { erreurGps = ""; etat("gpsEtat", "Attente du GPS…"); lancerGps(); });
  $("relancerBous").addEventListener("click", function () { $("relancerBous").hidden = true; demanderBoussole().then(dessiner); });
  $("marquer").addEventListener("click", function () {
    if (!gpsFrais()) { $("pointInfo").textContent = "Attends d'abord une position GPS."; return; }
    if (fix.prec > 25) { $("pointInfo").textContent = "Précision encore trop faible (± " + Math.round(fix.prec) + " m), attends un instant."; return; }
    point = { lat: fix.lat, lon: fix.lon }; pointRetrouve = false; minDist = maxDist = null;
    $("pointInfo").textContent = "";
    try { localStorage.setItem(CLE, JSON.stringify(point)); }
    catch (e) { $("pointInfo").textContent = "Point marqué, mais l'iPhone refuse de le garder après fermeture."; }
    dessiner();
  });
  $("effacer").addEventListener("click", function () {
    point = null; minDist = maxDist = null; $("pointInfo").textContent = "";
    try { localStorage.removeItem(CLE); } catch (e) { /* rien à effacer */ }
    dessiner();
  });
  $("copier").addEventListener("click", function () {
    var t = rapport();
    $("rapport").value = t; $("rapport").hidden = false;
    var copie = navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject();
    copie.then(function () { $("copieInfo").textContent = "Copié. Colle-le dans la conversation."; },
      function () { $("copieInfo").textContent = "Copie automatique impossible : appuie longuement sur le texte ci-dessous pour le copier."; });
  });
})();
