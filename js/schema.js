// schema.js — prueft ein Rezept gegen docs/schema.md (T-0077).
//
// Reine Rechnung, kein DOM. EINE Tabelle, zwei Abnehmer:
//
//   * die App fragt nur nach den SCHWEREN Fehlern (`schwereFehler`): ein
//     Feld hat den falschen Typ oder ein tragendes Feld fehlt. Damit laesst
//     sich nicht rechnen — das Rezept wird gemeldet statt gerendert, und
//     die uebrigen stehen trotzdem da.
//   * tools/pruefe-grid.js nimmt ALLE Maengel: auch unbekannte Felder
//     ("skaliern"), fehlende Angaben, Muster und Querbezuege.
//
// Vorher pruefte das Skript nur, was ihm jemand einzeln beigebracht hatte;
// `tags` als Text oder ein vertipptes `skalieren` liefen gruen durch und
// legten im Browser die ganze Uebersicht lahm.
//
// Wer ein Feld ins Schema aufnimmt, ergaenzt es hier und in
// docs/schema.md — sonst meldet das Pruefskript es als unbekannt.

(function (global) {
  "use strict";

  var KEBAB = "[a-z0-9]+(-[a-z0-9]+)*";

  // pflicht: "tragend"  -> ohne das Feld ist das Rezept nicht darstellbar
  //          "angabe"   -> laut Schema Pflicht, die App kommt ohne aus
  // null:    true       -> null ist ein gueltiger Wert
  var REZEPT = {
    schema:            { typ: "zahl",   pflicht: "angabe" },
    id:                { typ: "text",   pflicht: "tragend", muster: new RegExp("^" + KEBAB + "$"), form: "ASCII-kebab-case" },
    titel:             { typ: "text",   pflicht: "tragend" },
    untertitel:        { typ: "text" },
    portionen:         { typ: "zahl",   pflicht: "tragend" },
    portionen_einheit: { typ: "text" },
    zeit_aktiv_s:      { typ: "zahl",   pflicht: "angabe", null: true },
    zeit_gesamt_s:     { typ: "zahl",   pflicht: "angabe", null: true },
    gefaess:           { typ: "text" },
    tags:              { typ: "texte" },
    quelle:            { typ: "objekt", pflicht: "angabe", null: true },
    zutaten:           { typ: "objekte", pflicht: "tragend" },
    schritte:          { typ: "objekte", pflicht: "tragend" },
    hinweise:          { typ: "texte" }
  };
  var QUELLE = {
    titel:   { typ: "text" },
    autor:   { typ: "text" },
    url:     { typ: "text", muster: /^https?:\/\/[^\s]+$/i, form: "https://…" },
    hinweis: { typ: "text" }
  };
  var ZUTAT = {
    id:         { typ: "text", pflicht: "tragend", muster: new RegExp("^z-" + KEBAB + "$"), form: "z-kebab-case" },
    name:       { typ: "text", pflicht: "tragend" },
    menge:      { typ: "zahl", pflicht: "angabe", null: true },
    menge_bis:  { typ: "zahl", null: true },
    einheit:    { typ: "text", pflicht: "angabe", null: true },
    notiz:      { typ: "text", null: true },
    skalieren:  { typ: "wahrheitswert" },
    vorrat:     { typ: "wahrheitswert" },
    einkaufen:  { typ: "wahrheitswert" }
  };
  var SCHRITT = {
    id:             { typ: "text", pflicht: "tragend", muster: new RegExp("^s-" + KEBAB + "$"), form: "s-kebab-case" },
    titel:          { typ: "text", pflicht: "tragend" },
    anweisung:      { typ: "text", pflicht: "angabe" },
    dauer_s:        { typ: "zahl", pflicht: "angabe", null: true },
    zutaten:        { typ: "texte", pflicht: "angabe" },
    unbeaufsichtigt: { typ: "wahrheitswert" },
    vorstufen:      { typ: "texte" },
    temperatur_c:   { typ: "zahl", null: true }
  };

  function istObjekt(w) { return !!w && typeof w === "object" && !Array.isArray(w); }

  var TYPEN = {
    text:          { name: "ein Text", passt: function (w) { return typeof w === "string"; } },
    zahl:          { name: "eine Zahl", passt: function (w) { return typeof w === "number" && isFinite(w); } },
    wahrheitswert: { name: "true oder false", passt: function (w) { return typeof w === "boolean"; } },
    objekt:        { name: "ein Objekt", passt: istObjekt },
    texte:         { name: "eine Liste von Texten", passt: function (w) {
      return Array.isArray(w) && w.every(function (t) { return typeof t === "string"; });
    } },
    objekte:       { name: "eine Liste von Objekten", passt: function (w) {
      return Array.isArray(w) && w.every(istObjekt);
    } }
  };

  // Liefert [{ text, schwer }]. Wirft nie, egal was hineingeht.
  function pruefen(rezept) {
    var maengel = [];
    function melden(text, schwer) { maengel.push({ text: text, schwer: !!schwer }); }

    if (!istObjekt(rezept)) {
      melden("Die Datei enthält kein Rezept-Objekt", true);
      return maengel;
    }

    felderPruefen(rezept, REZEPT, "", melden);
    if (istObjekt(rezept.quelle)) felderPruefen(rezept.quelle, QUELLE, "quelle: ", melden);

    if (rezept.schema !== undefined && rezept.schema !== 1) melden("schema ist nicht 1");
    if (TYPEN.zahl.passt(rezept.portionen)) {
      if (rezept.portionen <= 0) melden("portionen ist nicht größer als 0", true);
      else if (Math.floor(rezept.portionen) !== rezept.portionen) melden("portionen ist keine ganze Zahl");
    }

    var zutaten = TYPEN.objekte.passt(rezept.zutaten) ? rezept.zutaten : [];
    var schritte = TYPEN.objekte.passt(rezept.schritte) ? rezept.schritte : [];
    if (Array.isArray(rezept.zutaten) && !rezept.zutaten.length) melden("zutaten ist leer");
    if (Array.isArray(rezept.schritte) && !rezept.schritte.length) melden("schritte ist leer");

    var einheiten = (global.RezeptPortionen || {}).ALLE_EINHEITEN || null;
    var zutatIds = new Set();
    zutaten.forEach(function (z, i) {
      var wo = "Zutat " + benennen(z, i) + ": ";
      felderPruefen(z, ZUTAT, wo, melden);
      if (zutatIds.has(z.id)) melden(wo + "id ist doppelt vergeben");
      zutatIds.add(z.id);
      if (einheiten && typeof z.einheit === "string" && einheiten.indexOf(z.einheit) === -1) {
        melden(wo + 'Einheit "' + z.einheit + '" steht nicht im Vokabular');
      }
      var ohneMenge = z.menge === null || z.menge === undefined;
      if (ohneMenge && z.einheit) melden(wo + "ohne menge, aber mit einheit");
      if (!ohneMenge && z.menge <= 0) melden(wo + "menge ist nicht größer als 0");
      if (z.menge_bis !== null && z.menge_bis !== undefined) {
        if (ohneMenge) melden(wo + "menge_bis ohne menge");
        else if (z.menge_bis <= z.menge) melden(wo + "menge_bis ist nicht größer als menge");
      }
    });

    var davor = new Set();
    schritte.forEach(function (s, i) {
      var wo = "Schritt " + benennen(s, i) + ": ";
      felderPruefen(s, SCHRITT, wo, melden);
      if (davor.has(s.id)) melden(wo + "id ist doppelt vergeben");
      if (TYPEN.zahl.passt(s.dauer_s) && s.dauer_s < 0) melden(wo + "dauer_s ist negativ");
      if (TYPEN.texte.passt(s.vorstufen)) {
        s.vorstufen.forEach(function (v) {
          if (!davor.has(v)) melden(wo + 'Vorstufe "' + v + '" steht nicht davor');
        });
      }
      davor.add(s.id);
    });
    return maengel;
  }

  function benennen(eintrag, i) {
    return typeof eintrag.id === "string" && eintrag.id ? '"' + eintrag.id + '"' : "Nr. " + (i + 1);
  }

  function felderPruefen(objekt, felder, wo, melden) {
    Object.keys(objekt).forEach(function (name) {
      if (!Object.prototype.hasOwnProperty.call(felder, name)) {
        melden(wo + 'unbekanntes Feld "' + name + '"');
      }
    });
    Object.keys(felder).forEach(function (name) {
      var regel = felder[name];
      var wert = objekt[name];
      var tragend = regel.pflicht === "tragend";
      if (wert === undefined) {
        if (regel.pflicht) melden(wo + name + " fehlt", tragend);
        return;
      }
      if (wert === null) {
        // Bei einem freiwilligen Feld verhaelt sich null wie "fehlt" — die
        // App ueberspringt es. Gemeldet wird es, ein Grund zum Ausblenden
        // ist es nicht.
        if (!regel.null) melden(wo + name + " ist null", tragend);
        return;
      }
      if (!TYPEN[regel.typ].passt(wert)) {
        melden(wo + name + " ist nicht " + TYPEN[regel.typ].name, true);
        return;
      }
      if (regel.typ !== "text") return;
      if (!wert.trim()) {
        // anweisung darf leer sein, wenn der Titel alles sagt.
        if (tragend) melden(wo + name + " ist leer", true);
      } else if (wert !== wert.trim()) {
        // "Milch " ist fuer die Einkaufsliste ein anderes Produkt.
        melden(wo + name + " hat Leerzeichen am Rand");
      }
      if (regel.muster && !regel.muster.test(wert)) {
        melden(wo + name + ' "' + wert + '" hat nicht die Form ' + regel.form);
      }
    });
  }

  // Die Fehler, mit denen die App nicht rechnen kann, als Texte.
  function schwereFehler(rezept) {
    return pruefen(rezept).filter(function (m) { return m.schwer; })
                          .map(function (m) { return m.text; });
  }

  global.RezeptSchema = {
    pruefen: pruefen,
    schwereFehler: schwereFehler,
    FELDER: { rezept: REZEPT, quelle: QUELLE, zutat: ZUTAT, schritt: SCHRITT }
  };
})(typeof window !== "undefined" ? window : globalThis);
