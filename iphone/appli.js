/* Poséidon pour iPhone. Tout reste dans le téléphone : aucune position n'est envoyée par l'appli elle-même. */
(function () {
  "use strict";
  var C = window.Calculs, VERSION = "2.1";
  var CLE_POINTS = "poseidon-iphone-points", CLE_NUM = "poseidon-iphone-compteur", CLE_DER = "poseidon-iphone-derniere", CLE_TEL = "poseidon-iphone-secours", CLE_ERR = "poseidon-iphone-erreur";
  function $(id) { return document.getElementById(id); }
  function lire(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function ecrire(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }

  window.addEventListener("error", function (e) { ecrire(CLE_ERR, String(e.message).slice(0, 200) + " ligne " + e.lineno); });
  window.addEventListener("unhandledrejection", function (e) { ecrire(CLE_ERR, String(e.reason).slice(0, 200)); });

  var icone = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
  var courant = "accueil";

  // ---------- Petits outils d'écran ----------
  var minuteurInfo;
  function info(t) { $("info").textContent = t; $("info").hidden = false; clearTimeout(minuteurInfo); minuteurInfo = setTimeout(function () { $("info").hidden = true; }, 4500); }

  /** Boîte de dialogue. boutons : [texte, style, action(champ)]. champ null = pas de saisie. */
  function boite(titre, texte, champ, boutons, type) {
    var b = $("boite"), i = $("bChamp"), z = $("bBoutons");
    $("bTitre").textContent = titre; $("bTexte").textContent = texte || ""; $("bTexte").hidden = !texte;
    i.hidden = champ === null; i.value = champ || ""; i.type = type || "text";
    z.textContent = "";
    boutons.forEach(function (d, n) {
      var x = document.createElement("button");
      x.type = "button"; x.textContent = d[0]; x.className = d[1];
      x.addEventListener("click", function () { b.close(); if (d[2]) d[2](i.value.trim()); });
      if (n === 0) b.querySelector("form").onsubmit = function (e) { e.preventDefault(); x.click(); };
      z.appendChild(x);
    });
    b.oncancel = function (e) { e.preventDefault(); z.lastChild.click(); };
    b.showModal();
    if (champ !== null) { i.focus(); i.select(); }
  }

  function aller(ecran) {
    $(courant).hidden = true; courant = ecran; $(ecran).hidden = false; $(ecran).scrollTop = 0;
    if (ecran === "points") listePoints();
    rafraichir();
  }

  // ---------- Points ----------
  var points = lire(CLE_POINTS);
  if (!Array.isArray(points)) {
    // Liste abîmée : on en garde une copie au lieu de l'écraser.
    try { var brut = localStorage.getItem(CLE_POINTS); if (brut) localStorage.setItem(CLE_POINTS + "-abime", brut); } catch (e) { /* mémoire indisponible */ }
    points = [];
    var ancien = lire("poseidon-iphone-point"); // point marqué pendant l'essai de la version 1
    if (ancien && typeof ancien.lat === "number") { points.push({ id: 1, nom: "Point de l'essai", note: "", lat: ancien.lat, lon: ancien.lon, quand: Date.now() }); garder(); }
  }
  function garder() {
    var ok = ecrire(CLE_POINTS, points);
    if (!ok) info("Attention : l'iPhone refuse de garder tes points après fermeture.");
    return ok;
  }
  function deux(n) { return String(n).padStart(2, "0"); }
  function dateCourte(t) { var d = new Date(t); return d.getDate() + "/" + deux(d.getMonth() + 1) + " " + deux(d.getHours()) + ":" + deux(d.getMinutes()); }

  // ---------- GPS ----------
  var suivi = null, fix = null, erreurGps = "", relance = 0, positions = 0, premier = null, debutGps = 0, dernierEnr = 0;
  function lancerGps() {
    if (!navigator.geolocation) { erreurGps = "absent"; rafraichir(); return; }
    if (suivi !== null) navigator.geolocation.clearWatch(suivi);
    relance = Date.now(); if (!debutGps) debutGps = relance;
    suivi = navigator.geolocation.watchPosition(function (p) {
      var c = p.coords;
      erreurGps = "";
      fix = { lat: c.latitude, lon: c.longitude, prec: c.accuracy, quand: Date.now(),
        vit: c.speed !== null && c.speed >= 0 ? c.speed : null, cap: c.heading !== null && c.heading >= 0 ? c.heading : null };
      positions++; if (premier === null) premier = (fix.quand - debutGps) / 1000;
      if (fix.quand - dernierEnr > 10000) { dernierEnr = fix.quand; ecrire(CLE_DER, { lat: fix.lat, lon: fix.lon, prec: fix.prec, quand: fix.quand }); }
      rafraichir();
    }, function (e) { erreurGps = e.code === 1 ? "refus" : "attente"; rafraichir(); }, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
  }
  function arreterGps() { if (suivi !== null) navigator.geolocation.clearWatch(suivi); suivi = null; }
  function frais() { return !!fix && Date.now() - fix.quand < 10000; }

  /** Position à montrer ou à envoyer : la position en cours, sinon la dernière connue, avec son âge. */
  function meilleurePosition() { return fix || lire(CLE_DER); }
  function age(t) { var s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 10 ? "à l'instant" : s < 60 ? "il y a " + s + " s" : s < 3600 ? "il y a " + Math.round(s / 60) + " min" : s < 86400 ? "il y a " + Math.round(s / 3600) + " h" : "le " + dateCourte(t); }

  // ---------- Boussole ----------
  var bous = null, bousA = 0, bousPrec = null, bousAutor = "non demandée", ecoute = false;
  function ecouterBoussole() {
    if (ecoute) return;
    ecoute = true;
    window.addEventListener("deviceorientation", function (e) {
      var h = e.webkitCompassHeading;
      if (typeof h !== "number" || isNaN(h) || h < 0) return;
      var a = screen.orientation && typeof screen.orientation.angle === "number" ? screen.orientation.angle : (window.orientation || 0);
      h = C.norm(h + a);
      bous = bous === null || Date.now() - bousA > 3000 ? h : C.norm(bous + .25 * C.ecart(h, bous));
      bousPrec = e.webkitCompassAccuracy; bousA = Date.now();
      if (courant === "guidage" || courant === "position" || courant === "carte") rafraichir();
    });
  }
  /** Doit être appelée depuis un toucher : l'iPhone l'exige, et le redemande parfois à chaque ouverture. */
  function demanderBoussole() {
    var D = window.DeviceOrientationEvent;
    if (ecoute || !D) return;
    if (typeof D.requestPermission !== "function") { bousAutor = "sans demande"; ecouterBoussole(); return; }
    D.requestPermission().then(function (r) { bousAutor = r === "granted" ? "accordée" : "refusée"; if (r === "granted") ecouterBoussole(); })
      .catch(function (e) { bousAutor = "erreur " + e.name; });
  }
  function capBoussole(f) { return bous !== null && Date.now() - bousA < 3000 && f ? C.norm(bous + C.declinaison(f.lat, f.lon)) : null; }

  // ---------- Son (l'iPhone ne sait pas vibrer depuis une page web) ----------
  var audio = null;
  function preparerSon() { try {
    if (navigator.audioSession) navigator.audioSession.type = "playback"; // l'alarme doit sonner même avec l'iPhone en silencieux
    audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state !== "running") audio.resume(); } catch (e) { audio = null; } }
  function bip(notes) {
    if (!audio || audio.state !== "running") return;
    notes.forEach(function (f, i) {
      var o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * .22;
      o.frequency.value = f; g.gain.setValueAtTime(.4, t); g.gain.exponentialRampToValueAtTime(.001, t + .2);
      o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t + .2);
    });
  }

  // ---------- Écran allumé ----------
  var verrou = null, veille = "non";
  function garderAllume() {
    if (!navigator.wakeLock || (verrou && !verrou.released)) return;
    navigator.wakeLock.request("screen").then(function (v) { verrou = v; veille = "oui"; }).catch(function (e) { veille = "refusé (" + e.name + ")"; });
  }

  // ---------- Marquer ----------
  var nouveau = null, debutMarque = 0, finCompte = 0;
  function ouvrirMarquer() {
    nouveau = null; debutMarque = Date.now(); finCompte = 0;
    $("mTitre").textContent = "Attente du GPS…"; $("mTitre").className = ""; $("mNoms").hidden = true; $("mCompte").textContent = "";
    $("mDetail").textContent = "Le point sera enregistré dès que la position est assez précise.";
    aller("marquer");
  }
  function essayerMarquer() {
    if (nouveau || !frais()) return;
    if (fix.prec > 25 && !(Date.now() - debutMarque > 20000 && fix.prec <= 60)) { $("mDetail").textContent = "Précision encore faible (± " + C.distanceTexte(fix.prec) + "), un instant…"; return; }
    var n = (lire(CLE_NUM) || 0) + 1, t = Date.now();
    ecrire(CLE_NUM, n);
    nouveau = { id: t, nom: "Point " + n + " · " + dateCourte(t), note: "", lat: fix.lat, lon: fix.lon, quand: t };
    points.unshift(nouveau);
    var ok = garder();
    $("mTitre").textContent = ok ? "Point enregistré" : "Point gardé jusqu'à la fermeture"; $("mTitre").className = ok ? "ok" : "";
    $("mDetail").textContent = nouveau.nom + "\n" + C.dm(nouveau.lat, true) + "  " + C.dm(nouveau.lon, false) + "\nprécision ± " + Math.round(fix.prec) + " m\n\nLui donner un nom ?";
    $("mNoms").hidden = false; finCompte = t + 10000; bip([880]);
  }
  function compteMarquer() {
    if (courant !== "marquer" || !finCompte) return;
    var r = Math.ceil((finCompte - Date.now()) / 1000);
    if (r <= 0) { finCompte = 0; aller("accueil"); return; }
    $("mCompte").textContent = "Fermeture automatique dans " + r + " s";
  }
  function nommer(nom) { nouveau.nom = nom; garder(); finCompte = 0; info("Nommé : " + nom); aller("accueil"); }

  // ---------- Liste ----------
  function listePoints() {
    var l = $("liste"), ici = meilleurePosition();
    l.textContent = "";
    $("pVide").hidden = points.length > 0; $("pExporter").hidden = points.length === 0;
    points.forEach(function (p) {
      var li = document.createElement("li"), a = document.createElement("button"), m = document.createElement("button"), s = document.createElement("small");
      a.className = "aller"; a.textContent = p.nom; a.dataset.id = p.id;
      s.textContent = [p.note, ici ? C.distanceTexte(C.distance(ici.lat, ici.lon, p.lat, p.lon)) + (frais() ? " d'ici" : " de ta dernière position") : ""].filter(Boolean).join(" · ");
      a.appendChild(s); a.addEventListener("click", function () { ouvrirGuidage(p); });
      m.className = "modifier"; m.textContent = "Modifier"; m.setAttribute("aria-label", "Modifier " + p.nom); m.addEventListener("click", function () { menuPoint(p); });
      li.appendChild(a); li.appendChild(m); l.appendChild(li);
    });
  }
  function menuPoint(p) {
    boite(p.nom, C.dm(p.lat, true) + "  " + C.dm(p.lon, false), null, [
      ["Renommer", "or", function () { boite("Nouveau nom", "", p.nom, [["Enregistrer", "or", function (t) { if (t) { p.nom = t; garder(); listePoints(); } }], ["Annuler", "second"]]); }],
      ["Ajouter une note", "second", function () { boite("Note", "", p.note, [["Enregistrer", "or", function (t) { p.note = t; garder(); listePoints(); }], ["Annuler", "second"]]); }],
      ["Supprimer", "rouge", function () { boite("Supprimer « " + p.nom + " » ?", "Ce point sera effacé définitivement.", null, [["Supprimer", "rouge", function () { points = points.filter(function (q) { return q !== p; }); garder(); listePoints(); }], ["Garder", "second"]]); }],
      ["Fermer", "second"]]);
  }
  function exporter() {
    var d = new Date(), nom = "poseidon-points-" + d.getFullYear() + "-" + deux(d.getMonth() + 1) + "-" + deux(d.getDate()) + ".gpx", f = new File([C.gpxEcrire(points)], nom, { type: "application/gpx+xml" });
    if (navigator.canShare && navigator.canShare({ files: [f] })) { navigator.share({ files: [f] }).catch(function (e) { if (e.name !== "AbortError") telecharger(f); }); return; }
    telecharger(f);
  }
  function telecharger(f) {
    var u = URL.createObjectURL(f), a = document.createElement("a");
    a.href = u; a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
  }
  function importer(f) {
    f.text().then(function (t) {
      var n = 0, id = Date.now(), lus = C.gpxLire(t);
      lus.forEach(function (p) {
        if (points.some(function (q) { return q.nom === p.nom && C.distance(q.lat, q.lon, p.lat, p.lon) < 2; })) return;
        p.id = id + n; if (!p.quand) p.quand = p.id; if (!p.nom) p.nom = "Point importé " + (n + 1);
        points.push(p); n++;
      });
      points.sort(function (a, b) { return b.quand - a.quand; });
      if (garder()) info(n ? n + (n > 1 ? " points ajoutés" : " point ajouté") : lus.length ? "Ces points étaient déjà là" : "Aucun point dans ce fichier");
      listePoints();
    }).catch(function () { info("Ce fichier n'est pas une sauvegarde de points (GPX)."); });
  }

  // ---------- Guidage ----------
  var cible = null, moteur = null, trace = [], traceA = 0, capGps = null, demo = null, minuteurDemo = null, avant = null, voixA = 0, dit = "", voulu = null, vouluA = 0;
  function ouvrirGuidage(p) {
    voulu = null; vouluA = 0; cible = p; moteur = new C.Moteur(); trace = []; traceA = 0; capGps = null; avant = null;
    demo = null; clearInterval(minuteurDemo);
    $("simulation").hidden = true; $("gRecommencer").hidden = true; $("gCarte").hidden = false;
    aller("guidage");
  }
  function ouvrirDemo() {
    var d = new C.Demo();
    ouvrirGuidage(d.point); demo = d;
    $("simulation").hidden = false; $("gRecommencer").hidden = false; $("gCarte").hidden = true;
    minuteurDemo = setInterval(pasDemo, 500); pasDemo();
  }
  /** Une étape toutes les 0,5 s vaut 1 s simulée. */
  function pasDemo() {
    if (document.hidden) return;
    demo.avancer(1);
    guider({ lat: demo.lat, lon: demo.lon, prec: 4, vit: demo.vit, cap: demo.vit > .3 ? demo.cap : null, quand: demo.temps }, C.norm(demo.cap + demo.bruit() * 8), demo.temps * 1000);
    if (moteur.ecran() === "arrivee" && demo.vit === 0) clearInterval(minuteurDemo);
  }
  function fermerGuidage() { var d = !!demo; clearInterval(minuteurDemo); demo = null; cible = null; aller(d ? "accueil" : "points"); }

  function guider(f, boussole, t) {
    if (!f) { window.dessinerGuidage($("toile"), { nom: cible.nom, ok: false, message: erreurGps === "refus" ? "Position refusée : voir l'accueil" : "" }); return; }
    var nd = C.noeuds(f.vit || 0), cap = null, parB = false;
    // Cap : celui du GPS si on avance, sinon la boussole, sinon le dernier cap connu.
    if (f.cap !== null && nd >= 2) { cap = capGps = f.cap; }
    else if (boussole !== null) { cap = boussole; parB = true; }
    else if (f.cap !== null && nd >= .8) cap = f.cap;
    else cap = capGps;
    var dist = C.distance(f.lat, f.lon, cible.lat, cible.lon), ec;
    if (f.quand !== vouluA) {
      // Très près du point, chaque erreur du GPS ferait tourner la flèche : on lisse d'autant plus qu'on est près.
      var c = C.cap(f.lat, f.lon, cible.lat, cible.lon), k = Math.max(.5, Math.min(1, dist / (2 * f.prec)));
      // À moins de 50 cm la direction calculée n'a plus de sens : on garde la dernière bonne.
      if (dist > .5) { voulu = voulu === null ? c : C.norm(voulu + k * C.ecart(c, voulu)); vouluA = f.quand; }
    }
    ec = cap === null || voulu === null ? null : C.ecart(voulu, cap);
    var ok = f.prec < 50, est = C.ecart(f.lon, cible.lon) * 111320 * Math.cos((f.lat + cible.lat) / 2 * Math.PI / 180), nord = (f.lat - cible.lat) * 110540;
    var e = ok ? moteur.maj(t, dist, ec === null ? null : Math.abs(ec), nd) : moteur.ecran();
    if (ok && t - traceA >= 2000) { trace.push([est, nord]); if (trace.length > 240) trace.shift(); traceA = t; }
    window.dessinerGuidage($("toile"), { nom: cible.nom, ok: ok, message: "Précision trop faible (± " + C.distanceTexte(f.prec) + ")", ecran: e, dist: dist, cap: cap, capVoulu: voulu, boussole: parB, nd: nd, prec: f.prec, est: est, nord: nord, trace: trace });
    if (!ok) return;
    if (e === "arrivee" && avant && avant !== "arrivee") bip([660, 880, 1320, 660, 880, 1320, 660, 880, 1320]);
    var consigne = ec === null ? "avance tout droit" : C.consigne(ec).texte, phrase = (e === "arrivee" ? "vous y êtes, " : "") + consigne;
    if (phrase !== dit || Date.now() - voixA > 5000) { dit = phrase; voixA = Date.now(); $("gVoix").textContent = C.distanceTexte(dist) + ", " + phrase; }
    avant = e;
  }

  // ---------- Carte ----------
  var carte = new window.Carte($("cToile"), function () { suivre = false; }), suivre = true, carteDepuis = "accueil", NOMS = { nosybe: "Nosy Be", tamatave: "Tamatave", soulac: "Soulac" };
  function ouvrirCarte(depuis) {
    var p = meilleurePosition(), z = p && carte.zonePour(p.lat, p.lon);
    carteDepuis = depuis; aller("carte");
    if (z) montrerMoi(z, p); else choisirZone(carte.zone() || "nosybe");
  }
  function montrerMoi(z, p) {
    chargerZone(z, function () {
      suivre = true;
      var d = cible && !demo ? C.distance(p.lat, p.lon, cible.lat, cible.lon) : 0; // assez large pour voir aussi le point visé
      carte.centrer(p.lat, p.lon, d > 0 ? Math.max(1500, Math.min(60000, 111320 * 140 / Math.max(d, 150))) : 20000);
    });
  }
  function choisirZone(z) { chargerZone(z, function () { suivre = false; carte.centrerZone(z); }); }
  function chargerZone(z, suite) {
    carte.ouvrir(z).then(function () {
      Array.prototype.forEach.call(document.querySelectorAll("[data-zone]"), function (b) { b.setAttribute("aria-pressed", b.dataset.zone === z); });
      suite(); rafraichir();
    }).catch(function (e) { ecrire(CLE_ERR, String(e)); info("Carte de " + NOMS[z] + " indisponible : ouvre Poséidon une fois avec du réseau."); });
  }
  function majCarte() {
    var p = meilleurePosition(), ok = frais(), ici = p && carte.zonePour(p.lat, p.lon), e = $("cEtat");
    var parGps = ok && fix.cap !== null && C.noeuds(fix.vit || 0) >= 2;
    carte.donnees = { position: p, frais: ok, points: points, cible: demo ? null : cible, cap: parGps ? fix.cap : ok ? capBoussole(fix) : null };
    e.textContent = !p ? "Attente du GPS…" : !ici ? "Tu es hors des trois cartes." : ici !== carte.zone() ? "Tu n'es pas sur cette carte" : !ok ? "ANCIENNE position, " + age(p.quand) : cible && !demo ? (moteur.ecran() === "arrivee" ? "VOUS Y ÊTES · " : "") + cible.nom + " à " + C.distanceTexte(C.distance(p.lat, p.lon, cible.lat, cible.lon)) : "Position actuelle, ± " + C.distanceTexte(p.prec);
    e.className = "etat " + (ok && ici && ici === carte.zone() ? "vert" : "jaune");
    if (suivre && ok && ici && ici === carte.zone()) carte.centrer(p.lat, p.lon); else carte.demander();
  }

  // ---------- Position, secours, envoi ----------
  function etatPosition(id, p) {
    var e = $(id);
    if (!p) { e.textContent = "Attente du GPS…"; e.className = "etat jaune"; return; }
    var ok = p === fix && frais();
    e.textContent = ok ? (p.prec > 100 ? "Position peu précise (± " + C.distanceTexte(p.prec) + ")" : "Position actuelle, ± " + Math.round(p.prec) + " m") : "ANCIENNE position, " + age(p.quand);
    e.className = "etat " + (ok && p.prec <= 100 ? "vert" : "jaune");
  }
  function envoyerPosition(secours) {
    var p = meilleurePosition();
    if (!p) { info("Pas encore de position à envoyer."); return; }
    var t = (secours ? "BESOIN D'AIDE. " : "") + "Ma position (" + dateCourte(p.quand) + ", ± " + Math.round(p.prec) + " m) : " + C.dm(p.lat, true) + "  " + C.dm(p.lon, false) + "\nhttps://maps.google.com/?q=" + p.lat.toFixed(6) + "," + p.lon.toFixed(6);
    if (navigator.share) navigator.share({ text: t }).catch(function (e) { if (e.name !== "AbortError") copier(t, "Envoi impossible. Position copiée : colle-la dans un message."); });
    else copier(t, "Position copiée : colle-la dans un message.");
  }
  function copier(t, message) {
    (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { info(message); }, function () { boite("À copier", t, null, [["Fermer", "second"]]); });
  }
  function majSecours() {
    var p = meilleurePosition(), local = lire(CLE_TEL), fr = p ? C.enFrance(p.lat, p.lon) : null;
    etatPosition("sEtat", p);
    if (p) { $("sLat").textContent = C.dm(p.lat, true); $("sLon").textContent = C.dm(p.lon, false); }
    $("sFrance").hidden = fr === false;
    $("sZone").textContent = fr === false ? (local ? "Tu es hors de France : le 196 n'y marche pas." : "Tu es hors de France : le 196 n'y marche pas. Demande au port le numéro des secours en mer et enregistre-le ici.") : fr === null ? "Le 196 marche seulement en France." : "";
    $("sLocal").hidden = !local;
    if (local) { $("sLocal").textContent = "Secours local · " + local; $("sLocal").href = "tel:" + local.replace(/[^+\d]/g, ""); }
    $("sChanger").textContent = local ? "Changer le numéro local" : "Enregistrer un numéro de secours local";
  }
  function changerNumero() {
    boite("Numéro de secours local", "Demande-le au port ou à la capitainerie, et vérifie-le à terre.", lire(CLE_TEL) || "", [
      ["Enregistrer", "or", function (t) {
        if (t && t.replace(/\D/g, "").length < 2) { info("Ce numéro n'est pas valable."); return; }
        if (!ecrire(CLE_TEL, t || null)) info("L'iPhone refuse de garder ce numéro."); majSecours();
      }], ["Annuler", "second"]], "tel");
  }

  // ---------- Mise à jour de l'écran affiché ----------
  function rafraichir() {
    var b = $("bandeau"), pb = "";
    if (erreurGps === "refus") pb = "Position refusée. Ouvre Réglages, Confidentialité et sécurité, Service de localisation, Sites web Safari : choisis « Lorsque l'app est active » et active « Position exacte ». Ferme ensuite Poséidon et rouvre-le.";
    else if (erreurGps === "absent") pb = "Cet appareil ne donne pas la position.";
    else if (frais() && fix.prec > 1000) pb = "Position approximative : active « Position exacte » dans Réglages, Confidentialité et sécurité, Service de localisation, Sites web Safari.";
    if (courant === "guidage" && demo) pb = "";
    if (b.textContent !== pb) b.textContent = pb;
    b.hidden = !pb;
    if (courant === "accueil") $("gpsPied").textContent = frais() ? "GPS reçu, ± " + C.distanceTexte(fix.prec) : fix ? "GPS perdu, dernière position " + age(fix.quand) : "Attente du GPS…";
    else if (courant === "marquer") essayerMarquer();
    else if (courant === "guidage") { if (!demo) guider(frais() ? fix : null, capBoussole(fix), Date.now()); }
    else if (courant === "carte") { if (cible && !demo) guider(frais() ? fix : null, capBoussole(fix), Date.now()); majCarte(); } // l'alarme d'arrivée sonne aussi depuis la carte
    else if (courant === "secours") majSecours();
    else if (courant === "position") {
      var p = meilleurePosition(), ok = frais(), nd = ok && fix.vit !== null ? C.noeuds(fix.vit) : null, parGps = ok && fix.cap !== null && nd >= 2, cap = parGps ? fix.cap : ok ? capBoussole(fix) : null;
      etatPosition("posEtat", p);
      if (p) { $("posLat").textContent = C.dm(p.lat, true); $("posLon").textContent = C.dm(p.lon, false); $("posPrec").textContent = "± " + C.distanceTexte(p.prec); }
      $("posVit").textContent = nd === null ? "--" : nd.toFixed(1).replace(".", ",") + " nd";
      $("posCapNom").textContent = cap === null || parGps ? "Cap" : "Boussole";
      $("posCap").textContent = cap === null ? "--" : Math.round(cap) % 360 + "°";
    }
  }

  function diagnostic() {
    var v = /Version\/([\d.]+)/.exec(navigator.userAgent);
    return ["Poséidon iPhone, version " + VERSION, "Ouvert : " + (icone ? "icône" : "navigateur") + ", Safari " + (v ? v[1] : "inconnu") + ", réseau : " + (navigator.onLine ? "oui" : "non"),
      "GPS : " + positions + " positions, première en " + (premier === null ? "jamais" : premier.toFixed(1) + " s") + ", précision " + (fix ? Math.round(fix.prec) + " m" : "inconnue") + (erreurGps ? ", erreur " + erreurGps : ""),
      "Boussole : " + bousAutor + (bous === null ? ", aucun cap" : ", cap reçu, précision " + Math.round(bousPrec) + "°"),
      "Points : " + points.length + ", écran gardé allumé : " + veille + ", copie sans réseau : " + (navigator.serviceWorker && navigator.serviceWorker.controller ? "oui" : "non"),
      "Dernière erreur : " + (lire(CLE_ERR) || "aucune")].join("\n");
  }

  // ---------- Boutons ----------
  function clic(id, f) { $(id).addEventListener("click", f); }
  document.addEventListener("click", function () { preparerSon(); garderAllume(); }, true);
  clic("tMarquer", function () { demanderBoussole(); ouvrirMarquer(); });
  clic("tAller", function () { demanderBoussole(); aller("points"); });
  clic("tPosition", function () { demanderBoussole(); aller("position"); });
  clic("tSecours", function () { aller("secours"); }); // aucune demande d'autorisation ici : rien ne doit gêner
  clic("tCarte", function () { demanderBoussole(); ouvrirCarte("accueil"); }); clic("gCarte", function () { ouvrirCarte("guidage"); });
  clic("cRetour", function () { aller(carteDepuis); });
  clic("cPlus", function () { carte.zoomer(1.7); }); clic("cMoins", function () { carte.zoomer(1 / 1.7); });
  clic("cMoi", function () { var p = meilleurePosition(), z = p && carte.zonePour(p.lat, p.lon); if (z) montrerMoi(z, p); else info(p ? "Tu es hors des trois cartes." : "Pas encore de position."); });
  Array.prototype.forEach.call(document.querySelectorAll("[data-zone]"), function (b) { b.addEventListener("click", function () { choisirZone(b.dataset.zone); }); });
  clic("bDemo", ouvrirDemo); clic("gRecommencer", ouvrirDemo); clic("gRetour", fermerGuidage);
  clic("bProbleme", function () { copier(diagnostic(), "Copié. Colle-le dans notre conversation et décris le problème."); });
  Array.prototype.forEach.call(document.querySelectorAll(".retour"), function (b) { b.addEventListener("click", function () { aller("accueil"); }); });
  Array.prototype.forEach.call(document.querySelectorAll("[data-nom]"), function (b) { b.addEventListener("click", function () { nommer(b.dataset.nom + " · " + dateCourte(nouveau.quand)); }); });
  clic("mAutre", function () {
    finCompte = 0; $("mCompte").textContent = "";
    boite("Nom du point", "Pour dicter, touche le micro du clavier.", "", [["Enregistrer", "or", function (t) { if (t) nommer(t); else aller("accueil"); }], ["Garder le nom automatique", "second", function () { aller("accueil"); }]]);
  });
  clic("mBon", function () { finCompte = 0; aller("accueil"); });
  clic("mAnnuler", function () { finCompte = 0; if (nouveau) { points = points.filter(function (p) { return p !== nouveau; }); garder(); info("Point effacé"); } aller("accueil"); });
  clic("pExporter", exporter); clic("pImporter", function () { $("fichier").click(); });
  $("fichier").addEventListener("change", function () { if (this.files[0]) importer(this.files[0]); this.value = ""; });
  clic("posEnvoyer", function () { envoyerPosition(false); }); clic("sEnvoyer", function () { envoyerPosition(true); }); clic("sChanger", changerNumero);
  window.addEventListener("resize", rafraichir);

  // ---------- Départ ----------
  var intro = $("intro"), parti = false;
  function partir() { if (parti) return; parti = true; intro.remove(); lancerGps(); }
  intro.addEventListener("click", partir); intro.addEventListener("animationend", function (e) { if (e.animationName === "fond") partir(); });
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) partir(); else setTimeout(partir, 3300);

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) { arreterGps(); return; }
    if (parti) lancerGps(); // Le suivi peut rester bloqué après une pause : on le relance.
    garderAllume(); rafraichir();
  });
  setInterval(function () {
    if (document.hidden || !parti) return;
    if (erreurGps !== "refus" && erreurGps !== "absent" && Date.now() - Math.max(fix ? fix.quand : 0, relance) > 20000) lancerGps();
    compteMarquer(); rafraichir();
  }, 1000);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});

  if ("serviceWorker" in navigator) {
    var dejaPris = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register("sw.js").catch(function () { /* sans réseau au premier passage : nouvel essai à la prochaine ouverture */ });
    // Nouvelle version prête : on la prend tout de suite, seulement si on est tranquille sur l'accueil.
    navigator.serviceWorker.addEventListener("controllerchange", function () { if (dejaPris && courant === "accueil" && !$("boite").open) location.reload(); dejaPris = true; });
  }
})();
