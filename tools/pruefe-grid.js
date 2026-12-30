#!/usr/bin/env node
// pruefe-grid.js — Headless-Pruefung der Layout-Berechnung aus js/grid.js.
//
//   node tools/pruefe-grid.js
//
// Prueft Zeilenreihenfolge, Bloecke/rowspans, die drei Edge Cases aus
// T-0002, die Formatierung und dass fehlerhafte Rezepte gemeldet statt
// geworfen werden. Deckt einen Teil von T-0011 ab; die vollstaendige
// Schema-Pruefung aller Dateien unter rezepte/ steht noch aus.
"use strict";
var fs = require("fs"), path = require("path");
var wurzel = path.resolve(__dirname, "..");

// Minimal-DOM anmelden, BEVOR die Browser-Module geladen werden (T-0044).
// Ohne das laedt kochmodus.js nur seinen headless-Teil und render.js gar
// nicht — und genau dort sass ein Fehler, den keine Zahlenpruefung
// findet. Siehe tools/dom-attrappe.js.
var DOM = require("./dom-attrappe.js");
DOM.anmelden();

// require statt eval (T-0050). Jedes Modul endet auf
// `(typeof window !== "undefined" ? window : globalThis)` bzw. `(window)`
// und setzt seine Globals selbst — require reicht also, und zwar aus zwei
// Gruenden, die beide in dieser Sitzung konkret wurden:
//
// 1. Stack-Traces nennen Datei und Zeile der QUELLE. Ein Syntaxfehler in
//    js/portionen.js meldete unter eval nur die eval-Stelle hier.
// 2. **eval teilt den Scope dieser Datei.** Beim Umbau fuer T-0049 habe
//    ich in js/grid.js `Z.vorstufenIds(...)` geschrieben — grid.js hat
//    aber gar kein `Z`. Unter eval lief es trotzdem gruen, weil das `Z`
//    aus DIESER Datei sichtbar war; im Browser waere es abgestuerzt.
//    Ein Pruefskript, das dem Produktionscode heimlich eigene Variablen
//    leiht, prueft nicht das, was ausgeliefert wird.
//
// Welche Module, in welcher Reihenfolge, sagt index.html (T-0077) — eine
// eigene Liste hier bliebe gruen, wenn dort ein Skript fehlt.
var seite = fs.readFileSync(path.join(wurzel, "index.html"), "utf8");
(seite.match(/src="js\/[a-z]+\.js/g) || []).forEach(function (s) {
  require("../" + s.slice('src="'.length));
});
var G = globalThis.RezeptGrid;
var P = globalThis.RezeptPortionen;
var K = globalThis.RezeptKochmodus;
var Z = globalThis.RezeptZeitmass;
var S = globalThis.RezeptStufenliste;
var R = globalThis.RezeptRender;
var A = globalThis.RezeptApp;
var M = globalThis.RezeptMerker;
var Schema = globalThis.RezeptSchema;

var fehler = 0;

// Vergleich ueber JSON. Ein DOM-Knoten darin ist ein Ring (Kind zeigt auf
// Eltern zeigt auf Kind) — JSON.stringify wirft daran, und zwar erst im
// FEHLERFALL. Ein Test, der bei Abweichung abstuerzt statt zu melden,
// nimmt einem genau die Meldung weg, fuer die er da ist; aufgefallen in
// der Negativprobe zu T-0060. Deshalb hier abgefangen: lieber eine
// grobe Beschreibung als kein Ergebnis.
function alsText(wert) {
  try {
    // JSON macht aus NaN, Infinity und undefined `null` oder laesst sie
    // weg — "ist NaN, soll null" waere damit gruen (T-0080).
    return JSON.stringify(wert, function (_, w) {
      if (w === undefined) return "<undefined>";
      return typeof w === "number" && !isFinite(w) ? "<" + w + ">" : w;
    });
  } catch (e) {
    return "<nicht serialisierbar: " + e.message + ">";
  }
}

function pruefe(name, ist, soll) {
  var a = alsText(ist), b = alsText(soll);
  var ok = a === b && a.indexOf("<nicht serialisierbar") !== 0;
  if (!ok) { fehler++; console.log("FAIL  " + name + "\n      ist:  " + a + "\n      soll: " + b); }
  else console.log("ok    " + name);
}

// --- 0. Schema zuerst (T-0077) ----------------------------------------
// Vor allem anderen: ein Rezept mit falschen Typen laesst sich nicht
// rechnen, und die Pruefungen darunter stuerzten daran ab, statt es zu
// nennen. Regeln in js/schema.js, dieselben wie in der App.
var rezeptOrdner = path.join(wurzel, "rezepte");
var testdatenOrdner = path.join(wurzel, "tools/testdaten");
var dateien = fs.readdirSync(rezeptOrdner).filter(function (d) { return d.endsWith(".json"); }).sort();
var testdaten = fs.readdirSync(testdatenOrdner).filter(function (d) { return d.endsWith(".json"); }).sort();
(function () {
  var schwer = 0;
  [[rezeptOrdner, dateien], [testdatenOrdner, testdaten]].forEach(function (paar) {
    paar[1].forEach(function (datei) {
      var texte;
      try {
        var maengel = Schema.pruefen(JSON.parse(fs.readFileSync(path.join(paar[0], datei), "utf8")));
        schwer += maengel.filter(function (m) { return m.schwer; }).length;
        texte = maengel.map(function (m) { return m.text; });
      } catch (e) {
        schwer++;
        texte = ["kein gueltiges JSON: " + e.message];
      }
      pruefe("Schema " + datei, texte, []);
    });
  });
  if (schwer) {
    console.log("\nABGEBROCHEN: mit " + schwer + " Schemafehler(n) laesst sich nicht rechnen — " +
                "erst die Datei reparieren, dann neu pruefen.");
    process.exit(1);
  }
})();

// Je Fehlerart ein beschaedigtes Rezept: [Name, Beschaedigung, erwartete
// Meldung, schwer]. Schwer heisst: die App zeigt es nicht an. Grundlage
// ist jedes Mal die heile Datei, damit genau EIN Mangel gemeldet wird.
[
  ["tags als Text", function (r) { r.tags = "schnell"; }, "tags ist nicht eine Liste von Texten", true],
  ["vorstufen als Text", function (r) { r.schritte[1].vorstufen = "s-teig"; },
    'Schritt "s-wasser": vorstufen ist nicht eine Liste von Texten', true],
  ["titel als Zahl", function (r) { r.titel = 5; }, "titel ist nicht ein Text", true],
  ["titel leer", function (r) { r.titel = " "; }, "titel ist leer", true],
  ["schritte fehlt", function (r) { delete r.schritte; }, "schritte fehlt", true],
  ["menge als Text", function (r) { r.zutaten[0].menge = "400"; },
    'Zutat "z-mehl": menge ist nicht eine Zahl', true],
  ["skalieren als Text", function (r) { r.zutaten[0].skalieren = "false"; },
    'Zutat "z-mehl": skalieren ist nicht true oder false', true],
  ["vorrat als Text (T-0091)", function (r) { r.zutaten[0].vorrat = "ja"; },
    'Zutat "z-mehl": vorrat ist nicht true oder false', true],
  ["einkaufen als Zahl (T-0091)", function (r) { r.zutaten[0].einkaufen = 0; },
    'Zutat "z-mehl": einkaufen ist nicht true oder false', true],
  ["portionen 0", function (r) { r.portionen = 0; }, "portionen ist nicht größer als 0", true],
  ["Tippfehler skaliern", function (r) { r.zutaten[0].skaliern = false; },
    'Zutat "z-mehl": unbekanntes Feld "skaliern"', false],
  ["Tippfehler im Rezept", function (r) { r.tag = []; }, 'unbekanntes Feld "tag"', false],
  ["zeit_gesamt_s fehlt", function (r) { delete r.zeit_gesamt_s; }, "zeit_gesamt_s fehlt", false],
  ["einheit fehlt", function (r) { delete r.zutaten[0].einheit; }, 'Zutat "z-mehl": einheit fehlt', false],
  ["quelle.url mit javascript:", function (r) { r.quelle = { url: "javascript:alert(1)" }; },
    'quelle: url "javascript:alert(1)" hat nicht die Form https://…', false],
  ["quelle mit unbekanntem Feld", function (r) { r.quelle = { link: "x" }; },
    'quelle: unbekanntes Feld "link"', false],
  ["Einheit mit Umlaut", function (r) { r.zutaten[0].einheit = "Stück"; },
    'Zutat "z-mehl": Einheit "Stück" steht nicht im Vokabular', false],
  ["Name mit Leerzeichen", function (r) { r.zutaten[0].name = "Mehl "; },
    'Zutat "z-mehl": name hat Leerzeichen am Rand', false],
  ["Vorstufe steht nicht davor", function (r) { r.schritte[0].vorstufen = ["s-wasser"]; },
    'Schritt "s-teig": Vorstufe "s-wasser" steht nicht davor', false],
  ["menge_bis nicht groesser", function (r) { r.zutaten[0].menge_bis = 400; },
    'Zutat "z-mehl": menge_bis ist nicht größer als menge', false]
].forEach(function (fall) {
  var r = JSON.parse(fs.readFileSync(path.join(rezeptOrdner, "spaetzle.json"), "utf8"));
  fall[1](r);
  pruefe("Schema meldet: " + fall[0], Schema.pruefen(r), [{ text: fall[2], schwer: fall[3] }]);
});
pruefe("Schema meldet: gar kein Rezept, ohne zu werfen",
  [null, 5, "x", []].map(function (w) { return Schema.schwereFehler(w).length; }), [1, 1, 1, 1]);

// Gleiches Produkt, gleicher Name (docs/konvertierung.md, Fallstrick 8):
// "Ei" neben "Eier" steht zweimal auf der Einkaufsliste. Verglichen wird
// ein grober Wortstamm — ohne Gross-/Kleinschreibung, Umlaute und
// Mehrzahlendung. Sind es wirklich zwei Produkte, gehoert das Paar in die
// Ausnahmen.
var NAMEN_AUSNAHMEN = [];
function namensVarianten(rezepte) {
  var jeStamm = new Map();
  rezepte.forEach(function (r) {
    r.zutaten.forEach(function (z) {
      var stamm = z.name.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .replace(/ß/g, "ss").replace(/(?:ern|er|en|e|n|s)$/, "");
      if (!jeStamm.has(stamm)) jeStamm.set(stamm, []);
      if (jeStamm.get(stamm).indexOf(z.name) === -1) jeStamm.get(stamm).push(z.name);
    });
  });
  return Array.from(jeStamm.values()).filter(function (namen) { return namen.length > 1; })
    .map(function (namen) { return namen.sort().join(" / "); })
    .filter(function (paar) { return NAMEN_AUSNAHMEN.indexOf(paar) === -1; });
}
pruefe("Zutatennamen: Varianten desselben Produkts fallen auf",
  namensVarianten([{ zutaten: [{ name: "Eier" }, { name: "Zwiebel" }, { name: "Butter" }, { name: "Apfel" }] },
                   { zutaten: [{ name: "Ei" }, { name: "Zwiebeln" }, { name: "Butter" }, { name: "Äpfel" },
                               { name: "Eigelb" }] }]),
  ["Ei / Eier", "Zwiebel / Zwiebeln", "Apfel / Äpfel"]);
pruefe("Zutatennamen: im Bestand heisst dasselbe Produkt gleich",
  namensVarianten(dateien.map(function (d) {
    return JSON.parse(fs.readFileSync(path.join(rezeptOrdner, d), "utf8"));
  })), []);

// --- 1. Beispielrezept ------------------------------------------------
var rezept = JSON.parse(fs.readFileSync(path.join(wurzel, "tools/testdaten/linsen-eintopf.json"), "utf8"));
var m = G.gridModellBauen(rezept);

pruefe("keine Probleme", m.probleme, []);
pruefe("15 Zeilen", m.zeilen.length, 15);
pruefe("Zeilenreihenfolge = Erstverwendung",
  m.zeilen.map(function (z) { return z.zutat.id; }),
  ["z-olivenoel","z-zwiebeln","z-knoblauch","z-karotten","z-sellerie","z-kartoffeln",
   "z-tomatenmark","z-linsen","z-bruehe","z-lorbeer","z-thymian",
   "z-essig","z-salz","z-pfeffer","z-petersilie"]);
pruefe("Bloecke (von,bis,hoehe)",
  m.spalten.map(function (s) { return [s.schritt.id, s.von, s.bis, s.hoehe]; }),
  [["s-anschwitzen",0,2,3],["s-wurzelgemuese",0,5,6],["s-tomatenmark",0,6,7],
   ["s-abloeschen",0,10,11],["s-koecheln",0,10,11],["s-abschmecken",0,14,15]]);
pruefe("Edge: koecheln hat 0 neue Zutaten",
  m.spalten.find(function (s) { return s.schritt.id === "s-koecheln"; }).neueZutaten, 0);
pruefe("Edge: koecheln erbt Hoehe der Vorstufe",
  m.spalten[4].hoehe, m.spalten[3].hoehe);

// Tabellen-Integritaet: Bloecke muessen im Zeilenbereich liegen, die
// Hoehe muss zum Bereich passen, und die rowspan-Zelle aus render.js
// darf genau die Zeilen von..bis abdecken — nicht mehr, nicht weniger.
var integritaet = [];
m.spalten.forEach(function (s) {
  if (s.von < 0 || s.bis >= m.zeilen.length) integritaet.push(s.schritt.id + ": Block ausserhalb der Zeilen");
  if (s.hoehe !== s.bis - s.von + 1) integritaet.push(s.schritt.id + ": hoehe passt nicht zu von/bis");
  var abgedeckt = [];
  for (var r = 0; r < m.zeilen.length; r++) {
    if (s.von === r) abgedeckt.push(r);                       // eigene Zelle (rowspan)
    else if (r > s.von && r <= s.bis) abgedeckt.push(r);      // von ihr verdeckt
  }
  if (abgedeckt.length !== s.hoehe) integritaet.push(s.schritt.id + ": rowspan deckt " + abgedeckt.length + " statt " + s.hoehe + " Zeilen");
});
pruefe("Tabellen-Integritaet (rowspan deckt genau den Block)", integritaet, []);

// --- 2. Edge Cases der Formatierung -----------------------------------
pruefe("Dauer 45 Sek", G.dauerFormatieren(45), "45 Sek");
pruefe("Dauer 2100 s", G.dauerFormatieren(2100), "35 Min");
pruefe("Dauer 3900 s", G.dauerFormatieren(3900), "1 Std 5 Min");
pruefe("Dauer 3600 s", G.dauerFormatieren(3600), "1 Std");
pruefe("Dauer null = leer", G.dauerFormatieren(null), "");
pruefe("Menge ohne Wert", P.mengeFormatieren({menge:null,einheit:null}, 1), "");
pruefe("Menge 1,5 TL wird zum Bruch", P.mengeFormatieren({menge:1.5,einheit:"TL"}, 1), "1½ TL");
pruefe("Stueck steht mit Umlaut auf dem Bildschirm (T-0077)",
  P.mengeFormatieren({menge:2,einheit:"Stueck"}, 1), "2 Stück");
pruefe("Menge Spanne", P.mengeFormatieren({menge:1,menge_bis:2,einheit:"EL"}, 1), "1–2 EL");

// --- 2b. Rundungsregeln aus T-0003 ------------------------------------
pruefe("g/ml ab 10 ganzzahlig", P.dezimalRunden(133.333), 133);
pruefe("g/ml unter 10 eine Nachkommastelle", P.dezimalRunden(9.44), 9.4);
pruefe("g/ml Grenzfall 10", P.dezimalRunden(10), 10);
pruefe("g/ml rundet ueber die Grenze", P.dezimalRunden(9.96), 10);
// Grosse Einheiten: eine Nachkommastelle waere hier 100 ml bzw. 100 g
// (T-0058). Aus 0,75 l wurde "0,8 l" — fuenfzig Milliliter daneben.
pruefe("kg/l bekommen zwei Nachkommastellen", P.dezimalRunden(0.75, "l"), 0.75);
pruefe("kg/l: auch beim Gewicht", P.dezimalRunden(1.25, "kg"), 1.25);
pruefe("kg/l/T-0083: ab 10 eine Stelle, ab 100 keine",
  [P.dezimalRunden(12.5, "l"), P.dezimalRunden(10.44, "kg"), P.dezimalRunden(120.4, "kg")], [12.5, 10.4, 120]);
pruefe("Menge/T-0083: Kleinstmengen fallen nicht auf 0, eine echte Null schon",
  [P.dezimalRunden(0.04, "g"), P.dezimalRunden(0.004, "kg"), P.dezimalRunden(0, "g")], [0.1, 0.01, 0]);
pruefe("Menge/T-0083: zusammengefallene Spannen stehen als eine Zahl da",
  [P.mengeFormatieren({ menge: 21, menge_bis: 22, einheit: "g" }, 0.5),
   P.mengeFormatieren({ menge: 0.2, menge_bis: 0.25, einheit: "TL" }, 1),
   P.mengeFormatieren({ menge: 21, menge_bis: 24, einheit: "g" }, 0.5)], ["11 g", "¼ TL", "11–12 g"]);
pruefe("Menge/T-0083: Mehrzahl nach der angezeigten Zahl, bei Spannen nach der oberen",
  [[8, "Stiel"], [1, "Stiel"], [0.5, "Stiel"], [1.05, "Prise"], [1.5, "Prise"], [3, "Blatt"], [2, "EL"], [2, "Bund"], [2, "Stueck"]]
    .map(function (x) { return P.mengeFormatieren({ menge: x[0], einheit: x[1] }, 1); })
    .concat(P.mengeFormatieren({ menge: 1, menge_bis: 2, einheit: "Zehe" }, 1)),
  ["8 Stiele", "1 Stiel", "½ Stiel", "1 Prise", "1½ Prisen", "3 Blätter", "2 EL", "2 Bund", "2 Stück", "1–2 Zehen"]);
pruefe("g/ml bleiben bei einer Nachkommastelle", P.dezimalRunden(0.75, "g"), 0.8);
pruefe("ohne Einheit gilt weiter die g/ml-Regel", P.dezimalRunden(0.75), 0.8);
pruefe("Einheiten-Groessenklasse",
  [P.istGrosseEinheit("l"), P.istGrosseEinheit("kg"),
   P.istGrosseEinheit("ml"), P.istGrosseEinheit("g")],
  [true, true, false, false]);
// Und am Anzeigetext, nicht nur an der Rechnung — dort sieht es der Leser.
pruefe("kg/l: der angezeigte Text stimmt",
  [P.mengeFormatieren({ menge: 1.5, einheit: "l" }, 0.5),
   P.mengeFormatieren({ menge: 2.5, einheit: "kg" }, 0.5)],
  ["0,75 l", "1,25 kg"]);

pruefe("Bruch 1,5", P.bruchFormatieren(1.5), "1½");
pruefe("Bruch 0,75", P.bruchFormatieren(0.75), "¾");
pruefe("Bruch 2,25", P.bruchFormatieren(2.25), "2¼");
pruefe("Bruch 1,333", P.bruchFormatieren(4/3), "1⅓");
pruefe("Bruch ganze Zahl bleibt ganz", P.bruchFormatieren(3), "3");
pruefe("Bruch rundet 0,9 auf 1 auf", P.bruchFormatieren(0.9), "1");
pruefe("Bruch faellt nicht auf 0", P.bruchFormatieren(0.1), "¼");
pruefe("Bruch 0 bleibt 0", P.bruchFormatieren(0), "0");
pruefe("Einheiten-Klassifikation", [P.istBruchEinheit("EL"), P.istBruchEinheit("Zehe"), P.istBruchEinheit("g"), P.istBruchEinheit("ml")], [true, true, false, false]);
pruefe("Portionsoptionen zu Basis 4", P.portionsOptionen(4), [2,4,6,8]);
pruefe("Portionsoptionen zu Basis 6", P.portionsOptionen(6), [3,6,9,12]);
pruefe("Portionsoptionen zu Basis 3 (keine halben)", P.portionsOptionen(3), [3,6]);
pruefe("Portionsoptionen zu Basis 1", P.portionsOptionen(1), [1,2]);

// --- 2c. Skalierung am echten Rezept ----------------------------------
function menge(id, portionen) {
  var z = rezept.zutaten.find(function (x) { return x.id === id; });
  return P.mengeFormatieren(z, portionen / rezept.portionen);
}
pruefe("2 Portionen: Gewicht halbiert", menge("z-zwiebeln", 2), "100 g");
pruefe("2 Portionen: Volumen halbiert", menge("z-bruehe", 2), "600 ml");
pruefe("2 Portionen: TL als Bruch", menge("z-salz", 2), "¾ TL");
pruefe("2 Portionen: Stueck-Einheit als Bruch", menge("z-thymian", 2), "1½ Stiele");
pruefe("2 Portionen: Spanne skaliert mit", menge("z-essig", 2), "½–1 EL");
pruefe("6 Portionen: TL als Bruch", menge("z-salz", 6), "2¼ TL");
pruefe("6 Portionen: Volumen", menge("z-bruehe", 6), "1800 ml");
pruefe("6 Portionen: Spanne", menge("z-essig", 6), "1½–3 EL");
pruefe("8 Portionen: glatte Zehen", menge("z-knoblauch", 8), "4 Zehen");
pruefe("skalieren:false bleibt fix (2)", menge("z-lorbeer", 2), "2 Blätter");
pruefe("skalieren:false bleibt fix (8)", menge("z-lorbeer", 8), "2 Blätter");
pruefe("mengenlose Zutat bleibt leer", menge("z-pfeffer", 8), "");

// Keine Zutat darf bei irgendeiner Portionszahl NaN/undefined liefern.
var schrott = [];
P.portionsOptionen(rezept.portionen).forEach(function (p) {
  rezept.zutaten.forEach(function (z) {
    var t = P.mengeFormatieren(z, p / rezept.portionen);
    if (typeof t !== "string" || t.indexOf("NaN") > -1 || t.indexOf("undefined") > -1) {
      schrott.push(p + " Portionen / " + z.id + " -> " + t);
    }
  });
});
pruefe("alle Zutaten bei allen Portionszahlen sauber", schrott, []);

// --- 2d. Kochmodus (T-0004), DOM-freier Teil --------------------------
var stufen = K.kochSchritteBauen(m);
pruefe("Kochmodus: eine Stufe je Schritt", stufen.length, 6);
pruefe("Kochmodus: neue Zutaten je Stufe",
  stufen.map(function (s) { return s.eigeneZeilen.length; }),
  [3, 3, 1, 4, 0, 4]);
pruefe("Kochmodus: Stufe 1 hebt genau ihre Zeilen hervor",
  stufen[0].eigeneZeilen, [0, 1, 2]);
pruefe("Kochmodus: Stufe 4 hebt nur die neuen hervor, nicht den ganzen Block",
  [stufen[3].eigeneZeilen, stufen[3].imTopfZeilen],
  [[7, 8, 9, 10], [0, 1, 2, 3, 4, 5, 6]]);
// Der Schritt ohne neue Zutaten: nichts hervorzuheben, alles ist im Topf.
pruefe("Kochmodus: Stufe ohne neue Zutaten",
  [stufen[4].eigeneZeilen.length, stufen[4].imTopfZeilen.length], [0, 11]);
// Letzte Stufe: neue Zutaten + alles davor, zusammen die vollen 15 Zeilen.
pruefe("Kochmodus: letzte Stufe deckt alle Zeilen ab",
  stufen[5].eigeneZeilen.length + stufen[5].imTopfZeilen.length, 15);
// Keine Zeile darf gleichzeitig "neu" und "im Topf" sein.
var doppelt = stufen.filter(function (s) {
  return s.eigeneZeilen.some(function (r) { return s.imTopfZeilen.indexOf(r) > -1; });
});
pruefe("Kochmodus: neu und im-Topf ueberschneiden sich nie", doppelt.length, 0);

pruefe("Uhr 35 Min", K.zeitFormatieren(2100), "35:00");
pruefe("Uhr 6 Min", K.zeitFormatieren(360), "6:00");
pruefe("Uhr unter einer Minute", K.zeitFormatieren(45), "0:45");
pruefe("Uhr ueber einer Stunde", K.zeitFormatieren(3900), "1:05:00");
pruefe("Uhr bei 0", K.zeitFormatieren(0), "0:00");
pruefe("Uhr wird nicht negativ", K.zeitFormatieren(-5), "0:00");

// --- 2c2. Countdown haengt an der Wanduhr (T-0045) --------------------
// Bis T-0045 zaehlte der Timer Ticks. Im gedrosselten Hintergrund-Tab
// feuert setInterval nur noch etwa einmal pro Minute — die Uhr blieb
// dann fast stehen, waehrend das Essen im Topf weiterlief. Gemessen am
// echten Modul: nach 400 s Wanduhr auf einer 360-s-Stufe standen noch
// 5:54 auf der Uhr. Deshalb wird hier nicht der Quelltext geprueft,
// sondern die Rechnung mit gestellter Uhr durchgespielt.
var jetzt = 1000000000000;
function uhrStellen() { return jetzt; }
function warten(sekunden) { jetzt += sekunden * 1000; }

var cd = K.countdownBauen(uhrStellen);
cd.setzen(60);
pruefe("Countdown: gesetzt, steht", [cd.stand(), cd.laeuft()], [60, false]);
cd.starten();
warten(10);
pruefe("Countdown: nach 10 s laeuft er und zeigt 50", [cd.stand(), cd.laeuft()], [50, true]);

// Der Kern des Befunds: KEIN Tick dazwischen, nur Wanduhr.
warten(70);
pruefe("Countdown: 80 s auf 60-s-Stufe ohne Tick -> abgelaufen",
  [cd.stand(), cd.laeuft()], [0, false]);

// Pause haelt die Zeit an, auch wenn die Wanduhr weiterlaeuft.
var cd2 = K.countdownBauen(uhrStellen);
cd2.setzen(300);
cd2.starten();
warten(120);
cd2.pausieren();
warten(600);
pruefe("Countdown: Pause haelt an, Wanduhr laeuft weiter",
  [cd2.stand(), cd2.laeuft()], [180, false]);
cd2.starten();
warten(60);
pruefe("Countdown: nach Pause laeuft er ab dem gehaltenen Rest weiter",
  cd2.stand(), 120);

// Abgelaufen + Start = wieder von vorn (Knopf "Neu").
var cd3 = K.countdownBauen(uhrStellen);
cd3.setzen(45);
cd3.starten();
warten(200);
pruefe("Countdown: abgelaufen", cd3.stand(), 0);
cd3.starten();
pruefe("Countdown: Neustart nach Ablauf beginnt bei der vollen Dauer", cd3.stand(), 45);

// Stufe ohne Zeit bleibt ohne Zeit, egal was gedrueckt wird.
var cd4 = K.countdownBauen(uhrStellen);
cd4.setzen(null);
cd4.starten();
warten(500);
pruefe("Countdown: Stufe ohne dauer_s hat keine Uhr",
  [cd4.stand(), cd4.laeuft()], [null, false]);

// --- 2d2. Spaltenzuordnung (T-0030) -----------------------------------
// Stufen teilen sich eine Spalte, wenn ihre Zeilenbloecke sich nicht
// ueberschneiden — so stehen parallele Straenge nebeneinander.
function spaltenPruefen(name, rezept, erwarteteSpalten) {
  var m = G.gridModellBauen(rezept);
  var maengel = [];

  if (m.spaltenAnzahl !== erwarteteSpalten) {
    maengel.push(m.spaltenAnzahl + " Spalten statt " + erwarteteSpalten);
  }

  var nachId = {};
  m.spalten.forEach(function (s) { nachId[s.schritt.id] = s; });

  m.spalten.forEach(function (s) {
    // Eine Stufe steht rechts von allen ihren Vorstufen.
    (s.vorstufen || []).forEach(function (vid) {
      var vor = nachId[vid];
      if (vor && vor.spalte >= s.spalte) {
        maengel.push(s.schritt.id + " steht nicht rechts von " + vid);
      }
    });
    // In derselben Spalte darf sich kein Zeilenblock ueberschneiden.
    m.spalten.forEach(function (t) {
      if (t === s || t.spalte !== s.spalte) return;
      if (!(s.bis < t.von || s.von > t.bis)) {
        maengel.push(s.schritt.id + " und " + t.schritt.id + " ueberschneiden sich in Spalte " + s.spalte);
      }
    });
  });

  pruefe("Spalten " + name, maengel, []);
}

// Lineare Rezepte: jede Stufe behaelt ihre eigene Spalte.
spaltenPruefen("linear (Linsen-Eintopf)", rezept, 6);
// Paralleler Strang: die Fuellung steht neben der RUHEZEIT, nicht neben
// dem Kneten (T-0032). Beides mit den Haenden gleichzeitig geht nicht.
var maultaschen = JSON.parse(fs.readFileSync(path.join(wurzel, "rezepte/maultaschen.json"), "utf8"));
spaltenPruefen("parallel (Maultaschen)", maultaschen, 4);
pruefe("Maultaschen: Fuellung steht neben der Ruhezeit, nicht neben dem Kneten",
  (function () {
    var m = G.gridModellBauen(maultaschen);
    function sp(id) { return m.spalten.find(function (s) { return s.schritt.id === id; }); }
    return [sp("s-teig").spalte, sp("s-teig-ruhen").spalte, sp("s-fuellung").spalte];
  })(), [0, 1, 1]);
pruefe("Maultaschen: Startzeiten im Modell folgen dem Einpersonen-Plan",
  (function () {
    var m = G.gridModellBauen(maultaschen);
    return m.spalten.map(function (s) { return s.start; });
  })(), [0, 600, 600, 2400, 3600]);
// Der eigentliche Befund: keine zwei beaufsichtigten Stufen zur gleichen
// Zeit. Genau das war vorher im Bild — 15 Min Fuellung neben 10 Min
// Kneten. Gilt fuer jedes Rezept, nicht nur fuer die Maultaschen.
function haendePruefen(name, rezept) {
  var m = G.gridModellBauen(rezept);
  var maengel = [];
  m.spalten.forEach(function (a, i) {
    if (a.schritt.unbeaufsichtigt) return;
    m.spalten.forEach(function (b, j) {
      if (j <= i || b.schritt.unbeaufsichtigt) return;
      if (a.start < b.ende && b.start < a.ende) {
        maengel.push(a.schritt.id + " und " + b.schritt.id + " brauchen gleichzeitig die Haende");
      }
    });
  });
  pruefe("Zwei Haende " + name, maengel, []);
}
haendePruefen("(Maultaschen)", maultaschen);
haendePruefen("(Linsen-Eintopf)", rezept);

// Isomorphie-Check zu T-0032: der Kochmodus laeuft die Stufen in der
// Reihenfolge des JSON durch und kennt den Zeitplan nicht. Solange die
// Startzeiten in dieser Reihenfolge nicht zurueckspringen, ist das
// dieselbe Reihenfolge. Ein paralleler Strang, der im JSON zu frueh
// steht, wuerde den Kochmodus sonst still in die falsche Folge schicken.
function kochfolgePruefen(name, rezept) {
  var m = G.gridModellBauen(rezept);
  var maengel = [];
  m.spalten.forEach(function (s, i) {
    if (i > 0 && s.start < m.spalten[i - 1].start) {
      maengel.push(s.schritt.id + " beginnt vor " + m.spalten[i - 1].schritt.id +
                   ", steht im JSON aber dahinter (Plan: Minute " + s.start / 60 + " vor " +
                   m.spalten[i - 1].start / 60 + "; tools/plan.js zeigt den ganzen Plan)");
    }
  });
  pruefe("Kochmodus-Reihenfolge " + name, maengel, []);
}
kochfolgePruefen("(Maultaschen)", maultaschen);

// --- 2e. Zeitmass (T-0020) --------------------------------------------
// Die Spaltenbreiten sind Prozentwerte an der Mindestbreite. Drei
// Eigenschaften muessen fuer JEDES Rezept gelten, sonst ist entweder eine
// Stufe unlesbar schmal oder eine dominiert die Tabelle.
function zeitmassPruefen(name, dauern) {
  var n = dauern.length;
  var breite = Z.noetigeBreite(n);
  var b = Z.spaltenbreiten(dauern, breite);
  var px = b.stufen.map(function (a) { return a * breite; });
  var maengel = [];

  var summe = b.stufen.reduce(function (a, x) { return a + x; }, 0);
  var soll = 1 - Z.ZUTATEN[0] - Z.ZUTATEN[1];
  if (Math.abs(summe - soll) > 0.001) maengel.push("Summe " + summe.toFixed(4) + " statt " + soll);

  // T-0039: auf schmalen Schirmen pinnt stil.css die Zutatenspalten auf
  // feste Pixel, und der Browser holt sich den Platz bei den
  // Prozentspalten. Die Mindestbreite muss das aushalten — sonst
  // rutschen die Stufen unter MIN_PX und die Titel werden unlesbar.
  var nachPinnen = (breite - Z.ZUTATEN_MIN_PX[0] - Z.ZUTATEN_MIN_PX[1]) / n;
  if (nachPinnen < Z.MIN_PX - 0.5) {
    maengel.push("nach dem Pinnen der Zutatenspalten nur " + nachPinnen.toFixed(1)
                 + " px je Stufe, noetig " + Z.MIN_PX);
  }

  var schmalste = Math.min.apply(null, px);
  if (schmalste < Z.MIN_PX - 0.5) maengel.push("schmalste Spalte " + schmalste.toFixed(1) + " px < " + Z.MIN_PX);

  // Der wirksame Deckel ist nie schaerfer als der Gleichanteil: bei drei
  // Spalten sind 26 % je Spalte unvermeidlich, bei einer sind es 78 %.
  var wirksamerDeckel = Math.max(Z.DECKEL, soll / n);
  var breiteste = Math.max.apply(null, b.stufen);
  if (breiteste > wirksamerDeckel + 0.001) {
    maengel.push("breiteste Spalte " + (breiteste * 100).toFixed(1) + " % > Deckel " + (wirksamerDeckel * 100).toFixed(1) + " %");
  }

  // Laengere Dauer darf nie zu einer schmaleren Spalte fuehren.
  for (var i = 0; i < n; i++) {
    for (var j = 0; j < n; j++) {
      if ((dauern[i] || 0) > (dauern[j] || 0) && px[i] < px[j] - 0.5) {
        maengel.push("Stufe " + i + " dauert laenger als " + j + ", ist aber schmaler");
      }
    }
  }
  pruefe("Zeitmass " + name, maengel, []);
}

zeitmassPruefen("Linsen-Eintopf", [360, 300, 60, 180, 2100, null]);
zeitmassPruefen("Pfannkuchen", [900, 600, 3600, 1800, 1200, null]);
zeitmassPruefen("Maultaschen", [600, 1800, 900, 1200, 900]);
zeitmassPruefen("alle ohne Dauer", [null, null, null]);
zeitmassPruefen("eine Stufe", [600]);
zeitmassPruefen("zwoelf Stufen", [60,60,60,60,60,60,60,60,60,60,60,3600]);

// Lineare Kette: Startzeiten kumulieren wie bisher.
pruefe("Zeitmass: Startzeiten kumulieren (linear)",
  Z.startzeiten([360, 300, 60, 180, 2100, null]), [0, 360, 660, 720, 900, 3000]);
// Paralleler Strang: Stufe 2 hat keine Vorstufen und beginnt bei null,
// waehrend Stufe 1 noch laeuft. Genau der Maultaschen-Fall.
pruefe("Zeitmass: paralleler Strang beginnt bei null",
  Z.startzeiten([600, 1800, 900, 1200, 900], [[], [0], [], [1, 2], [3]]),
  [0, 600, 0, 2400, 3600]);
pruefe("Zeitmass: Gesamtdauer ist der kritische Pfad, nicht die Summe",
  Z.gesamtdauer([600, 1800, 900, 1200, 900], [[], [0], [], [1, 2], [3]]), 4500);
pruefe("Zeitmass: bei linearer Kette ist beides gleich",
  Z.gesamtdauer([360, 300, 60, 180, 2100]), 3000);

// --- Freie Zeit (T-0028) ---------------------------------------------
// Nicht die Summe der unbeaufsichtigten Stufen: waehrend der Teig ruht,
// wird die Fuellung gemischt. Frei bleibt Gesamtdauer minus Arbeit.
var mtDauern = [600, 1800, 900, 1200, 900];
var mtUnbeauf = [false, true, false, false, false];
var mtVor = [[], [0], [], [1, 2], [3]];
pruefe("Freie Zeit: Maultaschen 15 statt 30 Min",
  Z.freieZeit(mtDauern, mtVor, mtUnbeauf), 900);
pruefe("Freie Zeit: Summe der unbeaufsichtigten waere 30 Min gewesen",
  mtDauern.reduce(function (a, d, i) { return a + (mtUnbeauf[i] ? d : 0); }, 0), 1800);
pruefe("Freie Zeit: Arbeit ist die Summe der beaufsichtigten Stufen",
  Z.arbeitszeit(mtDauern, mtUnbeauf), 3600);
// Laengere Parallelarbeit als Ruhezeit: nichts frei, und es dauert laenger.
var langDauern = [600, 1800, 2700, 1200, 900];
pruefe("Freie Zeit: zu lange Parallelarbeit laesst nichts frei",
  Z.freieZeit(langDauern, mtVor, mtUnbeauf), 0);
pruefe("Freie Zeit: dann waechst die Gesamtdauer ueber den kritischen Pfad",
  [Z.gesamtdauer(langDauern, mtVor), Z.realeGesamtdauer(langDauern, mtVor, mtUnbeauf)],
  [4800, 5400]);
pruefe("Freie Zeit: und das wird als 'braucht zwei Haende' gemeldet",
  [Z.braucht2Haende(mtDauern, mtVor, mtUnbeauf), Z.braucht2Haende(langDauern, mtVor, mtUnbeauf)],
  [false, true]);

// --- Einpersonen-Plan (T-0032) ---------------------------------------
// Der Plan serialisiert, was die Haende braucht. Bei den Maultaschen
// heisst das: die Fuellung faellt in die Ruhezeit, nicht auf das Kneten.
pruefe("Plan: Fuellung beginnt erst nach dem Kneten",
  Z.plan(mtDauern, mtVor, mtUnbeauf).starts, [0, 600, 600, 2400, 3600]);
pruefe("Plan: die Ruhezeit belegt die Haende nicht und startet sofort",
  Z.plan(mtDauern, mtVor, mtUnbeauf).enden, [600, 2400, 1500, 3600, 4500]);
pruefe("Plan: Gesamtdauer bleibt der kritische Pfad, wenn die Arbeit hineinpasst",
  Z.plan(mtDauern, mtVor, mtUnbeauf).gesamt, Z.gesamtdauer(mtDauern, mtVor));
// Ohne die Reihenfolge-Heuristik waere die lange Fuellung zuerst dran
// und wuerde das Ruhen um 45 Minuten verschieben — 7200 statt 5400.
pruefe("Plan: die Stufe mit dem laengsten Rest kommt zuerst dran",
  Z.plan(langDauern, mtVor, mtUnbeauf).starts, [0, 600, 600, 3300, 4500]);

// --- Der Planer laesst die Haende nicht leer (T-0054) -----------------
// Zwei Regeln, jede mit eigenem Fall — sonst deckt ein Test beide ab und
// die Negativprobe bleibt gruen, wenn man eine davon ausbaut.
//
// Regel 1 (Zeit): dran ist, was am fruehesten anfangen kann. Bis T-0054
// entschied der Restpfad allein; die Stufe hinter der Ruhezeit gewann,
// `handFrei` sprang mit ihr ans Ende der Ruhezeit, und die unabhaengige
// Arbeit kam erst danach.
var wartDauern = [600, 3600, 600, 600];        // Arbeit, Ruhe, Arbeit, freie Arbeit
var wartVor = [[], [0], [1], []];
var wartUnbeauf = [false, true, false, false];
pruefe("Plan: die bereite Stufe kommt vor der, die auf eine Ruhezeit wartet",
  Z.plan(wartDauern, wartVor, wartUnbeauf).starts, [0, 600, 4200, 600]);
pruefe("Plan: dadurch keine Leerzeit — 80 statt 90 Minuten",
  Z.realeGesamtdauer(wartDauern, wartVor, wartUnbeauf), 4800);
// Und die Folge, die der Leser sieht: keine falsche Warnung im Kopf. Der
// Plan trifft hier den kritischen Pfad, zu zweit ginge es nicht schneller.
pruefe("Plan: kein falsches 'braucht zwei Haende'",
  [Z.braucht2Haende(wartDauern, wartVor, wartUnbeauf),
   Z.gesamtdauer(wartDauern, wartVor)], [false, 4800]);

// Regel 2 (Restpfad): bei GLEICHEM fruehesten Start entscheidet weiter,
// hinter wem am meisten haengt. Das ist die Maultaschen-Logik in klein —
// zuerst das, hinter dem eine Ruhezeit haengt, denn die laeuft dann
// waehrend der uebrigen Arbeit.
//
// Der Fall ist bewusst so gebaut, dass die Reihenfolge im Feld NICHT
// die richtige Antwort ist: Stufe 1 traegt die Kette, Stufe 0 nicht.
// Ohne die Regel gewinnt der erste Treffer, und die Ruhezeit beginnt
// erst nach aller Arbeit — 70 statt 60 Minuten. (Ein Rezept mit dieser
// Reihenfolge wuerde die JSON-Reihenfolgepruefung weiter unten melden;
// hier steht der Planer allein auf dem Pruefstand.)
var kettenDauern = [600, 600, 3000];
var kettenVor = [[], [], [1]];
var kettenUnbeauf = [false, false, true];
pruefe("Plan: bei gleichem Start kommt der laengste Restpfad zuerst",
  Z.plan(kettenDauern, kettenVor, kettenUnbeauf).starts, [600, 0, 600]);
pruefe("Plan: und die Ruhezeit laeuft dadurch waehrend der uebrigen Arbeit",
  Z.realeGesamtdauer(kettenDauern, kettenVor, kettenUnbeauf), 3600);

// Lineare Rezepte: der Plan aendert nichts, es gab nie eine Ueberlappung.
pruefe("Plan: lineare Kette bleibt die alte Kumulation",
  Z.plan([360, 300, 60, 180, 2100, null], null, null).starts,
  Z.startzeiten([360, 300, 60, 180, 2100, null]));
// Erzwungener Leerlauf: zwei Ruhezeiten, an denen je eine Arbeit haengt.
// max(kritischer Pfad, Arbeit) waere 100 Min — der Plan sieht die 50 Min
// Leerlauf, in denen man auf die zweite Ruhezeit wartet.
var leerDauern = [3000, 3000, 3000, 3000];
var leerVor = [[], [0], [], [2]];
var leerUnbeauf = [true, false, true, false];
pruefe("Plan: erzwungener Leerlauf zaehlt zur Gesamtdauer",
  [Z.gesamtdauer(leerDauern, leerVor),
   Z.arbeitszeit(leerDauern, leerUnbeauf),
   Z.realeGesamtdauer(leerDauern, leerVor, leerUnbeauf)],
  [6000, 6000, 9000]);

// Lineare Rezepte: freie Zeit bleibt die Summe der unbeaufsichtigten.
var pkDauern = [900, 600, 3600, 1800, 1200, 0];
var pkUnbeauf = [true, false, true, true, false, false];
pruefe("Freie Zeit: bei linearem Rezept unveraendert",
  Z.freieZeit(pkDauern, null, pkUnbeauf),
  pkDauern.reduce(function (a, d, i) { return a + (pkUnbeauf[i] ? d : 0); }, 0));
// Eine Stufe ohne Dauer bekommt nie WENIGER als die Untergrenze. Mehr
// darf sie bekommen: der Ueberschuss einer gedeckelten Nachbarstufe muss
// irgendwohin, sonst verliert die Tabelle Breite.
pruefe("Zeitmass: Stufe ohne Dauer faellt nicht unter die Untergrenze",
  Math.round(Z.spaltenbreiten([2100, null], Z.noetigeBreite(2)).stufen[1] * Z.noetigeBreite(2)) >= Z.MIN_PX, true);
// Und sie ist nie breiter als eine Stufe, die tatsaechlich Zeit braucht.
pruefe("Zeitmass: Stufe ohne Dauer ueberholt keine mit Dauer",
  (function () {
    var b = Z.spaltenbreiten([2100, 600, null], Z.noetigeBreite(3));
    return b.stufen[2] <= b.stufen[1] + 0.001 && b.stufen[1] <= b.stufen[0] + 0.001;
  })(), true);
// Mindestbreite waechst mit der Stufenzahl — sonst scrollt nichts.
pruefe("Zeitmass: Mindestbreite steigt mit der Stufenzahl",
  [Z.noetigeBreite(3) < Z.noetigeBreite(6), Z.noetigeBreite(6) < Z.noetigeBreite(12)], [true, true]);

// Ohne Dauer beginnt eine Stufe zeitgleich mit ihrer Vorstufe. Sie darf
// trotzdem nicht in deren Spalte landen — beide laegen uebereinander. Eine
// Stufe mit fremden Zeilen darf es (T-0085).
pruefe("Spalten: zeitgleich beginnende Stufen teilen die Spalte nur ohne gemeinsame Zeilen",
  G.gridModellBauen({ id: "r", titel: "r", portionen: 1,
    zutaten: ["a", "b", "c"].map(function (z) { return { id: z, name: z, menge: 1, einheit: "g" }; }),
    schritte: [
      { id: "s1", titel: "1", zutaten: ["a"], vorstufen: [], dauer_s: null, anweisung: "x" },
      { id: "s2", titel: "2", zutaten: ["b"], vorstufen: ["s1"], dauer_s: 600, unbeaufsichtigt: true, anweisung: "x" },
      { id: "s3", titel: "3", zutaten: ["c"], vorstufen: [], dauer_s: 300, anweisung: "x" }
    ] }).spalten.map(function (s) { return [s.schritt.id, s.start, s.spalte]; }),
  [["s1", 0, 0], ["s2", 0, 1], ["s3", 0, 0]]);

// --- Untergrenze der Zutatenspalten (T-0039) --------------------------
// Der Fehler war, dass es sie nur fuer die Stufenspalten gab. Anteile
// sind geraeteblind: 6 % von 493 px sind 30, "400 g" braucht 48.
pruefe("Zutaten: Untergrenze plus MIN_PX je Stufe passen in die Tabelle",
  [2, 3, 4, 6, 12].map(function (n) {
    return Z.noetigeBreite(n) >= n * Z.MIN_PX + Z.ZUTATEN_MIN_PX[0] + Z.ZUTATEN_MIN_PX[1];
  }), [true, true, true, true, true]);
// Und die Untergrenze darf das breite Bild nicht anfassen: ab vier
// Stufen — alles, was der Bestand hat — bleibt die Mindestbreite exakt
// die von vor T-0039. Sonst verschieben sich die Stufenbreiten, und
// genau das soll die CSS-Loesung vermeiden.
pruefe("Zutaten: Mindestbreite ab vier Stufen unveraendert",
  [4, 5, 6, 12].map(function (n) {
    var alt = Math.ceil((n * Z.MIN_PX) / ((1 - Z.ZUTATEN[0] - Z.ZUTATEN[1]) * 0.75));
    return Z.noetigeBreite(n) === alt;
  }), [true, true, true, true]);
// Die Untergrenze darf die Tabelle nicht aufblaehen: ueber den Anteil
// gefordert (56 px muessen 6 % sein) kaeme sie schon bei drei Stufen auf
// 934 px statt 448 — dreimal so viel Querscrollen wie noetig.
pruefe("Zutaten: Untergrenze blaeht die Tabelle nicht auf",
  Z.noetigeBreite(3) < Z.ZUTATEN_MIN_PX[0] / Z.ZUTATEN[0], true);
// Auf breiten Schirmen zaehlt wieder der Anteil, nicht die Pixelgrenze.
// Genau diese Umschaltung macht das CSS-max() in render.js.
pruefe("Zutaten: Anteil schlaegt die Pixelgrenze, sobald Platz da ist",
  [1400 * Z.ZUTATEN[0] > Z.ZUTATEN_MIN_PX[0],
   1400 * Z.ZUTATEN[1] > Z.ZUTATEN_MIN_PX[1]], [true, true]);
// Und die laengste Menge im Bestand muss hineinpassen. Gemessen wurden
// 48 px fuer "400 g" bei 13 px Schrift; die Grenze hat Luft fuer Polster.
pruefe("Zutaten: Untergrenze deckt die gemessene Textbreite",
  [Z.ZUTATEN_MIN_PX[0] >= 48, Z.ZUTATEN_MIN_PX[1] >= 91], [true, true]);

// --- 2f. Einkaufsliste (T-0026) ---------------------------------------
var EK = globalThis.RezeptEinkauf;
function ladeRezept(id) {
  return JSON.parse(fs.readFileSync(path.join(wurzel, "rezepte/" + id + ".json"), "utf8"));
}
function posten(liste, name, einheit) {
  return liste.filter(function (p) {
    return p.name === name && (einheit === undefined || p.einheit === einheit);
  });
}

var sp = ladeRezept("spaetzle"), mt = ladeRezept("maultaschen");
var liste = EK.listeBauen([
  { rezept: sp, portionen: 4 },
  { rezept: mt, portionen: 4 }
]);

pruefe("Einkauf: gleicher Name + gleiche Einheit werden addiert",
  posten(liste, "Butter", "g")[0].menge, 50);
pruefe("Einkauf: Eier aus beiden Rezepten zusammen",
  posten(liste, "Eier", null)[0].menge, 9);
// Skaliert und fix bleiben getrennt. Am Bestand war das das Wasser der
// Spaetzle; das steht seit T-0091 nicht mehr auf der Liste, deshalb hier
// ein Nachbau mit denselben Zahlen.
var getrennt = { id: "g", titel: "G", portionen: 4, zutaten: [
  { id: "z-a", name: "Bruehe", menge: 150, einheit: "ml" },
  { id: "z-b", name: "Bruehe", menge: 4, einheit: "l", skalieren: false }] };
pruefe("Einkauf: skaliert und fix bleiben getrennt",
  posten(EK.listeBauen([{ rezept: getrennt, portionen: 4 }]), "Bruehe")
    .map(function (p) { return [p.einheit, p.menge, p.fix]; }),
  [["ml", 150, false], ["l", 4, true]]);
pruefe("Einkauf: mengenlose Zutat einmal, ohne Menge",
  (function () {
    var m = posten(liste, "Muskatnuss");
    return [m.length, m[0].mengenlos, m[0].quellen.length];
  })(), [1, true, 2]);
pruefe("Einkauf: jeder Posten kennt seine Rezepte",
  posten(liste, "Butter", "g")[0].quellen.sort(), ["Maultaschen", "Spätzle"]);
pruefe("Einkauf: alphabetisch sortiert, der Vorrat dahinter (T-0091)",
  [false, true].map(function (v) {
    var namen = liste.filter(function (p) { return p.vorrat === v; }).map(function (p) { return p.name; });
    return namen.join("|") === namen.slice().sort(function (a, b) { return a.localeCompare(b, "de"); }).join("|");
  }).concat([liste.map(function (p) { return p.vorrat; }).indexOf(true) ===
    liste.length - liste.filter(function (p) { return p.vorrat; }).length]), [true, true, true]);

// Portionen wirken: doppelte Portionszahl verdoppelt die skalierten Mengen,
// laesst die festen aber stehen.
var doppelt = EK.listeBauen([{ rezept: sp, portionen: 8 }]);
var einfach = EK.listeBauen([{ rezept: sp, portionen: 4 }]);
pruefe("Einkauf: Portionen verdoppeln die skalierte Menge",
  [posten(einfach, "Spätzlemehl", "g")[0].menge, posten(doppelt, "Spätzlemehl", "g")[0].menge],
  [400, 800]);
pruefe("Einkauf: feste Menge bleibt bei Portionswechsel gleich",
  [4, 8].map(function (n) {
    return posten(EK.listeBauen([{ rezept: getrennt, portionen: n }]), "Bruehe", "l")[0].menge;
  }), [4, 4]);
// Dasselbe Rezept zweimal mit fester Menge: kein Aufsummieren.
pruefe("Einkauf: feste Mengen werden nicht summiert, nur das Maximum zaehlt",
  posten(EK.listeBauen([
    { rezept: getrennt, portionen: 4 }, { rezept: getrennt, portionen: 8 }
  ]), "Bruehe", "l")[0].menge, 4);

// --- Spannen addieren sich als Spanne (T-0057) ------------------------
// "1 EL" plus "1-2 EL" ist "2-3 EL". Vorher trug die Zutat ohne Spanne
// zur Obergrenze nichts bei, und heraus kam "2-2 EL" — eine Spanne, die
// keine ist, und eine Obergrenze unter der Wahrheit.
(function () {
  function rez(id, zutaten) {
    return { id: id, titel: id, portionen: 4, zutaten: zutaten };
  }
  function spanne(liste) {
    return liste.map(function (p) { return [p.menge, p.menge_bis]; });
  }
  var einzeln = rez("a", [{ id: "z", name: "Essig", menge: 1, einheit: "EL" }]);
  var mitSpanne = rez("b", [{ id: "z", name: "Essig", menge: 1, menge_bis: 2, einheit: "EL" }]);
  var festeSpanne = rez("c", [{ id: "z", name: "Essig", menge: 1, menge_bis: 2,
                               einheit: "EL", skalieren: false }]);

  pruefe("Einkauf: Einzelwert plus Spanne ergibt eine Spanne",
    spanne(EK.listeBauen([{ rezept: einzeln, portionen: 4 }, { rezept: mitSpanne, portionen: 4 }])),
    [[2, 3]]);
  // Und zwar unabhaengig davon, welches Rezept zuerst kommt — genau
  // daran haengt die Fehlerklasse.
  pruefe("Einkauf: Spanne plus Einzelwert ergibt dieselbe Spanne",
    spanne(EK.listeBauen([{ rezept: mitSpanne, portionen: 4 }, { rezept: einzeln, portionen: 4 }])),
    [[2, 3]]);
  pruefe("Einkauf: zwei Spannen addieren beide Grenzen",
    spanne(EK.listeBauen([{ rezept: mitSpanne, portionen: 4 }, { rezept: mitSpanne, portionen: 4 }])),
    [[2, 4]]);
  // Ohne Spanne darf keine entstehen, sonst stuende ueberall "2-2 EL".
  pruefe("Einkauf: ohne Spanne bleibt der Posten ohne Spanne",
    spanne(EK.listeBauen([{ rezept: einzeln, portionen: 4 }, { rezept: einzeln, portionen: 4 }])),
    [[2, null]]);
  // Feste Mengen summieren nicht — auch ihre Obergrenze nicht.
  pruefe("Einkauf: feste Spanne nimmt das Maximum statt zu summieren",
    spanne(EK.listeBauen([{ rezept: festeSpanne, portionen: 4 }, { rezept: festeSpanne, portionen: 8 }])),
    [[1, 2]]);
  // Skalierung greift auf beiden Grenzen.
  pruefe("Einkauf: die Portionszahl skaliert beide Grenzen",
    spanne(EK.listeBauen([{ rezept: mitSpanne, portionen: 8 }])), [[2, 4]]);
  // Die Hilfsfelder der Rechnung duerfen den Posten nicht verlassen —
  // sonst wandern sie in die Anzeige und in jeden Vergleich.
  pruefe("Einkauf: der Posten traegt keine Rechenreste",
    Object.keys(EK.listeBauen([{ rezept: mitSpanne, portionen: 4 }])[0]).sort(),
    ["einheit", "fix", "menge", "menge_bis", "mengenlos", "name", "quellen", "schluessel", "vorrat"]);
})();

// Die Auswahl steht in der URL und ist damit Eingabe von aussen.
pruefe("Einkauf: unbrauchbare Portionszahlen fallen auf die Basis zurueck",
  EK.auswahlLesen("a:-4,b:0,c:abc,d:8").map(function (x) { return x.portionen; }),
  [null, null, null, 8]);

pruefe("Einkauf: Auswahl aus der URL lesen",
  EK.auswahlLesen("spaetzle:8,maultaschen"),
  [{ id: "spaetzle", portionen: 8 }, { id: "maultaschen", portionen: null }]);
pruefe("Einkauf: Auswahl in die URL schreiben",
  EK.auswahlSchreiben([{ id: "spaetzle", portionen: 8 }, { id: "maultaschen", portionen: null }]),
  "spaetzle:8,maultaschen");
// Wie man es im Laden verlangt (T-0083).
(function () {
  function rezept(titel, zutaten) { return { rezept: { titel: titel, portionen: 2, zutaten: zutaten }, portionen: 2 }; }
  function z(name, menge, einheit, mehr) {
    return Object.assign({ name: name, menge: menge, einheit: einheit }, mehr || {});
  }
  function text(auswahl) {
    return EK.listeBauen(auswahl).map(function (p) {
      return [p.name, P.mengeFormatieren({ menge: p.menge, menge_bis: p.menge_bis, einheit: p.einheit }, 1), p.quellen.join("+")];
    });
  }
  pruefe("Einkauf/T-0083: g und kg, ml und l, Stueck und ohne Einheit sind je ein Posten",
    text([rezept("A", [z("Mehl", 1, "kg"), z("Milch", 0.3, "l"), z("Zwiebel", 1, "Stueck")]),
          rezept("B", [z("Mehl", 500, "g"), z("Milch", 200, "ml"), z("Zwiebel", 2, null)])]),
    [["Mehl", "1,5 kg", "A+B"], ["Milch", "500 ml", "A+B"], ["Zwiebel", "3", "A+B"]]);
  pruefe("Einkauf/T-0083: Loeffel und Gramm bleiben getrennt",
    text([rezept("A", [z("Butter", 1, "EL"), z("Butter", 50, "g")])]).length, 2);
  pruefe("Einkauf/T-0083: Stuecke werden ganz, erst nach der Summe, Loeffel nicht",
    text([rezept("A", [z("Eier", 1.5, null), z("Oel", 1.5, "EL"), z("Tomaten", 0.5, "Dose", { menge_bis: 1.5 })]),
          rezept("B", [z("Eier", 1.5, null)])]),
    [["Eier", "3", "A+B"], ["Oel", "1½ EL", "A"], ["Tomaten", "1–2 Dosen", "A"]]);
  // 3 x 7 Eier fuer 7 statt 3 Portionen: gerechnet 49.00000000000001.
  var drittel = rezept("A", [z("Eier", 7, null)]); drittel.rezept.portionen = 3; drittel.portionen = 7;
  pruefe("Einkauf/T-0083: ein Rechenrest kostet kein ganzes Ei",
    text([drittel, Object.assign({}, drittel), Object.assign({}, drittel)])[0][1], "49");

  // Mengenlos neben Menge: eine Zeile, beide Rezepte, egal in welcher Folge.
  var ohne = rezept("A", [z("Salz", null, null)]), mit = rezept("B", [z("Salz", 1, "TL")]);
  pruefe("Einkauf/T-0083: die mengenlose Zeile geht im Posten mit Menge auf",
    [text([ohne, mit]), text([mit, ohne]), text([ohne])],
    [[["Salz", "1 TL", "A+B"]], [["Salz", "1 TL", "B+A"]], [["Salz", "", "A"]]]);
  var klein = rezept("A", [z("Mehl", 600, "g")]), gross = rezept("A", [z("Mehl", 600, "g")]); gross.portionen = 4;
  pruefe("Einkauf/T-0083: ueber die 1000er-Grenze bleibt der Posten derselbe",
    [klein, gross].map(function (a) { var p = EK.listeBauen([a])[0]; return [p.schluessel, p.einheit]; }),
    [["Mehl|g|skaliert", "g"], ["Mehl|g|skaliert", "kg"]]);
})();

pruefe("Einkauf: leere Auswahl ergibt leere Liste", EK.listeBauen([]), []);

// --- Vorrat und Leitungswasser (T-0091) -------------------------------
// Salz, Pfeffer, Zucker in Loeffeln und Kochfett sind ein Blick in den
// Schrank, keine Rechnung: je Name ein Posten ohne Menge, hinter dem
// Einkauf. Leitungswasser (`einkaufen: false`) kauft niemand.
(function () {
  function rz(titel, zutaten) { return { rezept: { titel: titel, portionen: 2, zutaten: zutaten }, portionen: 2 }; }
  var a = rz("A", [
    { name: "Salz", menge: 1, einheit: "Prise", skalieren: false, vorrat: true },
    { name: "Salz", menge: 1, einheit: "TL", vorrat: true },
    { name: "Zucker", menge: 60, einheit: "g" },
    { name: "Wasser", menge: 150, einheit: "ml", einkaufen: false }]);
  var b = rz("B", [
    { name: "Salz", menge: null, einheit: null, vorrat: true },
    { name: "Zucker", menge: 1, einheit: "EL", vorrat: true },
    { name: "Mehl", menge: 200, einheit: "g" }]);
  var l = EK.listeBauen([a, b]);
  pruefe("Einkauf/T-0091: Reihenfolge, Vorrat ohne Menge, Wasser fehlt",
    l.map(function (p) { return [p.name, p.vorrat, p.menge, p.einheit, p.quellen.join("+")]; }),
    [["Mehl", false, 200, "g", "B"], ["Zucker", false, 60, "g", "A"],
     ["Salz", true, null, null, "A+B"], ["Zucker", true, null, null, "B"]]);
  pruefe("Einkauf/T-0091: Vorrat traegt kein fix",
    l.filter(function (p) { return p.vorrat; }).map(function (p) { return p.fix; }), [false, false]);

  // Am Bestand, alle fuenf Rezepte: kein Wasser, Salz und Pfeffer nur als
  // Vorrat, der Einkauf ohne Loeffelposten von Gewuerzen.
  var alle = ["eierkuchen", "maultaschen", "omelett-mit-pilzen", "pfannkuchen", "spaetzle"]
    .map(function (id) { var r = ladeRezept(id); return { rezept: r, portionen: r.portionen }; });
  var bestand = EK.listeBauen(alle);
  function namen(v) { return bestand.filter(function (p) { return p.vorrat === v; }).map(function (p) { return p.name; }); }
  pruefe("Einkauf/T-0091: Bestand ohne Wasser", posten(bestand, "Wasser").length, 0);
  pruefe("Einkauf/T-0091: Bestand, Vorrat",
    namen(true), ["Butterschmalz", "Olivenöl", "Salz", "Schwarzer Pfeffer", "Sonnenblumenöl", "Zucker"]);
  pruefe("Einkauf/T-0091: Bestand, gekauft wird kein Salz, Pfeffer, Oel",
    namen(false).filter(function (n) { return /Salz|Pfeffer|öl$/.test(n); }), []);
  pruefe("Einkauf/T-0091: Bestand, Butterschmalz und Zucker mit Menge bleiben Einkauf",
    ["Butterschmalz", "Zucker"].map(function (n) {
      return bestand.filter(function (p) { return p.name === n && !p.vorrat; }).map(function (p) { return p.menge + " " + p.einheit; });
    }), [["1 kg"], ["60 g"]]);
})();

// --- Einkaufsliste streng und ehrlich (T-0075) ------------------------
// Feste Mengen: innerhalb eines Rezepts Summe, ueber Rezepte Maximum
// (mengen-1). Am Bestand: das Omelett hat zwei Zeilen "1 Prise Salz".
(function () {
  // Seit T-0091 ist das Salz des Omeletts Vorrat ohne Menge; die Regel
  // gilt weiter fuer alles Feste, das gekauft wird. Deshalb das Omelett
  // ohne Vorrat-Marke.
  var om = ladeRezept("omelett-mit-pilzen");
  om.zutaten.forEach(function (z) { delete z.vorrat; });
  pruefe("Einkauf/T-0075: zwei feste Zeilen im selben Rezept summieren",
    posten(EK.listeBauen([{ rezept: om, portionen: om.portionen }]), "Salz", "Prise")[0].menge, 2);
  pruefe("Einkauf/T-0075: ueber zwei Rezepte bleibt es beim groessten Bedarf",
    posten(EK.listeBauen([
      { rezept: om, portionen: om.portionen },
      { rezept: { id: "x", titel: "X", portionen: 2, zutaten: [
        { id: "s", name: "Salz", menge: 1, einheit: "Prise", skalieren: false }] }, portionen: 2 }
    ]), "Salz", "Prise")[0].menge, 2);
})();

// URL streng (mengen-3, mengen-8): nur Ziffern, 1 bis 999, doppelte ids
// zaehlen einmal (die erste gewinnt).
pruefe("Einkauf/T-0075: Portionszahlen nur aus Ziffern, ohne Abschneiden",
  EK.auswahlLesen("a:4.5,b:1e3,c:4abc,d:9999,e:8,f:08,g:4:2,a:6").map(function (x) {
    return x.id + "=" + x.portionen;
  }), ["a=null", "b=null", "c=null", "d=null", "e=8", "f=null", "g=null"]);

(function () {
  var bestand = [sp, mt];
  var opt = globalThis.RezeptPortionen.portionsOptionen;
  function loese(text, gemerkt) {
    var e = EK.auswahlAufloesen(text, bestand, opt, gemerkt || null);
    return {
      auswahl: e.auswahl.map(function (a) { return a.rezept.id + ":" + a.portionen; }),
      unbekannt: e.unbekannt
    };
  }
  pruefe("Einkauf/T-0075: Namen aus dem Prototyp sind keine Rezepte",
    loese("constructor,toString,__proto__,spaetzle"),
    { auswahl: ["spaetzle:4"], unbekannt: ["constructor", "toString", "__proto__"] });
  pruefe("Einkauf/T-0075: ein Tippfehler wird gemeldet statt verschluckt",
    loese("maultaschn,spaetzle:8").unbekannt, ["maultaschn"]);
  pruefe("Einkauf/T-0075: eine Zahl ohne Knopf faellt auf die Basis",
    loese("spaetzle:5").auswahl, ["spaetzle:4"]);
  pruefe("Einkauf/T-0075: ohne Zahl gilt die gemerkte der Rezeptseite",
    loese("spaetzle,maultaschen", function (id) { return id === "spaetzle" ? 8 : null; }).auswahl,
    ["spaetzle:8", "maultaschen:" + mt.portionen]);
  pruefe("Einkauf/T-0075: die Zahl aus der URL schlaegt die gemerkte",
    loese("spaetzle:2", function () { return 8; }).auswahl, ["spaetzle:2"]);
  pruefe("Einkauf/T-0075: eine gemerkte Zahl ohne Knopf zaehlt nicht",
    loese("spaetzle", function () { return 7; }).auswahl, ["spaetzle:4"]);
})();

pruefe("Einkauf/T-0075: der Haken-Schluessel haengt an der Rezeptmenge",
  [EK.hakenSchluessel(["spaetzle", "maultaschen"]), EK.hakenSchluessel(["maultaschen", "spaetzle", "spaetzle"])],
  ["einkauf:maultaschen,spaetzle", "einkauf:maultaschen,spaetzle"]);

// --- 3. Fehlerfaelle werden gemeldet, nicht geworfen ------------------
var kaputt = {
  zutaten: [{id:"z-a",name:"A",menge:1,einheit:"g"},{id:"z-b",name:"B",menge:1,einheit:"g"},{id:"z-x",name:"Unbenutzt",menge:1,einheit:"g"}],
  schritte: [
    {id:"s1",titel:"eins",anweisung:"",dauer_s:60,zutaten:["z-a"],vorstufen:[]},
    {id:"s2",titel:"zwei",anweisung:"",dauer_s:60,zutaten:["z-a","z-b","z-fehlt"],vorstufen:["s1"]},
    {id:"s3",titel:"drei",anweisung:"",dauer_s:null,zutaten:[],vorstufen:["s-gibts-nicht"]}
  ]
};
var mk = G.gridModellBauen(kaputt);
pruefe("doppelte Schritt-ID wird gemeldet (T-0077)",
  G.gridModellBauen({
    zutaten: [{ id: "z-1", name: "1", menge: 1, einheit: "g" }, { id: "z-2", name: "2", menge: 1, einheit: "g" }],
    schritte: [
      { id: "s-1", titel: "a", dauer_s: 60, zutaten: ["z-1"], vorstufen: [] },
      { id: "s-1", titel: "b", dauer_s: 60, zutaten: ["z-2"], vorstufen: ["s-1"] }
    ]
  }).probleme, ['Schritt-ID "s-1" ist doppelt vergeben.']);
// Eine id wie "constructor" traf in den Nachschlagetabellen den Prototyp:
// die unbekannte Vorstufe galt als bekannt, und der Plan rechnete NaN.
pruefe("Vorstufe mit dem Namen einer Objekt-Eigenschaft bleibt unbekannt (T-0077)",
  Z.vorstufenIndizes([{ id: "s-1" }, { id: "s-2", vorstufen: ["constructor", "s-1"] }]),
  [[], [0]]);
// 5 = doppelte Zutat, unbekannte Zutat, unbenutzte Zutat, unbekannte
// Vorstufe + die Folgemeldung, dass s3 dadurch keinen Block mehr hat.
pruefe("kaputtes Rezept: 5 Probleme gemeldet", mk.probleme.length, 5);
pruefe("kaputtes Rezept: rendert trotzdem Zeilen", mk.zeilen.length, 3);

// --- 4. Nicht-linear wird als solcher erkannt (T-0008) ----------------
var parallel = {
  zutaten: [{id:"z-1",name:"1",menge:1,einheit:"g"},{id:"z-2",name:"2",menge:1,einheit:"g"},{id:"z-3",name:"3",menge:1,einheit:"g"}],
  schritte: [
    {id:"a",titel:"a",anweisung:"",dauer_s:60,zutaten:["z-1"],vorstufen:[]},
    {id:"b",titel:"b",anweisung:"",dauer_s:60,zutaten:["z-2"],vorstufen:[]},
    {id:"c",titel:"c",anweisung:"",dauer_s:60,zutaten:["z-3"],vorstufen:["a"]}
  ]
};
var mp = G.gridModellBauen(parallel);
// Seit T-0079 ist das darstellbar: der Strang b liegt nur im Array
// zwischen a und c, nicht im Stufenbaum. Die Zeilen werden umgeordnet.
function zusammenhangsProbleme(modell) {
  return modell.probleme.filter(function (p) { return p.indexOf("zusammenhaengenden") > -1; }).length;
}
pruefe("T-0079: Array-Verschraenkung allein ist darstellbar", zusammenhangsProbleme(mp), 0);
pruefe("T-0079: die Zeilen folgen dem Stufenbaum (a, c, dann b)",
  mp.zeilen.map(function (z) { return z.zutat.id; }), ["z-1", "z-3", "z-2"]);
// Echte Verschraenkung bleibt gemeldet: a wird in b UND c weiterverwendet.
pruefe("nicht-linear: echte Verschraenkung gibt genau 1 Zusammenhangs-Problem",
  zusammenhangsProbleme(G.gridModellBauen({
    zutaten: parallel.zutaten,
    schritte: [
      {id:"a",titel:"a",anweisung:"",dauer_s:60,zutaten:["z-1"],vorstufen:[]},
      {id:"b",titel:"b",anweisung:"",dauer_s:60,zutaten:["z-2"],vorstufen:["a"]},
      {id:"c",titel:"c",anweisung:"",dauer_s:60,zutaten:["z-3"],vorstufen:["a"]}
    ]
  })), 1);

// Zufallsrezepte ohne Verschraenkung (T-0079, Akzeptanz; Review planer-6):
// Stufenbaum (jede Stufe hoechstens einmal Vorstufe), im Array in einer
// zufaelligen, aber gueltigen Reihenfolge. Vorher fiel ein Viertel davon
// allein wegen der Array-Reihenfolge durch.
(function () {
  var saat = 4711;
  function zufall(n) { saat = (saat * 1103515245 + 12345) % 2147483648; return (saat >>> 16) % n; }
  var durch = 0, versuche = 400, nichtLinearVorher = 0;
  for (var v = 0; v < versuche; v++) {
    var n = 2 + zufall(7);
    // Eltern: Stufe k haengt an einer spaeteren Stufe (oder ist Wurzel);
    // jede Stufe hat hoechstens einen Elternteil -> Wald, keine Verschraenkung.
    var eltern = [];
    for (var k = 0; k < n; k++) eltern[k] = (k < n - 1 && zufall(4) > 0) ? k + 1 + zufall(n - k - 1) : -1;
    // Gueltige Array-Reihenfolge: Kinder vor Eltern, sonst zufaellig.
    var offen = [], reihe = [], fertig = {};
    function bereit(x) {
      for (var c = 0; c < n; c++) if (eltern[c] === x && !fertig[c]) return false;
      return true;
    }
    for (k = 0; k < n; k++) offen.push(k);
    while (offen.length) {
      var kand = offen.filter(bereit);
      var pick = kand[zufall(kand.length)];
      reihe.push(pick); fertig[pick] = true;
      offen.splice(offen.indexOf(pick), 1);
    }
    var zutaten = [], schritte = reihe.map(function (k) {
      var eigene = [];
      for (var z = 0; z < 1 + zufall(2); z++) {
        var id = "z" + k + "-" + z;
        zutaten.push({ id: id, name: id, menge: 1, einheit: "g" });
        eigene.push(id);
      }
      var kinder = [];
      for (var c = 0; c < n; c++) if (eltern[c] === k) kinder.push("s" + c);
      return { id: "s" + k, titel: "s" + k, anweisung: "", dauer_s: 60, zutaten: eigene, vorstufen: kinder };
    });
    var modell = G.gridModellBauen({ zutaten: zutaten, schritte: schritte });
    if (zusammenhangsProbleme(modell) === 0 && modell.probleme.length === 0) durch++;
    // Gegenprobe am selben Rezept: Erstverwendung allein (ohne Umordnung)
    // haette hier eine Luecke? Zaehlt nur, damit die Stichprobe den Fall
    // wirklich enthaelt.
    var erst = {}, zeile = 0;
    schritte.forEach(function (st) { st.zutaten.forEach(function (z) { erst[z] = zeile++; }); });
    var bloecke = {};
    var luecke = schritte.some(function (st) {
      var b = st.zutaten.map(function (z) { return erst[z]; });
      st.vorstufen.forEach(function (vid) { b = b.concat(bloecke[vid]); });
      bloecke[st.id] = b;
      return Math.max.apply(null, b) - Math.min.apply(null, b) + 1 !== b.length;
    });
    if (luecke) nichtLinearVorher++;
  }
  pruefe("T-0079: alle " + versuche + " Zufallsrezepte ohne Verschraenkung sind darstellbar",
    durch, versuche);
  pruefe("T-0079: die Stichprobe enthaelt Faelle, die nach Erstverwendung durchfielen",
    nichtLinearVorher > versuche / 10, true);
  console.log("      (nach Erstverwendung allein: " + nichtLinearVorher + " von " + versuche + " mit Luecke)");
})();

// --- 4b. Vorstufen-Normalisierung, eine Quelle (T-0049) ---------------
// Die Regel "fehlendes `vorstufen` = unmittelbarer Vorgaenger" stand in
// vier Dateien. Diese Pruefung haelt fest, dass alle Wege dieselbe Kette
// sehen — sie ist die Alarmanlage gegen ein Wiederauseinanderlaufen.
(function () {
  function schritt(id, vorstufen) {
    var s = { id: id, titel: id, anweisung: "", dauer_s: 60, zutaten: ["z-" + id] };
    if (vorstufen !== undefined) s.vorstufen = vorstufen;
    return s;
  }
  function rezept(schritte) {
    return {
      id: "t", titel: "t", portionen: 1, zeit_aktiv_s: null, zeit_gesamt_s: null,
      zutaten: schritte.map(function (s) {
        return { id: "z-" + s.id, name: s.id, menge: 1, einheit: "g" };
      }),
      schritte: schritte
    };
  }

  // Ganz ohne vorstufen-Feld: lineare Kette.
  var ohne = rezept([schritt("a"), schritt("b"), schritt("c")]);
  pruefe("Vorstufen: ID-Form ohne Feld ist die lineare Kette",
    Z.vorstufenIds(ohne.schritte), [[], ["a"], ["b"]]);
  pruefe("Vorstufen: Indexform ohne Feld ist die lineare Kette",
    Z.vorstufenIndizes(ohne.schritte), [[], [0], [1]]);
  pruefe("Vorstufen: grid.js uebernimmt dieselbe Kette",
    G.gridModellBauen(ohne).spalten.map(function (sp) { return sp.vorstufen; }),
    [[], ["a"], ["b"]]);
  pruefe("Vorstufen: zeitmass rechnet dieselbe Kette (3x60 s hintereinander)",
    Z.gesamtdauer([60, 60, 60], Z.vorstufenIndizes(ohne.schritte)), 180);

  // Leeres Feld ist NICHT dasselbe wie fehlendes Feld.
  var leer = rezept([schritt("a"), schritt("b", []), schritt("c", ["a", "b"])]);
  pruefe("Vorstufen: leeres Feld heisst 'faengt neu an', nicht 'Vorgaenger'",
    Z.vorstufenIndizes(leer.schritte), [[], [], [0, 1]]);
  pruefe("Vorstufen: zeitmass laesst die beiden parallel laufen",
    Z.gesamtdauer([60, 60, 60], Z.vorstufenIndizes(leer.schritte)), 120);

  // Unbekannte ID: die ID-Form behaelt sie (grid.js meldet sie),
  // die Indexform wirft sie weg (sie laesst sich nicht rechnen).
  var kaputt = rezept([schritt("a"), schritt("b", ["gibts-nicht"])]);
  pruefe("Vorstufen: unbekannte ID bleibt in der ID-Form",
    Z.vorstufenIds(kaputt.schritte), [[], ["gibts-nicht"]]);
  pruefe("Vorstufen: unbekannte ID faellt aus der Indexform",
    Z.vorstufenIndizes(kaputt.schritte), [[], []]);
  pruefe("Vorstufen: grid.js meldet die unbekannte ID",
    G.gridModellBauen(kaputt).probleme.filter(function (pr) {
      return pr.indexOf("gibts-nicht") > -1;
    }).length, 1);
})();

// --- 5. Alle Rezepte gegen die Schema-Regeln --------------------------
// Laeuft ueber rezepte/*.json, nicht nur ueber das Beispiel. Damit faellt
// auf, wenn ein neu konvertiertes Rezept das Schema verletzt (Teil von
// T-0011).

// T-0079: der Bestand war schon zusammenhaengend; die Umordnung nach dem
// Stufenbaum darf an ihm nichts aendern (Akzeptanz "unveraendert
// dargestellt").
dateien.forEach(function (d) {
  var r = JSON.parse(fs.readFileSync(path.join(rezeptOrdner, d), "utf8"));
  var erst = [];
  r.schritte.forEach(function (st) {
    (st.zutaten || []).forEach(function (z) { if (erst.indexOf(z) === -1) erst.push(z); });
  });
  r.zutaten.forEach(function (z) { if (erst.indexOf(z.id) === -1) erst.push(z.id); });
  pruefe("T-0079: " + d + " behaelt seine Zeilenreihenfolge",
    G.gridModellBauen(r).zeilen.map(function (z) { return z.zutat.id; }), erst);
});
pruefe("mindestens zwei Rezepte vorhanden", dateien.length >= 2, true);

// Die Vorlage unter tools/testdaten/ haengt mit dran (T-0046). Sie ist
// der Anker der Abschnitte 1 bis 3, wurde aber selbst nie gegen das
// Schema gehalten — und war falsch: zeit_gesamt_s 3900, waehrend der
// eigene Plan bei 3000 endet und der eigene Untertitel "50 Minuten"
// sagt. Eine Vorlage, die sich selbst widerspricht, ist ein schlechter
// Anker. `dateien` bleibt unveraendert, die Manifest-Pruefung weiter
// unten darf die Testdatei nicht sehen.
//
// Der Gurkensalat steht dort fuer die Faelle, die der Bestand nicht hat:
// keine Wartezeit (Kachel "ohne Zutun" faellt weg) und kein `gefaess`
// (optional laut Schema). Zwei Pruefungen hatten genau diese Eigenschaften
// des Bestands als Regel festgeschrieben und haetten das naechste
// Rezept dieser Art rot gemacht (T-0073).
var zuPruefen = dateien.map(function (d) {
  return { ordner: rezeptOrdner, datei: d };
}).concat(testdaten.map(function (d) {
  return { ordner: testdatenOrdner, datei: d };
}));

zuPruefen.forEach(function (eintrag) {
  var datei = eintrag.datei;
  var r = JSON.parse(fs.readFileSync(path.join(eintrag.ordner, datei), "utf8"));
  var name = datei.replace(".json", "");
  var maengel = [];

  if (r.id !== name) maengel.push('id "' + r.id + '" passt nicht zum Dateinamen');
  // Felder, Typen, Muster und Querbezuege prueft Abschnitt 0 (T-0077).

  // Layout muss ohne Beanstandung durchlaufen.
  var mm = G.gridModellBauen(r);
  mm.probleme.forEach(function (p) { maengel.push("Layout: " + p); });

  // Und der Zeitplan muss fuer eine Person aufgehen (T-0032): keine zwei
  // beaufsichtigten Stufen gleichzeitig, und die JSON-Reihenfolge darf
  // der Reihenfolge des Plans nicht widersprechen (Kochmodus).
  mm.spalten.forEach(function (a, i) {
    if (i > 0 && a.start < mm.spalten[i - 1].start) {
      maengel.push("Zeitplan: " + a.schritt.id + " beginnt vor " +
                   mm.spalten[i - 1].schritt.id + ", steht im JSON aber dahinter (Plan: Minute " +
                   a.start / 60 + " vor " + mm.spalten[i - 1].start / 60 +
                   "; tools/plan.js zeigt den ganzen Plan)");
    }
    if (a.schritt.unbeaufsichtigt) return;
    mm.spalten.forEach(function (b, j) {
      if (j <= i || b.schritt.unbeaufsichtigt) return;
      if (a.start < b.ende && b.start < a.ende) {
        maengel.push("Zeitplan: " + a.schritt.id + " und " + b.schritt.id +
                     " brauchen gleichzeitig die Haende");
      }
    });
  });

  // zeit_gesamt_s muss zum Einpersonen-Plan passen. Zu klein ist
  // unmoeglich — und die Untergrenze ist seit T-0032 der Plan, nicht der
  // kritische Pfad: der Pfad laesst zwei beaufsichtigte Stufen parallel
  // laufen und ist deshalb zu optimistisch. Deutlich zu gross heisst
  // meistens: jemand hat die Dauern stumpf addiert und die parallelen
  // Straenge uebersehen.
  //
  // Die Obergrenze hing bis T-0046 an `allein < summe` und griff deshalb
  // NUR bei Rezepten mit parallelen Straengen. Bei einem linearen Rezept
  // ist `allein === summe`, die Bedingung nie wahr — und jede beliebig
  // grosse Zahl lief durch. So kamen Pfannkuchen (10800 gegen Plan 8100)
  // und der Linsen-Eintopf (3900 gegen 3000, waehrend der eigene
  // Untertitel "50 Minuten" sagt) durch alle 137 gruenen Pruefungen.
  //
  // Jetzt gilt die Obergrenze immer. Asymmetrisch mit Absicht: weniger
  // als der Plan ist physikalisch unmoeglich und bleibt hart verboten,
  // mehr als der Plan ist plausibler Puffer (Ofen vorheizen, Anrichten)
  // und bekommt 10 % Luft. Der Eierkuchen braucht sie: 3600 gegen Plan
  // 3570 ist eine ehrliche Rundung auf die volle Stunde.
  var vorstufen = Z.vorstufenIndizes(r.schritte);
  var dauern = r.schritte.map(function (s) { return s.dauer_s; });
  var unbeauf = r.schritte.map(function (s) { return !!s.unbeaufsichtigt; });
  var allein = Z.realeGesamtdauer(dauern, vorstufen, unbeauf);
  var summe = dauern.reduce(function (a, d) { return a + (d || 0); }, 0);
  var TOLERANZ_OBEN = 0.10;
  if (r.zeit_gesamt_s && r.zeit_gesamt_s < allein) {
    maengel.push("zeit_gesamt_s " + r.zeit_gesamt_s + " < Einpersonen-Plan " + allein);
  }
  var obergrenze = Math.round(allein * (1 + TOLERANZ_OBEN));
  if (r.zeit_gesamt_s && r.zeit_gesamt_s > obergrenze) {
    maengel.push("zeit_gesamt_s " + r.zeit_gesamt_s + " > Einpersonen-Plan " + allein +
                 " + " + Math.round(TOLERANZ_OBEN * 100) + " % (max " + obergrenze + ")" +
                 (allein < summe
                   ? " — sieht nach stumpf addierten Dauern aus (Summe " + summe + ")"
                   : ""));
  }

  // Und die drei Kacheln im Kopf duerfen zusammen nicht mehr ergeben als
  // das Ganze (T-0053). Der Leser sieht "Arbeit", "ohne Zutun" und
  // "gesamt" nebeneinander und addiert die ersten beiden — beim
  // Pfannkuchen kamen 45 Min + 1 Std 45 Min = 2 Std 30 Min heraus,
  // waehrend daneben 2 Std 15 Min stand.
  //
  // Die Ursache ist, dass die beiden Zahlen aus verschiedenen Quellen
  // kommen: "Arbeit" aus dem JSON-Feld, "ohne Zutun" aus dem gerechneten
  // Plan. Solange ein Arbeitsschritt `dauer_s: null` hat, kann das
  // auseinanderlaufen, ohne dass eine der Einzelpruefungen anschlaegt —
  // beide Werte sind fuer sich plausibel.
  var frei = Z.freieZeit(dauern, vorstufen, unbeauf);
  if (r.zeit_aktiv_s && r.zeit_gesamt_s && r.zeit_aktiv_s + frei > r.zeit_gesamt_s) {
    maengel.push("Kennzahlen widersprechen sich: zeit_aktiv_s " + r.zeit_aktiv_s +
                 " + freie Zeit " + frei + " = " + (r.zeit_aktiv_s + frei) +
                 " > zeit_gesamt_s " + r.zeit_gesamt_s +
                 " (Arbeitsschritt ohne dauer_s?)");
  }

  // zeit_aktiv_s stand bis T-0046 ueberhaupt nicht im Pruefskript, obwohl
  // docs/schema.md und docs/konvertierung.md dafuer eine Untergrenze
  // nennen. Dieselbe Fehlerklasse wie oben, ein Feld weiter: eine
  // Kennzahl im Rezeptkopf, die niemand gegen den Plan haelt.
  var betreut = r.schritte.reduce(function (a, s2) {
    return a + (s2.unbeaufsichtigt ? 0 : (s2.dauer_s || 0));
  }, 0);
  if (r.zeit_aktiv_s !== null && r.zeit_aktiv_s !== undefined) {
    if (r.zeit_aktiv_s < betreut) {
      maengel.push("zeit_aktiv_s " + r.zeit_aktiv_s +
                   " < Summe der beaufsichtigten Stufen " + betreut);
    }
    if (r.zeit_gesamt_s && r.zeit_aktiv_s > r.zeit_gesamt_s) {
      maengel.push("zeit_aktiv_s " + r.zeit_aktiv_s +
                   " > zeit_gesamt_s " + r.zeit_gesamt_s);
    }
  }

  // Und jede Menge muss bei jeder waehlbaren Portionszahl sauber sein.
  P.portionsOptionen(r.portionen).forEach(function (p) {
    r.zutaten.forEach(function (z) {
      var t = P.mengeFormatieren(z, p / r.portionen);
      if (typeof t !== "string" || /NaN|undefined/.test(t)) {
        maengel.push(p + " Portionen / " + z.id + " -> " + t);
      }
    });
  });

  pruefe("Rezept " + datei, maengel, []);
});

// --- 5a. Manifest gegen die JSON-Dateien (T-0013) ---------------------
// Das Manifest wird von Hand angestossen. Laeuft es auseinander, faellt
// das ueber http nicht auf (dort gewinnt fetch), aber per file:// zeigt
// die App alte Daten — und die Uebersicht ein Rezept gar nicht erst an.
var manifestQuelle = fs.readFileSync(path.join(rezeptOrdner, "manifest.js"), "utf8");
var fensterAttrappe = {};
new Function("window", manifestQuelle)(fensterAttrappe);
var imManifest = fensterAttrappe.REZEPTE || {};

var manifestMaengel = [];
dateien.forEach(function (datei) {
  var id = datei.replace(".json", "");
  if (!imManifest[id]) {
    manifestMaengel.push(id + " fehlt im Manifest");
    return;
  }
  var aufPlatte = fs.readFileSync(path.join(rezeptOrdner, datei), "utf8");
  if (JSON.stringify(imManifest[id]) !== JSON.stringify(JSON.parse(aufPlatte))) {
    manifestMaengel.push(id + " weicht vom Manifest ab");
  }
});
Object.keys(imManifest).forEach(function (id) {
  if (dateien.indexOf(id + ".json") === -1) manifestMaengel.push(id + " steht im Manifest, hat aber keine Datei");
});
pruefe("Manifest aktuell (sonst: node tools/build-manifest.js)", manifestMaengel, []);
pruefe("Manifest nennt sein Datum (T-0086)",
  /^\d{4}-\d{2}-\d{2}$/.test(fensterAttrappe.REZEPTE_STAND || ""), true);

// Versionskennungen (T-0086): passt eine nicht zum Inhalt, koennte ein
// Browser die alte Datei aus dem Zwischenspeicher nehmen. Beide Seiten der
// Rechnung: die Seite ist aktuell, und JEDER eigene Verweis traegt eine.
var V = require("./versionen.js");
pruefe("index.html: Versionskennungen aktuell (sonst: node tools/build-manifest.js)",
  V.versionenSetzen(seite, wurzel) === seite, true);
pruefe("index.html: jeder Verweis auf eine eigene Datei traegt eine Kennung",
  (seite.match(/(?:src|href)="[^"]*"/g) || []).filter(function (v) {
    return !/\?v=[0-9a-f]{8}"$/.test(v);
  }), []);

// --- 5a2. Einkaufsliste im DOM (T-0044) -------------------------------
// Der Abhak-Zustand lebt nur als Klasse am Listeneintrag. Bis T-0044 warf
// der Portionswechsel die Liste weg und baute sie neu — Haken, Scroll und
// Fokus gingen mit. Hier laeuft das echte einkaufRendern gegen die
// DOM-Attrappe, weil der Fehler nur im Verhalten sichtbar ist.
(function () {
  var sp = JSON.parse(fs.readFileSync(path.join(rezeptOrdner, "spaetzle.json"), "utf8"));
  var mt = JSON.parse(fs.readFileSync(path.join(rezeptOrdner, "maultaschen.json"), "utf8"));
  var auswahl = [
    { rezept: sp, portionen: sp.portionen },
    { rezept: mt, portionen: mt.portionen }
  ];
  var ziel = DOM.knotenBauen("div");
  R.einkaufRendern(auswahl, ziel);

  function posten() { return ziel.querySelectorAll(".einkauf-posten"); }
  function haken() {
    return ziel.querySelectorAll(".einkauf-posten.abgehakt").map(function (li) {
      return li.querySelector(".posten-name").textContent;
    }).sort();
  }
  function menge(name) {
    var treffer = posten().filter(function (li) {
      return li.querySelector(".posten-name").textContent === name;
    })[0];
    return treffer ? treffer.querySelector(".posten-menge").textContent : null;
  }

  pruefe("Einkauf/DOM: Liste hat Posten", posten().length > 0, true);

  [0, 2, 4].forEach(function (i) { posten()[i].ausloesen("click"); });
  var vorher = haken();
  var anzahlVorher = posten().length;
  pruefe("Einkauf/DOM: drei Posten abgehakt", vorher.length, 3);
  // Spaetzlemehl kommt nur aus dem ersten Rezept und skaliert mit.
  pruefe("Einkauf/DOM: Menge bei 4 Portionen", menge("Spätzlemehl"), "400 g");

  // Portionswechsel auf 8 beim ersten Rezept (Knopf 2/4/6/8 -> Index 3).
  ziel.querySelectorAll(".portionen-knopf")[3].ausloesen("click");

  pruefe("Einkauf/DOM: Haken ueberleben den Portionswechsel", haken(), vorher);
  // Ohne diese Zeile geht ein kaputter Schluessel durch: die Liste
  // verdoppelt sich dann, statt Haken zu verlieren, und die Haken-Pruefung
  // allein bliebe gruen. Beim ersten Anlauf ist mir genau das passiert.
  pruefe("Einkauf/DOM: die Liste verdoppelt sich dabei nicht",
    posten().length, anzahlVorher);
  // Gegenprobe zum Fix selbst: die Haken duerfen nicht deshalb stehen
  // bleiben, weil ueberhaupt nichts mehr passiert.
  pruefe("Einkauf/DOM: die Menge wird trotzdem fortgeschrieben",
    menge("Spätzlemehl"), "800 g");

  // Die Liste wird fortgeschrieben, BEVOR die URL angefasst wird
  // (T-0057). `replaceState` ist der Teil, der scheitern kann — ueber
  // file:// wirft es in manchen Browsern. Stand es davor, blieb der
  // Portionswechsel danach wirkungslos.
  (function () {
    var echt = globalThis.history.replaceState;
    globalThis.history.replaceState = function () {
      throw new Error("SecurityError: replaceState auf file:// nicht erlaubt");
    };
    var geworfen = null;
    try {
      ziel.querySelectorAll(".portionen-knopf")[1].ausloesen("click");
    } catch (e) {
      geworfen = e;
    }
    globalThis.history.replaceState = echt;
    pruefe("Einkauf/DOM: die Mengen stehen auch, wenn replaceState wirft",
      menge("Spätzlemehl"), "400 g");
    // Zurueck auf 8 Portionen fuer die folgenden Pruefungen.
    ziel.querySelectorAll(".portionen-knopf")[3].ausloesen("click");
    pruefe("Einkauf/DOM: und danach laeuft die Umschaltung normal weiter",
      menge("Spätzlemehl"), "800 g");
  })();

  // Zweimal Abhaken schaltet wieder aus, und aria-checked geht mit.
  var einer = posten()[0];
  var warAn = einer.classList.contains("abgehakt");
  einer.ausloesen("click");
  pruefe("Einkauf/DOM: Abhaken schaltet um, aria-checked folgt",
    [einer.classList.contains("abgehakt"), einer.getAttribute("aria-checked"), einer.getAttribute("role")],
    [!warAn, String(!warAn), "checkbox"]);
})();

// --- Ofen vorheizen als eigener Strang (T-0078) -----------------------
// Eine Stufe ohne Zutaten und ohne Vorstufe fiel bisher aus dem Modell
// und damit aus Plan, Achse, Kopf und Kochmodus: das Gratin endete bei
// 25 statt 65 Minuten. Jetzt traegt sie den Block der Stufe, die auf sie
// wartet.
(function () {
  var r = JSON.parse(fs.readFileSync(path.join(wurzel, "tools/testdaten/kartoffelgratin.json"), "utf8"));
  var m = G.gridModellBauen(r);
  var ofen = m.spalten.filter(function (s) { return s.schritt.id === "s-ofen"; })[0];
  pruefe("T-0078: das Gratin hat keine Meldung", m.probleme, []);
  pruefe("T-0078: der Ofen steht im Modell, ueber dem Block von backen",
    ofen ? [ofen.von, ofen.bis, ofen.start, ofen.ende] : null, [0, 5, 0, 1200]);
  pruefe("T-0078: backen beginnt, wenn der Ofen heiss ist",
    m.spalten.filter(function (s) { return s.schritt.id === "s-backen"; })[0].start, 1200);

  var ziel = DOM.knotenBauen("div");
  ziel.className = "rezept";
  R.rezeptRendern(r, ziel);
  pruefe("T-0078: der Kopf rechnet die Ofenzeit mit",
    ziel.querySelectorAll(".kennzahl").map(function (k) {
      return k.querySelector(".kennzahl-label").textContent + "=" +
             k.querySelector(".kennzahl-wert").textContent;
    }), ["Arbeit=15 Min", "ohne Zutun=50 Min", "gesamt=1 Std 5 Min"]);
  pruefe("T-0078: die Achse endet bei 65 Minuten",
    ziel.querySelector(".zeitachse-ende").textContent, "65 Min");
  var km = K.kochmodusBauen(m, ziel, { vorbereiten: function () {}, abgelaufen: function () {} },
    { an: function () {}, aus: function () {} });
  pruefe("T-0078: der Kochmodus fuehrt den Ofen als erste Stufe",
    km.stufen.map(function (st) { return st.schritt.id; }), ["s-ofen", "s-schneiden", "s-schichten", "s-backen"]);

  // Wartet niemand auf die Stufe, bleibt sie draussen — mit Ausweg.
  var ohneNachfolger = JSON.parse(JSON.stringify(r));
  ohneNachfolger.schritte[3].vorstufen = ["s-schichten"];
  var meldung = G.gridModellBauen(ohneNachfolger).probleme.join(" ");
  pruefe("T-0078: ohne wartende Stufe nennt die Meldung den Ausweg",
    meldung.indexOf('unter "vorstufen" eintragen') > -1, true);

  // Nennt die Stufe nur eine unbekannte Zutat (Tippfehler), ist sie
  // keine Ofenstufe, sondern kaputt — sie darf nicht still einhaengen.
  var vertippt = JSON.parse(JSON.stringify(r));
  vertippt.schritte[0].zutaten = ["z-gibts-nicht"];
  pruefe("T-0078: eine Stufe mit nur unbekannter Zutat bleibt gemeldet",
    G.gridModellBauen(vertippt).probleme.filter(function (p) {
      return p.indexOf("weder neue Zutaten noch eine gueltige Vorstufe") > -1;
    }).length, 1);
})();

// Der Kennzahlenstreifen, wie er wirklich im DOM landet (T-0049).
// Die Rechnung dahinter war geprueft, die Anzeige nicht — auffaellig
// geworden, weil eine Negativprobe an render.js keinen einzigen Test
// umwarf. Genau die Luecke, in der eine korrigierte Formel und ein
// stehengebliebenes Bild nebeneinander leben koennen.
(function () {
  function kacheln(id, ordner) {
    var r = JSON.parse(fs.readFileSync(path.join(ordner || rezeptOrdner, id + ".json"), "utf8"));
    var ziel = DOM.knotenBauen("div");
    ziel.className = "rezept";
    R.rezeptRendern(r, ziel);
    return ziel.querySelectorAll(".kennzahl").map(function (k) {
      return k.querySelector(".kennzahl-label").textContent + "=" +
             k.querySelector(".kennzahl-wert").textContent;
    });
  }
  pruefe("Kennzahlen/DOM: Maultaschen",
    kacheln("maultaschen"),
    ["Arbeit=1 Std", "ohne Zutun=15 Min", "gesamt=1 Std 15 Min"]);
  pruefe("Kennzahlen/DOM: Spaetzle",
    kacheln("spaetzle"),
    ["Arbeit=18 Min", "ohne Zutun=30 Min", "gesamt=48 Min"]);  // Wasser aufsetzen laeuft von allein (T-0084)

  // Die eigentliche Zusage aus T-0053: was der Leser addiert, geht auf.
  // Auf der ANZEIGE geprueft, nicht auf den Rohwerten — dort entsteht der
  // Widerspruch, den jemand sieht.
  function alsMinuten(text) {
    var std = /(\d+)\s*Std/.exec(text), min = /(\d+)\s*Min/.exec(text);
    return (std ? parseInt(std[1], 10) * 60 : 0) + (min ? parseInt(min[1], 10) : 0);
  }
  // Gelesen wird nach Beschriftung, nicht nach Position: bei 0 Minuten
  // laesst render.js die Kachel "ohne Zutun" weg (T-0073). Fehlen darf
  // nur sie — ohne "Arbeit" oder "gesamt" ist die Rechnung kaputt.
  function summenFehler(id, ordner) {
    var w = {};
    kacheln(id, ordner).forEach(function (k) {
      var teil = k.split("=");
      w[teil[0]] = alsMinuten(teil[1]);
    });
    if (w.Arbeit === undefined || w.gesamt === undefined) {
      return id + ": Kachel fehlt (" + Object.keys(w).join(", ") + ")";
    }
    var ohne = w["ohne Zutun"] || 0;
    return w.Arbeit + ohne === w.gesamt
      ? null
      : id + ": " + w.Arbeit + " + " + ohne + " = " + (w.Arbeit + ohne) + " statt " + w.gesamt;
  }
  var widersprueche = dateien.map(function (d) {
    return summenFehler(d.replace(".json", ""), rezeptOrdner);
  }).concat(testdaten.map(function (d) {
    return summenFehler(d.replace(".json", ""), testdatenOrdner);
  })).filter(Boolean);
  pruefe("Kennzahlen/DOM: Arbeit + ohne Zutun ergibt gesamt, in jedem Rezept",
    widersprueche, []);
  // Pfannkuchen zweimal korrigiert: T-0046 nahm die falschen 3 Std auf das
  // Planende zurueck, T-0053 gab dem Fuellen seine 15 Minuten und hob das
  // Planende entsprechend an. 45 + 105 = 150 Min.
  pruefe("Kennzahlen/DOM: Pfannkuchen",
    kacheln("pfannkuchen"),
    ["Arbeit=53 Min", "ohne Zutun=1 Std 37 Min", "gesamt=2 Std 30 Min"]);  // Formen 8 Min Arbeit, Nachgehen von allein (T-0084)
})();

// --- 5a2b. Vorrat als eigene Liste (T-0091) ---------------------------
// Echtes einkaufRendern: der Vorrat steht unter eigener Ueberschrift,
// ohne Mengen, behaelt beim Portionswechsel seine Haken und hat einen
// eigenen Merker-Schluessel. Ohne Vorrat-Zutaten bleibt der Abschnitt
// verborgen.
(function () {
  var sp = JSON.parse(fs.readFileSync(path.join(rezeptOrdner, "spaetzle.json"), "utf8"));
  var mt = JSON.parse(fs.readFileSync(path.join(rezeptOrdner, "maultaschen.json"), "utf8"));
  var ziel = DOM.knotenBauen("div");
  R.einkaufRendern([{ rezept: sp, portionen: 4 }, { rezept: mt, portionen: 4 }], ziel);
  var bereich = ziel.querySelector(".einkauf-vorrat");
  var listen = ziel.querySelectorAll(".einkauf-liste");
  function namen(liste) {
    return liste.querySelectorAll(".posten-name").map(function (n) { return n.textContent; });
  }
  pruefe("Einkauf/DOM/T-0091: Abschnitt mit Ueberschrift, sichtbar",
    [!!bereich, bereich && bereich.querySelector("h2").textContent, bereich && bereich.hidden],
    [true, "Vorrat prüfen", false]);
  pruefe("Einkauf/DOM/T-0091: Vorrat-Posten ohne Menge",
    [namen(listen[1]), listen[1].querySelectorAll(".posten-menge").map(function (m) { return m.textContent; })],
    [["Olivenöl", "Salz", "Schwarzer Pfeffer"], ["", "", ""]]);
  pruefe("Einkauf/DOM/T-0091: kein Salz und kein Wasser im Einkauf",
    namen(listen[0]).filter(function (n) { return n === "Salz" || n === "Wasser"; }), []);
  pruefe("Einkauf/DOM/T-0091: eigener Merker-Schluessel",
    [listen[1].dataset.merker === listen[0].dataset.merker + "|vorrat"], [true]);
  listen[1].querySelectorAll(".einkauf-posten")[1].ausloesen("click");
  ziel.querySelectorAll(".portionen-knopf")[3].ausloesen("click");
  pruefe("Einkauf/DOM/T-0091: Haken im Vorrat ueberlebt den Portionswechsel",
    listen[1].querySelectorAll(".einkauf-posten.abgehakt").map(function (li) {
      return li.querySelector(".posten-name").textContent;
    }), ["Salz"]);

  var ohne = DOM.knotenBauen("div");
  R.einkaufRendern([{ rezept: { id: "x", titel: "X", portionen: 2, zutaten: [
    { id: "z-mehl", name: "Mehl", menge: 100, einheit: "g" }] }, portionen: 2 }], ohne);
  pruefe("Einkauf/DOM/T-0091: ohne Vorrat bleibt der Abschnitt verborgen",
    ohne.querySelector(".einkauf-vorrat").hidden, true);
})();

// --- 5a5b. Die Spaltenbreiten landen wirklich im DOM (T-0055) --------
// breitenAnwenden ist die Stelle, an der das ganze Zeitmass sichtbar
// wird — und sie war in JEDER Pruefung stumm: `tabelle.parentElement`
// kannte die Attrappe nicht, die Funktion stieg an ihrem eigenen
// Waechter aus, und 197 gruene Pruefungen sagten nichts darueber.
// Gemessen: nach rezeptRendern war style.minWidth undefined und alle
// acht col-Breiten ebenfalls.
//
// Diese Pruefungen fassen an, was der Nutzer sieht: die Mindestbreite,
// die Zahl der Spalten, die beiden Zutatenanteile, die Summe der
// Stufenanteile und den sticky-Versatz.
(function () {
  function tabelle(id) {
    var r = JSON.parse(fs.readFileSync(path.join(rezeptOrdner, id + ".json"), "utf8"));
    var ziel = DOM.knotenBauen("div");
    ziel.className = "rezept";
    var m = R.rezeptRendern(r, ziel);
    var t = ziel.querySelector("table");
    return {
      modell: m,
      tabelle: t,
      ziel: ziel,
      breiten: ziel.querySelectorAll("colgroup col").map(function (c) { return c.style.width; })
    };
  }

  var pk = tabelle("pfannkuchen");
  pruefe("Breiten/DOM: die Mindestbreite steht an der Tabelle",
    pk.tabelle.style.minWidth, Z.noetigeBreite(pk.modell.spaltenAnzahl) / 16 + "rem");
  pruefe("Breiten/DOM: und sie ist die gerechnete, nicht irgendeine",
    pk.tabelle.style.minWidth, 862 / 16 + "rem");  // sieben Spalten seit T-0084
  pruefe("Breiten/DOM: eine col je Spalte plus die beiden Zutatenspalten",
    pk.breiten.length, pk.modell.spaltenAnzahl + 2);
  pruefe("Breiten/DOM: keine col bleibt ohne Breite",
    pk.breiten.filter(function (b) { return !b; }), []);
  pruefe("Breiten/DOM: die beiden Zutatenspalten tragen ihren Anteil",
    [pk.breiten[0], pk.breiten[1]],
    [(Z.ZUTATEN[0] * 100).toFixed(3) + "%", (Z.ZUTATEN[1] * 100).toFixed(3) + "%"]);
  // Die Stufen teilen sich exakt den Rest — sonst ist die Tabelle
  // entweder zu schmal oder laeuft ueber.
  pruefe("Breiten/DOM: die Stufenanteile ergeben zusammen den Rest",
    Math.round(pk.breiten.slice(2).reduce(function (a, b) {
      return a + parseFloat(b);
    }, 0) * 100) / 100,
    Math.round((1 - Z.ZUTATEN[0] - Z.ZUTATEN[1]) * 10000) / 100);
  // Der sticky-Versatz muss der TATSAECHLICHEN Breite der Mengenspalte
  // folgen, nicht ihrem Anteil — sonst schiebt sich die Zutatenspalte
  // beim Querscrollen darueber (T-0023/T-0039).
  pruefe("Breiten/DOM: der sticky-Versatz steht als CSS-Variable",
    pk.tabelle.style["--zutat-links"],
    Math.round(Z.spaltenbreiten(
      [0], Z.noetigeBreite(pk.modell.spaltenAnzahl)).mengePx) / 16 + "rem");

  // Und ein zweites Rezept mit anderer Stufenzahl, damit nicht eine
  // zufaellig passende Konstante durchgeht.
  var mtT = tabelle("maultaschen");
  pruefe("Breiten/DOM: andere Stufenzahl, andere Mindestbreite",
    [mtT.tabelle.style.minWidth, mtT.breiten.length], [493 / 16 + "rem", 6]);

  // --- Der Kuerzungsvermerk gehoert der Stufe (T-0056) ---------------
  // Zwei Stufen koennen sich eine Spalte teilen; aufgespannt wird sie von
  // der laengeren. Vorher rechnete der Vermerk mit der Spalte und landete
  // trotzdem an jeder Stufe darin: an "Fuellung mischen" (15 von 90 Min)
  // stand "40 % -> 22 %" — die Zahl der Teigruhe daneben.
  function vermerke(t) {
    var raus = {};
    t.modell.spalten.forEach(function (sp) {
      var td = t.tabelle.querySelector('[data-schritt="' + sp.schritt.id + '"]');
      var k = td && td.querySelector(".kuerzung");
      if (k) raus[sp.schritt.id] = k.textContent;
    });
    return raus;
  }
  var mtVermerke = vermerke(mtT);
  // Seit T-0074 auf einer Skala: Zeit UND Breite als Anteil an der
  // Stufenflaeche. Vorher stand hier die Sollliste ["s-fuellen",
  // "s-teig-ruhen"] und "40 % -> 22 %" — beides war der Skalenfehler
  // selbst: die Fuellung steht mit 27 % Zeit auf 25 % Breite, also
  // massstabsgetreu; die 22 % waren Anteil an der GANZEN Tabelle.
  pruefe("Kuerzung: die Stufe in der geteilten Spalte bekommt keinen fremden Vermerk",
    Object.keys(mtVermerke).sort(), ["s-teig-ruhen"]);
  pruefe("Kuerzung: und die Teigruhe nennt ihren eigenen Anteil",
    mtVermerke["s-teig-ruhen"], "∕∕ Achse gekürzt, 40 % → 29 %");
  // Der kleinste Fall des Skalenfehlers: zwei gleich lange Stufen stehen
  // exakt im Verhaeltnis und sind nicht gekuerzt. Die Gegenprobe, eine
  // wirklich gestauchte lange Stufe, behaelt den Vermerk.
  pruefe("Kuerzung: zwei gleich lange Stufen sind nicht gekuerzt, eine gestauchte lange schon",
    [Z.spaltenbreiten([600, 600], Z.noetigeBreite(2)).gekuerzt,
     Z.spaltenbreiten([3600, 60, 60, 60, 60, 60], Z.noetigeBreite(6)).gekuerzt[0]],
    [[false, false], true]);

  // Ueber alle Rezepte: die genannte Prozentzahl ist immer der Anteil der
  // STUFE an der Summe der Spaltenspannen — derselben Skala, auf der die
  // Breiten stehen. Eine Zahl, die zu einer anderen Stufe gehoert, faellt
  // hier auf, egal in welchem Rezept.
  var falscheZahlen = [];
  dateien.map(function (d) { return d.replace(".json", ""); }).forEach(function (id) {
    var t = tabelle(id);
    var spannen = [];
    t.modell.spalten.forEach(function (sp) {
      var c = sp.spalte;
      if (!spannen[c]) spannen[c] = { von: Infinity, bis: 0 };
      spannen[c].von = Math.min(spannen[c].von, sp.start);
      spannen[c].bis = Math.max(spannen[c].bis, sp.ende);
    });
    var summe = spannen.reduce(function (a, x) { return a + (x.bis - x.von); }, 0);
    var gefunden = vermerke(t);
    t.modell.spalten.forEach(function (sp) {
      var text = gefunden[sp.schritt.id];
      if (!text) return;
      var soll = Math.round((sp.schritt.dauer_s || 0) / summe * 100);
      var ist = parseInt(/(\d+)\s*%/.exec(text)[1], 10);
      if (ist !== soll) {
        falscheZahlen.push(id + "/" + sp.schritt.id + ": nennt " + ist + " %, eigene Dauer sind " + soll + " %");
      }
    });
  });
  pruefe("Kuerzung: die genannte Zahl ist in jedem Rezept die der Stufe selbst",
    falscheZahlen, []);
})();

// --- 5a5d. Die Stufenzelle bleibt eine Zelle (T-0060) ----------------
// Vorher trug das <td> selbst role="button" und ein aria-label aus Titel
// plus Hinweis. Ein aria-label ERSETZT den Namen: Dauer, Temperatur und
// die Marken standen sichtbar da, wurden aber nicht mehr vorgelesen. Und
// die Zelle verlor ihre Rolle im Tabellenraster — in einer Tabelle, die
// die Kodierung des Rezepts IST.
(function () {
  function gerendert(id) {
    var r = JSON.parse(fs.readFileSync(path.join(rezeptOrdner, id + ".json"), "utf8"));
    var ziel = DOM.knotenBauen("div");
    ziel.className = "rezept";
    R.rezeptRendern(r, ziel);
    return ziel;
  }

  var mt = gerendert("maultaschen");
  var zellen = mt.querySelectorAll("td.schritt");
  // Verglichen werden die WERTE, nicht die Knoten: ein Knoten im Vergleich
  // laesst den Testlauf im Fehlerfall abstuerzen, statt zu melden.
  pruefe("Stufenzelle: keine Zelle gibt ihre Rasterrolle auf",
    zellen.map(function (td) { return td.getAttribute("role"); })
          .filter(function (rolle) { return rolle !== null; }), []);
  pruefe("Stufenzelle: und keine ueberschreibt ihren Namen",
    zellen.map(function (td) { return td.getAttribute("aria-label"); })
          .filter(function (name) { return name !== null; }), []);
  pruefe("Stufenzelle: jede tippbare Zelle traegt einen echten Knopf",
    zellen.map(function (td) {
      var b = td.querySelector(".schritt-knopf");
      return b ? b.tagName : null;
    }),
    ["BUTTON", "BUTTON", "BUTTON", "BUTTON", "BUTTON"]);

  // Der Name des Knopfes wird aus denselben Teilen gebaut, die sichtbar
  // dastehen. Genau diese Angaben fielen vorher weg.
  function labelVon(ziel, schrittId) {
    return ziel.querySelector('[data-schritt="' + schrittId + '"]')
               .querySelector(".schritt-knopf").getAttribute("aria-label");
  }
  pruefe("Stufenzelle: die Wartezeit wird mit vorgelesen",
    labelVon(mt, "s-teig-ruhen"),
    "Teig ruhen lassen, 30 Min, läuft von allein — Anweisung anzeigen");
  pruefe("Stufenzelle: die Gleichzeitigkeit auch",
    labelVon(mt, "s-fuellung"),
    "Füllung mischen, 15 Min, nebenher möglich — Anweisung anzeigen");
  pruefe("Stufenzelle: und die Temperatur",
    labelVon(gerendert("pfannkuchen"), "s-backen"),
    "ausbacken, 20 Min, 170 °C — Anweisung anzeigen");

  // Der Knopf muss auch tun, wozu er da ist (T-0038). Das war bis jetzt
  // ungeprueft, weil die Attrappe den Sprung nicht nachbilden konnte.
  var sp = gerendert("spaetzle");
  sp.querySelector('[data-schritt="s-teig"]').querySelector(".schritt-knopf").ausloesen("click");
  var sprungziel = document.getElementById("anweisung-s-teig");
  pruefe("Stufenzelle: der Knopf springt zum Wortlaut und hebt ihn hervor",
    [sprungziel.wurdeAngesprungen, sprungziel.classList.contains("ist-angesprungen")],
    [true, true]);

  // Abgehakt ist ein Zustand, kein Knopfdruck.
  var zutat = sp.querySelectorAll("td.zutat")[0];
  pruefe("Zutatenzelle: als Kontrollkaestchen ausgezeichnet",
    [zutat.getAttribute("role"), zutat.getAttribute("aria-checked")], ["checkbox", "false"]);
  zutat.ausloesen("click");
  pruefe("Zutatenzelle: und der Zustand geht beim Abhaken mit",
    [zutat.getAttribute("aria-checked"), zutat.classList.contains("abgehakt")], ["true", true]);
})();

// --- 5a5c. Kopf und Plan sind dieselbe Rechnung (T-0059) -------------
// Vorher speiste sich der Kopf aus drei Quellen: "Arbeit" aus dem
// JSON-Feld, "ohne Zutun" gerechnet, "gesamt" wieder aus dem JSON. Beide
// Faelle, in denen das auseinanderlaeuft, stehen hier — mit
// zusammengebauten Rezepten, weil der Bestand sie (noch) nicht hat.
(function () {
  function zeige(rezept) {
    var ziel = DOM.knotenBauen("div");
    ziel.className = "rezept";
    R.rezeptRendern(rezept, ziel);
    var kacheln = {};
    ziel.querySelectorAll(".kennzahl").forEach(function (k) {
      kacheln[k.querySelector(".kennzahl-label").textContent] =
        k.querySelector(".kennzahl-wert").textContent;
    });
    var ende = ziel.querySelector(".zeitachse-ende");
    return { kacheln: kacheln, achse: ende ? ende.textContent : null };
  }

  // Fall 1: ein Schritt, den das Grid nicht darstellen kann — zutatenlos
  // und ohne gueltige Vorstufe. grid.js meldet ihn und laesst ihn weg;
  // vorher zaehlte er trotzdem in den Kennzahlen, und der Kopf behauptete
  // 25 Minuten, waehrend die Achse bei 11 endete.
  var mitLoch = {
    id: "t", titel: "t", portionen: 2, zeit_aktiv_s: 60, zeit_gesamt_s: 1500,
    zutaten: [{ id: "z-a", name: "A", menge: 1, einheit: "g" }],
    schritte: [
      { id: "s-ofen", titel: "Ofen vorheizen", anweisung: "", dauer_s: 900,
        unbeaufsichtigt: true, zutaten: [], vorstufen: [] },
      { id: "s-a", titel: "a", anweisung: "", dauer_s: 60, zutaten: ["z-a"], vorstufen: [] },
      { id: "s-b", titel: "backen", anweisung: "", dauer_s: 600,
        unbeaufsichtigt: true, zutaten: [], vorstufen: ["s-a"] }
    ]
  };
  var loch = zeige(mitLoch);
  pruefe("Kennzahlen/DOM: ein nicht darstellbarer Schritt zaehlt auch im Kopf nicht",
    [loch.kacheln["Arbeit"], loch.kacheln["ohne Zutun"], loch.kacheln["gesamt"]],
    ["1 Min", "10 Min", "11 Min"]);
  pruefe("Kennzahlen/DOM: und die Achse sagt dasselbe",
    loch.achse, "11 Min");

  // Fall 2: ein Rezept nutzt den dokumentierten Puffer von zehn Prozent
  // ueber dem Plan (docs/schema.md, docs/konvertierung.md). Der Kopf darf
  // der Achse deswegen nicht widersprechen — beides ist der Plan.
  var mitPuffer = {
    id: "t2", titel: "t2", portionen: 2, zeit_aktiv_s: 660, zeit_gesamt_s: 1320,
    zutaten: [{ id: "z-a", name: "A", menge: 1, einheit: "g" }],
    schritte: [
      { id: "s-a", titel: "a", anweisung: "", dauer_s: 600, zutaten: ["z-a"], vorstufen: [] },
      { id: "s-b", titel: "ruhen", anweisung: "", dauer_s: 600,
        unbeaufsichtigt: true, zutaten: [], vorstufen: ["s-a"] }
    ]
  };
  var puffer = zeige(mitPuffer);
  pruefe("Kennzahlen/DOM: der erlaubte Puffer im JSON verbiegt den Kopf nicht",
    [puffer.kacheln["Arbeit"], puffer.kacheln["ohne Zutun"], puffer.kacheln["gesamt"]],
    ["10 Min", "10 Min", "20 Min"]);
  pruefe("Kennzahlen/DOM: Kopf und Achse bleiben auch dann deckungsgleich",
    puffer.achse, "20 Min");
})();

// --- 5a5h. Karte und Kopf sagen dasselbe (T-0070) --------------------
// Die Uebersichtskarte zeigte `zeit_gesamt_s` aus der Datei, der Kopf
// seit T-0059 den gerechneten Plan. Solange sich beide decken, faellt
// das nicht auf — bei allen fuenf Rezepten des Bestands tun sie das.
// Genau deshalb steht hier ein Rezept, das den erlaubten 10-%-Puffer
// AUSNUTZT: nur daran laesst sich sehen, welche Quelle die Karte liest.
(function () {
  // Plan: 600 + 1800 = 2400 s. Das Feld nennt 2640 (+10 %, erlaubt).
  var gedehnt = {
    schema: 1, id: "puffer-probe", titel: "Pufferprobe", portionen: 2,
    portionen_einheit: "Portionen", zeit_aktiv_s: 600, zeit_gesamt_s: 2640,
    quelle: null,
    zutaten: [{ id: "z-a", name: "A", menge: 1, einheit: "g", notiz: null }],
    schritte: [
      { id: "s-eins", titel: "eins", anweisung: "x", dauer_s: 600, zutaten: ["z-a"], vorstufen: [] },
      { id: "s-zwei", titel: "zwei", anweisung: "y", dauer_s: 1800,
        unbeaufsichtigt: true, zutaten: [], vorstufen: ["s-eins"] }
    ]
  };

  function karteVon(rezepte, titel) {
    var ziel = DOM.knotenBauen("div");
    R.uebersichtRendern(rezepte, ziel);
    var treffer = ziel.querySelectorAll(".rezept-karte").filter(function (k) {
      return k.querySelector(".karte-titel").textContent === titel;
    })[0];
    return treffer ? treffer.querySelector(".karte-fakten").textContent.split(" · ")[0] : null;
  }
  function kopfVon(rezept) {
    var ziel = DOM.knotenBauen("div");
    ziel.className = "rezept";
    R.rezeptRendern(rezept, ziel);
    return ziel.querySelectorAll(".kennzahl").map(function (k) {
      return k.querySelector(".kennzahl-label").textContent === "gesamt"
        ? k.querySelector(".kennzahl-wert").textContent : null;
    }).filter(Boolean)[0];
  }

  // 2400 s Plan = "40 Min"; 2640 s Feld waeren "44 Min".
  pruefe("Karte/Kopf: die Karte zeigt den Plan, nicht das JSON-Feld",
    karteVon([gedehnt], "Pufferprobe"), "40 Min");
  pruefe("Karte/Kopf: und der Kopf sagt dasselbe", kopfVon(gedehnt), "40 Min");

  // Und die Invariante ueber den echten Bestand: was auf der Karte steht,
  // steht auch im Kopf. Die kann kein Rezept zufaellig erfuellen, weil
  // sie beide Wege vergleicht statt einen davon nachzurechnen.
  var alle = dateien.map(function (d) {
    return JSON.parse(fs.readFileSync(path.join(rezeptOrdner, d), "utf8"));
  });
  var abweichungen = alle.map(function (r) {
    var k = karteVon(alle, r.titel), kopf = kopfVon(r);
    return k === kopf ? null : r.id + ": Karte " + k + " gegen Kopf " + kopf;
  }).filter(Boolean);
  pruefe("Karte/Kopf: in jedem Rezept dieselbe Gesamtzeit", abweichungen, []);
})();

// --- 5a6. Zeitachse: Start UND Planende (T-0052) ----------------------
// Alle Marken sind Startzeiten, aber nur die letzte trug eine Einheit —
// und las sich damit als Gesamtdauer. Gemessen war die Luecke beim
// Eierkuchen am groessten: Achse endete auf 35 Min, gesamt sind 60.
// Jetzt traegt die letzte Zelle beides: links weiter den Start ihrer
// Spalte, rechts das Ende des Plans.
(function () {
  function achse(id) {
    var r = JSON.parse(fs.readFileSync(path.join(rezeptOrdner, id + ".json"), "utf8"));
    var ziel = DOM.knotenBauen("div");
    ziel.className = "rezept";
    R.rezeptRendern(r, ziel);
    var marken = ziel.querySelectorAll(".zeitachse-marke");
    return {
      starts: marken.map(function (m) {
        return m.querySelector(".zeitachse-start").textContent;
      }),
      ende: ziel.querySelector(".zeitachse-ende").textContent,
      vorgelesen: marken.map(function (m) { return m.getAttribute("aria-label"); }),
      // Was beim Kopieren herauskommt: nur echte Textknoten.
      kopiert: marken.map(function (m) { return m.textContent; }),
      gesamt: ziel.querySelectorAll(".kennzahl").map(function (k) {
        return k.querySelector(".kennzahl-label").textContent === "gesamt"
          ? k.querySelector(".kennzahl-wert").textContent : null;
      }).filter(Boolean)[0]
    };
  }

  // Keine Marke behauptet mehr eine Summe: alle Starts sind blanke Zahlen.
  pruefe("Zeitachse: Startmarken tragen keine Einheit",
    achse("maultaschen").starts, ["0", "10", "40", "60"]);
  pruefe("Zeitachse: die Startzeit der letzten Stufe bleibt erhalten",
    achse("eierkuchen").starts.slice(-1)[0], "35");

  // Das Planende steht rechts in derselben Zelle — und muss zur Kennzahl
  // passen, sonst widerspricht sich der Kopf wieder selbst.
  pruefe("Zeitachse: Planende beim Eierkuchen", achse("eierkuchen").ende, "60 Min");
  pruefe("Zeitachse: Planende bei den Maultaschen", achse("maultaschen").ende, "75 Min");
  // Vorgelesen bekommt jede Marke ihre Einheit, die letzte zusaetzlich
  // das Planende — als aria-label, damit nichts davon beim Kopieren
  // mitgeht (gemessen: ein versteckter Textknoten wird mitgenommen).
  pruefe("Zeitachse: jede Marke wird mit Einheit vorgelesen",
    achse("maultaschen").vorgelesen,
    ["ab 0 Minuten", "ab 10 Minuten", "ab 40 Minuten",
     "ab 60 Minuten, Planende 75 Minuten"]);
  // Eierkuchen hat eine Marke bei 1 — dort muss der Numerus stimmen.
  pruefe("Zeitachse: Einzahl bei einer Minute",
    achse("eierkuchen").vorgelesen[1], "ab 1 Minute");
  pruefe("Zeitachse: kopiert wird nur, was man sieht",
    achse("maultaschen").kopiert, ["0", "10", "40", "6075 Min"]);

  var abweichungen = dateien.map(function (d) { return d.replace(".json", ""); })
    .map(function (id) {
      var a = achse(id);
      // "1 Std 15 Min" gegen "75 Min" — ueber die Minuten vergleichen.
      var minuten = parseInt(a.ende, 10);
      var k = a.gesamt;
      var std = /(\d+)\s*Std/.exec(k);
      var min = /(\d+)\s*Min/.exec(k);
      var kMinuten = (std ? parseInt(std[1], 10) * 60 : 0) + (min ? parseInt(min[1], 10) : 0);
      return minuten === kMinuten ? null : id + ": Achse " + minuten + " gegen Kennzahl " + kMinuten;
    }).filter(Boolean);
  pruefe("Zeitachse: das Planende deckt sich in jedem Rezept mit der Kennzahl",
    abweichungen, []);
})();

// Isomorphie-Gegenprobe zu T-0044: dieselbe Fehlerklasse im Rezept-Grid.
// Auch dort lebt der Haken nur als Klasse im DOM, und auch dort gibt es
// einen Portionswechsel. Der Weg ist ein anderer (mengenAktualisieren
// schreibt in place statt neu zu bauen) und deshalb heil — aber das war
// vorher nirgends festgehalten.
(function () {
  var sp = JSON.parse(fs.readFileSync(path.join(rezeptOrdner, "spaetzle.json"), "utf8"));
  var ziel = DOM.knotenBauen("div");
  ziel.className = "rezept";
  R.rezeptRendern(sp, ziel);

  var zutaten = ziel.querySelectorAll(".zutat");
  [0, 1].forEach(function (i) { zutaten[i].ausloesen("click"); });
  var hakenVorher = ziel.querySelectorAll(".abgehakt").length;
  var mengeVorher = ziel.querySelectorAll(".menge")[0].textContent;
  pruefe("Grid: zwei Zeilen abgehakt (beide Ansichten, Menge + Zutat)", hakenVorher, 8);

  ziel.querySelectorAll(".portionen-knopf")[3].ausloesen("click");
  pruefe("Grid: Haken ueberleben den Portionswechsel",
    ziel.querySelectorAll(".abgehakt").length, hakenVorher);
  pruefe("Grid: Mengen werden dabei verdoppelt",
    [mengeVorher, ziel.querySelectorAll(".menge")[0].textContent], ["400 g", "800 g"]);
})();

// Und der Abgleich selbst: weggefallene Posten verschwinden, neue kommen
// dazu, die Reihenfolge stimmt, und wer bleibt, behaelt seinen Knoten.
(function () {
  var liste = DOM.knotenBauen("ul");
  function schreiben(namen) {
    R.postenSchreiben(liste, namen.map(function (n) {
      return { schluessel: n + "|g|skaliert", name: n, einheit: "g", menge: 100,
               menge_bis: null, mengenlos: false, fix: false, quellen: ["X"] };
    }));
  }
  function namen() {
    return liste.children.map(function (li) {
      return li.querySelector(".posten-name").textContent;
    });
  }
  schreiben(["Butter", "Mehl", "Zucker"]);
  var mehlKnoten = liste.children[1];
  mehlKnoten.classList.add("abgehakt");

  schreiben(["Apfel", "Mehl", "Zimt"]);
  pruefe("Einkauf/Abgleich: Reihenfolge nach dem Wechsel",
    namen(), ["Apfel", "Mehl", "Zimt"]);
  pruefe("Einkauf/Abgleich: der bleibende Posten behaelt Knoten und Haken",
    [liste.children[1] === mehlKnoten, mehlKnoten.classList.contains("abgehakt")],
    [true, true]);

  schreiben([]);
  pruefe("Einkauf/Abgleich: leere Liste raeumt alles weg", liste.children.length, 0);
})();

// --- 5a3. Trennzeichen stehen im Text, nicht im Stylesheet (T-0043) ---
// Die Serie T-0037 / Quellenzeile / T-0042 hatte dreimal dieselbe
// Ursache: CSS malte eine Trennung, die der Text nicht enthielt — beim
// Kopieren klebten die Woerter zusammen. Beim Umbau der Quellenzeile
// wurde der Textknoten ergaenzt und die alte CSS-Regel stehen gelassen;
// seitdem stand dort ein Gedankenstrich doppelt, sichtbar im Omelett.
//
// Zwei Pruefungen: der gerenderte Text darf den Strich nur einmal haben,
// und im Stylesheet darf kein `content` mit sichtbarem Text stehen,
// ausser den bewusst behaltenen. Wer einen neuen anlegt, faellt hier auf
// und muss sich entscheiden.
(function () {
  var om = JSON.parse(fs.readFileSync(path.join(rezeptOrdner, "omelett-mit-pilzen.json"), "utf8"));
  var ziel = DOM.knotenBauen("div");
  R.rezeptRendern(om, ziel);
  var quelle = ziel.querySelector(".quelle");
  var striche = (quelle.textContent.match(/—/g) || []).length;
  // Einer trennt Titel und Autor, einer den Hinweis.
  pruefe("Quelle: Gedankenstriche im gerenderten Text", striche, 2);

  var css = fs.readFileSync(path.join(wurzel, "css/stil.css"), "utf8");
  var erlaubt = [".zurueck-link::before"];  // rein dekorativer Pfeil
  var mitInhalt = [];
  css.replace(/([^{}]+)\{([^}]*)\}/g, function (_, auswahl, block) {
    var treffer = block.match(/(^|[;\s])content:\s*("[^"]*"|'[^']*')/);
    if (!treffer) return "";
    var text = treffer[2].slice(1, -1).trim();
    if (text) mitInhalt.push(auswahl.trim());
    return "";
  });
  pruefe("CSS: kein Pseudo-Inhalt ausser den bewusst behaltenen",
    mitInhalt.filter(function (a) { return erlaubt.indexOf(a) === -1; }), []);

  // --- Druck (T-0065) ------------------------------------------------
  // Das hier ist eine QUELLTEXT-Pruefung, und sie weiss das: ohne
  // Browser laesst sich kein Druckbild messen. Sie haelt genau die eine
  // Kopplung fest, die man beim Aendern uebersieht — die Mindestbreite
  // steht als INLINE-Stil an der Tabelle (render.js, breitenAnwenden),
  // und nur `!important` kommt dagegen an. Faellt das weg, laeuft die
  // Tabelle ueber den Seitenrand und wird abgeschnitten; auf dem
  // Bildschirm sieht man davon nichts. Das Druckbild selbst wurde im
  // Browser nachgesehen.
  // --- `hidden` muss verbergen (T-0067) ------------------------------
  // Auch das ist eine Quelltext-Pruefung, und auch sie weiss das. Der
  // Befund kam aus dem Browser: `.einkauf-leiste` hatte `display: flex`,
  // der Code setzte `hidden = true`, und die Leiste stand trotzdem da —
  // die Regel des Browsers verliert gegen jede eigene. Die Attrappe kennt
  // kein CSS und sah nur `hidden === true`.
  //
  // Statt an jeder Klasse einzeln steht die Gegenregel einmal global.
  // Diese Pruefung haelt fest, dass sie da ist; wer sie entfernt, macht
  // jedes `hidden` im Projekt lautlos wirkungslos.
  pruefe("CSS: hidden verbirgt wirklich",
    /\[hidden\]\s*\{[^}]*display:\s*none\s*!important/.test(css), true);

  var druck = /@media\s+print\s*\{/.test(css);
  pruefe("Druck: es gibt ueberhaupt Druckregeln", druck, true);
  pruefe("Druck: die Mindestbreite der Tabelle wird ueberstimmt",
    /min-width:\s*0\s*!important/.test(css), true);
  // Beide Ansichten stehen im DOM. Welche gedruckt wird, darf nicht von
  // der Seitenbreite abhaengen, die der Drucker gerade meldet.
  pruefe("Druck: genau eine der beiden Ansichten wird gedruckt",
    [/\.stufenliste\s*\{\s*display:\s*none\s*!important/.test(css),
     /\.grid-rahmen\s*\{\s*display:\s*block\s*!important/.test(css)],
    [true, true]);
})();

// --- 5a4. Wo .gefaess wirklich steht (T-0048) -------------------------
// Bis T-0048 stand im Stylesheet `.untertitel + .gefaess` mit einer
// negativen Marge und einem Kommentar, der ein Layout beschrieb, das es
// seit T-0039.3 nicht mehr gibt: die Ausstattung sitzt in
// section.rezept-anhang unter dem Grid, nie direkt hinter dem Untertitel.
// Gemessen ueber alle Rezepte: fuenf .gefaess-Elemente, null Treffer.
// Diese Pruefung haelt den Zustand fest — zieht jemand die Ausstattung
// zurueck nach oben, faellt es hier auf und nicht erst am Abstand.
(function () {
  // `gefaess` ist laut Schema optional (T-0073): gezaehlt wird gegen die
  // Rezepte, die eines angeben — und eines ohne darf keines zeigen.
  var stellen = [], mitGefaess = 0;
  zuPruefen.forEach(function (eintrag) {
    var r = JSON.parse(fs.readFileSync(path.join(eintrag.ordner, eintrag.datei), "utf8"));
    if (r.gefaess) mitGefaess++;
    var ziel = DOM.knotenBauen("div");
    ziel.className = "rezept";
    R.rezeptRendern(r, ziel);
    ziel.querySelectorAll(".gefaess").forEach(function (g) {
      var geschwister = g.elternteil.children;
      var davor = geschwister[geschwister.indexOf(g) - 1];
      stellen.push({
        eltern: g.elternteil.className,
        davorUntertitel: !!(davor && davor.classList.contains("untertitel"))
      });
    });
  });
  pruefe("Ausstattung: genau eine je Rezept mit gefaess, keine ohne",
    stellen.length, mitGefaess);
  pruefe("Ausstattung: steht in .rezept-anhang, nie hinter dem Untertitel",
    stellen.filter(function (o) {
      return o.eltern !== "rezept-anhang" || o.davorUntertitel;
    }), []);
})();

// --- 5a5. Kochleiste ist eine Live-Region (T-0051) --------------------
// Im Kochmodus ist das ganze Feedback reine Textaenderung: "Schritt 3 von
// 6", die neue Anweisung, das Ablaufen der Uhr. Ohne aria-live sagt ein
// Screenreader davon nichts — und der Countdown-Alarm, der einzige Grund
// fuer den Timer, ist fuer blinde Nutzer schlicht nicht da. Im ganzen
// Repo gab es bis T-0051 kein einziges aria-live.
(function () {
  var sp = JSON.parse(fs.readFileSync(path.join(rezeptOrdner, "spaetzle.json"), "utf8"));
  var ziel = DOM.knotenBauen("div");
  ziel.className = "rezept";
  R.rezeptRendern(sp, ziel);
  var km = K.kochmodusBauen(G.gridModellBauen(sp), ziel);
  km.starten();

  var leiste = document.body.querySelector(".koch-leiste");
  var text = leiste.querySelector(".koch-text");
  pruefe("Kochleiste: Schrittwechsel wird angesagt",
    [text.getAttribute("aria-live"), text.getAttribute("aria-atomic")],
    ["polite", "true"]);
  pruefe("Kochleiste: die Uhr ist als Timer ausgezeichnet",
    leiste.querySelector(".koch-uhr").getAttribute("role"), "timer");
  // Die Uhr selbst darf NICHT live sein — sonst liest der Screenreader
  // jede Sekunde vor. Angesagt wird nur das Ablaufen, einmal.
  pruefe("Kochleiste: die Uhr tickt nicht in die Ansage",
    leiste.querySelector(".koch-uhr").getAttribute("aria-live"), null);

  var alarm = leiste.querySelector(".koch-alarm");
  pruefe("Kochleiste: es gibt eine Statuszeile fuer den Ablauf",
    alarm.getAttribute("role"), "status");
  pruefe("Kochleiste: sie schweigt, solange nichts abgelaufen ist",
    alarm.textContent, "");

  // Timer starten, Wanduhr ueber das Ende schieben, den Tick von Hand
  // ausloesen — genau der Ablauf im gedrosselten Tab. Ein zweiter
  // Knopfdruck taete es NICHT: der startet nach Ablauf wieder von vorn.
  var echtInterval = globalThis.setInterval, echtClear = globalThis.clearInterval;
  var tick = null;
  globalThis.setInterval = function (fn) { tick = fn; return 1; };
  globalThis.clearInterval = function () {};
  km.timerUmschalten();
  var echteUhr = Date.now;
  Date.now = function () { return echteUhr() + 999999; };
  tick();
  Date.now = echteUhr;
  globalThis.setInterval = echtInterval;
  globalThis.clearInterval = echtClear;

  pruefe("Kochleiste: abgelaufen wird einmal angesagt",
    leiste.querySelector(".koch-alarm").textContent, "Zeit abgelaufen");

  km.beenden();
})();

// --- 5a5e. Der Timer meldet sich (T-0063) ----------------------------
// Die Uhr rechnete seit T-0045 richtig — sie sagte nur niemandem
// Bescheid. Beim Kochen liegt das Telefon mit dem Display nach unten
// neben dem Herd; ein Timer, den man ansehen muss, ist keiner.
//
// Geprueft wird nicht der Ton (den gibt es headless nicht), sondern das
// Verhalten: kommt der Alarm, kommt er GENAU EINMAL, und bleibt der
// Bildschirm nur waehrend des Kochens wach.
(function () {
  var sp = JSON.parse(fs.readFileSync(path.join(rezeptOrdner, "spaetzle.json"), "utf8"));
  var ziel = DOM.knotenBauen("div");
  ziel.className = "rezept";
  R.rezeptRendern(sp, ziel);

  var gezaehlt = { vorbereitet: 0, alarm: 0, wachAn: 0, wachAus: 0 };
  var geber = {
    vorbereiten: function () { gezaehlt.vorbereitet++; },
    abgelaufen: function () { gezaehlt.alarm++; }
  };
  var wachhalter = {
    an: function () { gezaehlt.wachAn++; },
    aus: function () { gezaehlt.wachAus++; }
  };

  var km = K.kochmodusBauen(G.gridModellBauen(sp), ziel, geber, wachhalter);
  km.starten();
  pruefe("Alarm: der Bildschirm wird beim Start wachgehalten",
    [gezaehlt.wachAn, gezaehlt.wachAus], [1, 0]);
  pruefe("Alarm: vor dem Start ist nichts zu melden", gezaehlt.alarm, 0);

  // Timer starten und die Wanduhr ueber das Ende schieben — derselbe
  // Ablauf wie im gedrosselten Tab.
  var echtInterval = globalThis.setInterval, echtClear = globalThis.clearInterval;
  var tick = null;
  globalThis.setInterval = function (fn) { tick = fn; return 1; };
  globalThis.clearInterval = function () {};
  km.timerUmschalten();
  pruefe("Alarm: der Start bereitet den Ton vor (die Nutzergeste)",
    gezaehlt.vorbereitet, 1);
  pruefe("Alarm: solange die Zeit laeuft, schweigt er", gezaehlt.alarm, 0);

  var echteUhr = Date.now;
  Date.now = function () { return echteUhr() + 999999; };
  tick();
  pruefe("Alarm: beim Ablaufen kommt er", gezaehlt.alarm, 1);
  // Und zwar einmal. Im Hintergrund-Tab holt der naechste Tick die
  // Wanduhr nach — er darf den Alarm nicht wiederholen.
  tick();
  tick();
  pruefe("Alarm: weitere Ticks wiederholen ihn nicht", gezaehlt.alarm, 1);
  Date.now = echteUhr;
  globalThis.setInterval = echtInterval;
  globalThis.clearInterval = echtClear;

  km.beenden();
  pruefe("Alarm: nach dem Beenden darf der Bildschirm wieder ausgehen",
    [gezaehlt.wachAn, gezaehlt.wachAus], [1, 1]);

  // Die eingebauten Geber duerfen in einer Umgebung ohne Vibration, ohne
  // Ton und ohne Wake Lock nicht werfen — sonst reisst der Kochmodus an
  // einer Zugabe ab. Genau diese Umgebung ist hier.
  var echt = K.signalgeberBauen();
  var geworfen = null;
  try { echt.vorbereiten(); echt.abgelaufen(); } catch (e) { geworfen = e.message; }
  var wach = K.wachhalterBauen();
  try { wach.an(); wach.aus(); } catch (e) { geworfen = e.message; }
  pruefe("Alarm: ohne Vibration, Ton und Wake Lock wirft nichts", geworfen, null);
})();

// --- Kochmodus: Fokus, Tastatur, Wachhalter, Ton (T-0076) -------------
(function () {
  var sp = JSON.parse(fs.readFileSync(path.join(rezeptOrdner, "spaetzle.json"), "utf8"));
  var ziel = DOM.knotenBauen("div");
  R.rezeptRendern(sp, ziel);
  var tasten = [];
  var echtAdd = document.addEventListener, echtRemove = document.removeEventListener;
  document.addEventListener = function (art, fn) { if (art === "keydown") tasten.push(fn); };
  document.removeEventListener = function (art, fn) {
    if (art === "keydown") tasten = tasten.filter(function (f) { return f !== fn; });
  };
  var startKnopf = ziel.querySelector(".koch-start");
  startKnopf.focus();
  startKnopf.ausloesen("click");
  pruefe("Kochmodus/T-0076: beim Start geht der Fokus auf Weiter",
    document.activeElement && document.activeElement.textContent, "Weiter");
  var zaehler = function () { return document.body.querySelector(".koch-zaehler").textContent; };
  var vorher = zaehler();
  function taste(e) {
    e.preventDefault = function () {};
    tasten.slice().forEach(function (fn) { fn(e); });
  }
  taste({ key: "ArrowRight", altKey: true });
  taste({ key: "ArrowRight", metaKey: true });
  pruefe("Kochmodus/T-0076: Pfeil mit Modifier gehoert dem Browser", zaehler(), vorher);
  taste({ key: "ArrowRight", repeat: true });
  pruefe("Kochmodus/T-0076: eine gehaltene Taste blaettert nicht", zaehler(), vorher);
  taste({ key: "ArrowRight" });
  pruefe("Kochmodus/T-0076: der blanke Pfeil blaettert weiter (Gegenprobe)",
    zaehler() !== vorher, true);
  taste({ key: "Escape" });
  pruefe("Kochmodus/T-0076: nach dem Beenden steht der Fokus wieder auf dem Startknopf",
    document.activeElement === startKnopf, true);
  document.addEventListener = echtAdd;
  document.removeEventListener = echtRemove;
  document.activeElement = document.body;
})();

(function () {
  // Wake Lock mit steuerbarem Promise: `einloesen` liefert die Sperre aus.
  var anfragen = 0, offen = null, freigegeben = 0, sicht = null;
  function sentinel() {
    var hoerer = null;
    return {
      released: false,
      release: function () { this.released = true; freigegeben++; if (hoerer) hoerer(); },
      addEventListener: function (art, fn) { if (art === "release") hoerer = fn; },
      browserGibtFrei: function () { this.released = true; if (hoerer) hoerer(); }
    };
  }
  var nav = { wakeLock: { request: function () {
    anfragen++;
    return { then: function (ok) { offen = ok; } };
  } } };
  var doc = {
    visibilityState: "visible",
    addEventListener: function (art, fn) { if (art === "visibilitychange") sicht = fn; },
    removeEventListener: function (art, fn) { if (sicht === fn) sicht = null; }
  };
  function einloesen() { var s = sentinel(); var f = offen; offen = null; f(s); return s; }

  var w = K.wachhalterBauen(nav, doc);
  w.an();
  var erste = einloesen();
  erste.browserGibtFrei();
  doc.visibilityState = "hidden"; sicht();
  pruefe("Wachhalter/T-0076: verborgen wird nichts angefordert", anfragen, 1);
  doc.visibilityState = "visible"; sicht();
  pruefe("Wachhalter/T-0076: nach dem Zurueckkommen neu angefordert", anfragen, 2);
  einloesen();
  w.aus();
  pruefe("Wachhalter/T-0076: Beenden gibt frei und hoert nicht mehr zu",
    [freigegeben, sicht], [1, null]);

  // Beenden, bevor das Promise kommt: die spaete Sperre geht sofort zurueck.
  var w2 = K.wachhalterBauen(nav, doc);
  freigegeben = 0;
  w2.an();
  w2.aus();
  var spaet = einloesen();
  pruefe("Wachhalter/T-0076: eine nach dem Beenden eintreffende Sperre wird freigegeben",
    spaet.released, true);
})();

(function () {
  // Ton: beim Alarm wird ein unterbrochener Kontext wieder angeworfen.
  var resumes = 0;
  function FakeAC() {
    this.state = "running"; this.currentTime = 0; this.destination = {};
  }
  FakeAC.prototype.resume = function () { resumes++; this.state = "running"; };
  FakeAC.prototype.createOscillator = function () {
    return { frequency: {}, connect: function () {}, start: function () {}, stop: function () {} };
  };
  FakeAC.prototype.createGain = function () {
    return { gain: { exponentialRampToValueAtTime: function () {} }, connect: function () {} };
  };
  var alt = globalThis.AudioContext;
  globalThis.AudioContext = FakeAC;
  var g = K.signalgeberBauen();
  g.vorbereiten();               // Kontext entsteht, laeuft
  var k = null;
  globalThis.AudioContext = function () { k = new FakeAC(); return k; };
  var g2 = K.signalgeberBauen();
  g2.vorbereiten();
  k.state = "interrupted";       // iOS nach dem Sperren
  resumes = 0;
  g2.abgelaufen();
  pruefe("Signal/T-0076: der Alarm wirft einen unterbrochenen Tonkontext wieder an", resumes, 1);
  k.state = "running"; resumes = 0;
  g2.abgelaufen();
  pruefe("Signal/T-0076: ein laufender Kontext wird in Ruhe gelassen", resumes, 0);
  globalThis.AudioContext = alt;
  if (alt === undefined) delete globalThis.AudioContext;
})();

// Isomorphie-Fund zu T-0051: dieselbe Klasse in der Uebersicht. Beim
// Anhaken eines Rezepts taucht die Leiste "N Rezepte gewaehlt" auf —
// eine Zustandsaenderung, die vorher nur zu sehen war.
(function () {
  var rezepte = dateien.map(function (d) {
    return JSON.parse(fs.readFileSync(path.join(rezeptOrdner, d), "utf8"));
  });
  var ziel = DOM.knotenBauen("div");
  R.uebersichtRendern(rezepte, ziel);
  // Seit T-0081 aus einem eigenen, immer sichtbaren Knoten: der Zaehler
  // selbst taucht im selben Zug erst auf, und das bleibt meist stumm.
  var ansage = ziel.querySelector(".nur-vorlesen");
  var vorher = ansage.textContent;
  var kasten = ziel.querySelectorAll("input")[0];
  kasten.checked = true;
  kasten.ausloesen("change");
  pruefe("Uebersicht: der Auswahlzaehler wird angesagt, aber nicht beim Aufbau",
    [ansage.getAttribute("role"), ansage.hidden, vorher, ansage.textContent],
    ["status", false, "", "1 Rezept gewählt"]);
  pruefe("Uebersicht/T-0081: jedes Kaestchen nennt sein Rezept",
    ziel.querySelectorAll("input").map(function (k) { return k.getAttribute("aria-label"); }),
    rezepte.map(function (r) { return "Für die Einkaufsliste: " + r.titel; }));
})();

// --- 5a5h2. Barrierefreiheit (T-0081) --------------------------------
(function () {
  var css = fs.readFileSync(path.join(wurzel, "css/stil.css"), "utf8");

  // Kontraste aus den Tokens gerechnet, wie WCAG 2.1 es vorschreibt. Wer
  // eine Farbe aendert, sieht hier sofort, welche Paarung darunter leidet.
  function tokens(block) {
    var t = {};
    block.replace(/--([a-z0-9-]+):\s*(#[0-9a-f]{6}|var\(--([a-z0-9-]+)\))/g, function (_, name, wert, verweis) {
      t[name] = verweis ? t[verweis] : wert;   // Verweise stehen hinter ihrem Ziel
    });
    return t;
  }
  var bloecke = css.match(/:root\s*\{[^}]*\}/g);
  var hell = tokens(bloecke[0]);
  var dunkel = Object.assign({}, hell, tokens(bloecke[1]));
  function helligkeit(hex) {
    var k = [1, 3, 5].map(function (i) {
      var c = parseInt(hex.substr(i, 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * k[0] + 0.7152 * k[1] + 0.0722 * k[2];
  }
  function kontrast(a, b) {
    var x = helligkeit(a), y = helligkeit(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }
  var paare = [];
  ["papier", "karte", "flaeche2"].forEach(function (f) {
    ["tinte", "tinte2", "gedaempft", "akzent"].forEach(function (v) { paare.push([v, f, 4.5]); });
  });
  paare.push(["tinte", "segment", 4.5], ["tinte", "akzent-flaeche", 4.5], ["tinte", "warnung-flaeche", 4.5],
    ["gedaempft", "warnung-flaeche", 4.5], ["ruhe-tinte", "block-ruhe", 4.5], ["gitter", "karte", 3]);
  function zuSchwach(t) {
    return paare.filter(function (p) { return !(kontrast(t[p[0]], t[p[1]]) >= p[2]); })
      .map(function (p) { return p[0] + "/" + p[1] + " " + kontrast(t[p[0]], t[p[1]]).toFixed(2); });
  }
  pruefe("Kontrast/T-0081: der Rechner kennt Schwarz auf Weiss", kontrast("#000000", "#ffffff").toFixed(1), "21.0");
  pruefe("Kontrast/T-0081: Schrift und Gitter hell", zuSchwach(hell), []);
  pruefe("Kontrast/T-0081: Schrift und Gitter dunkel", zuSchwach(dunkel), []);

  // Auf Papier gilt kein Dunkelmodus (T-0065): jeder Ton, den er aendert,
  // muss im Druckblock wieder hell werden (T-0082, `--segment` fehlte).
  var druck = tokens(css.slice(css.indexOf("@media print")).match(/:root\s*\{[^}]*\}/)[0]);
  pruefe("CSS/T-0082: der Druck nimmt jeden Ton des Dunkelmodus zurueck",
    Object.keys(tokens(bloecke[1])).filter(function (n) { return !druck[n]; }), []);

  // Zwei Quelltext-Pruefungen, im Browser gemessen und hier festgehalten:
  // Links ohne eigene Farbe standen dunkel mit 2,2:1 da, und Schrift in px
  // folgt der Schriftgroesse des Browsers nicht.
  pruefe("CSS/T-0081: Links haben eine eigene Farbe", /(^|\n)a\s*\{[^}]*color:\s*var\(--akzent\)/.test(css), true);
  var pxSchrift = [];
  css.replace(/([^{}]+)\{([^{}]*)\}/g, function (_, auswahl, block) {
    if (/font(-size)?:[^;]*\d(\.\d+)?px/.test(block)) pxSchrift.push(auswahl.trim());
    return "";
  });
  pruefe("CSS/T-0081: keine Schriftgroesse in px", pxSchrift, []);
  // Schwellen in em wachsen mit der Schrift (T-0082): bei doppelter
  // Browser-Schrift kommt die Stufenliste schon unter 1200 px.
  pruefe("CSS/T-0082: keine Breitenschwelle in px",
    (css.match(/@media[^{]*width:\s*[\d.]+px/g) || []), []);

  function bauen(id) {
    var r = JSON.parse(fs.readFileSync(path.join(rezeptOrdner, id + ".json"), "utf8"));
    var ziel = DOM.knotenBauen("div");
    ziel.className = "rezept";
    return { ziel: ziel, modell: R.rezeptRendern(r, ziel) };
  }
  function namen(ziel, auswahl) {
    return ziel.querySelectorAll(auswahl).map(function (k) { return k.getAttribute("aria-label"); });
  }
  var sp = bauen("spaetzle"), ziel = sp.ziel;

  // Der Sprung nimmt den Fokus mit und faehrt nur, wer Fahrt mag.
  var anweisung = document.getElementById("anweisung-s-teig");
  var knopf = ziel.querySelector('[data-schritt="s-teig"]').querySelector(".schritt-knopf");
  var echtMM = globalThis.matchMedia;
  globalThis.matchMedia = function (q) { return { matches: /reduce/.test(q) }; };
  knopf.ausloesen("click");
  var ruhig = anweisung.angesprungenMit.behavior;
  globalThis.matchMedia = function () { return { matches: false }; };
  knopf.ausloesen("click");
  globalThis.matchMedia = echtMM;
  pruefe("Sprung/T-0081: reduzierte Bewegung springt, sonst wird gerollt",
    [ruhig, anweisung.angesprungenMit.behavior], ["auto", "smooth"]);
  pruefe("Sprung/T-0081: der Fokus steht auf dem Wortlaut",
    [document.activeElement === anweisung, anweisung.tabIndex], [true, -1]);

  // Und zurueck (T-0093): zur ersten Zutat der Stufe, nicht zur Zelle, die
  // hoeher sein kann als der Schirm. "schwenken" ist so ein Fall: die
  // eigene Zutat steht ganz unten.
  function rueckweg(schrittId) {
    var zeilen = sp.modell.spalten.filter(function (s) { return s.schritt.id === schrittId; })[0].eigeneZeilen;
    var zelle = ziel.querySelector('[data-schritt="' + schrittId + '"]');
    var zutat = zeilen.length
      ? ziel.querySelector('.grid .zutat[data-zeile="' + Math.min.apply(null, zeilen) + '"]') : null;
    var link = document.getElementById("anweisung-" + schrittId).querySelector(".zur-tabelle");
    link.ausloesen("click");
    return [link.tagName, link.getAttribute("aria-label"),
            zutat && zutat.wurdeAngesprungen, zelle.wurdeAngesprungen,
            document.activeElement === zelle.querySelector(".schritt-knopf")];
  }
  pruefe("Ruecksprung/T-0093: rollt zur Zutat, Fokus auf der Stufe", rueckweg("s-schwenken"),
    ["BUTTON", "zur Tabelle: schwenken", true, false, true]);
  pruefe("Ruecksprung/T-0093: ohne eigene Zutat rollt er zur Stufe", rueckweg("s-ruhen"),
    ["BUTTON", "zur Tabelle: ruhen lassen", null, true, true]);
  document.activeElement = document.body;

  var wahl = ziel.querySelector(".portionen-wahl");
  pruefe("Portionen/T-0081: die Gruppe nennt das Rezept, der Knopf die Einheit",
    [wahl.getAttribute("role"), wahl.getAttribute("aria-label"),
     namen(wahl, ".portionen-knopf")[0]],
    ["group", "Menge für Spätzle", wahl.querySelector(".portionen-knopf").textContent + " Portionen"]);

  var kopf = [".zeitachse-menge", ".zeitachse-label"].map(function (k) { return ziel.querySelector(k); });
  pruefe("Tabelle/T-0081: Name und Spaltenkoepfe",
    [ziel.querySelector("table").getAttribute("aria-label"),
     kopf.map(function (k) { return [k.tagName, k.getAttribute("aria-label"), k.scope]; })],
    ["Ablauf: Spätzle", [["TH", "Menge", "col"], ["TH", "Zutat", "col"]]]);

  var stufen = ziel.querySelector(".stufenliste").querySelectorAll(".schritt-titel");
  pruefe("Stufenliste/T-0081: jede Stufe hat eine Ueberschrift",
    [stufen.length, stufen.filter(function (k) { return k.tagName !== "H2"; }).length],
    [sp.modell.rezept.schritte.length, 0]);

  // Dieselbe Angabe in jeder Ansicht (T-0085): Tabelle, Stufenliste und
  // Kochleiste nehmen sie aus js/dom.js.
  var pk = bauen("pfannkuchen");
  function angabe(wurzel, auswahl) {
    return wurzel.querySelectorAll(auswahl).map(function (k) { return k.textContent; });
  }
  var pkKoch = K.kochmodusBauen(pk.modell, pk.ziel), grad = [];
  pkKoch.starten();
  var leiste = document.body.querySelector(".koch-leiste");
  pk.modell.spalten.forEach(function (s) {
    var t = leiste.querySelector(".koch-temperatur");
    if (!t.hidden) grad.push(t.textContent);
    leiste.querySelectorAll(".koch-knopf-haupt").filter(function (k) { return k.textContent === "Weiter"; })[0].ausloesen("click");
  });
  pkKoch.beenden();
  pruefe("Ansichten/T-0085: die Temperatur steht in Tabelle, Liste und Kochleiste",
    [angabe(pk.ziel, "td .schritt-temperatur"), angabe(pk.ziel, ".stufe .schritt-temperatur"), grad],
    [["170 °C"], ["170 °C"], ["170 °C"]]);
  var spTab = bauen("spaetzle").ziel;
  function zutaten(auswahl) {
    return spTab.querySelectorAll(auswahl).map(function (k) { return k.textContent; }).sort();
  }
  pruefe("Ansichten/T-0085: jede Zutat steht in beiden Ansichten gleich da, mit fix und Notiz",
    [zutaten(".grid .zutat"), zutaten(".grid .zutat").indexOf("Salz fix für das Kochwasser") > -1],
    [zutaten(".stufenliste .zutat"), true]);

  // Die Untergrenzen der Zutatenspalten stehen in zeitmass.js (px) und in
  // stil.css (rem). Laufen sie auseinander, wird "400 g" wieder gekappt
  // (T-0039) oder die Zutat schiebt sich ueber die Menge.
  function rem(muster) { return Number((css.match(muster) || [])[1]) * 16; }
  pruefe("CSS/T-0085: Zutatenspalten so breit wie in zeitmass.js, sticky-Versatz ebenso",
    [rem(/col:nth-child\(1\) \{ width: ([\d.]+)rem/), rem(/col:nth-child\(2\) \{ width: ([\d.]+)rem/),
     rem(/--zutat-links: ([\d.]+)rem/)],
    [Z.ZUTATEN_MIN_PX[0], Z.ZUTATEN_MIN_PX[1], Z.ZUTATEN_MIN_PX[0]]);

  // Verstaendlich ohne Vorwissen (T-0082).
  var mt = bauen("maultaschen").ziel;
  pruefe("Stufenliste/T-0082: Marken und Zusammenlauf ohne Fachwort",
    [mt.querySelectorAll(".marke-strang").map(function (k) { return k.textContent; }),
     mt.querySelector(".stufe-zulauf").textContent],
    [["┌ neuer Teil"], "⤙ Hier kommt zusammen: „Teig ruhen lassen“ (aus 4 Zutaten) + „Füllung mischen“ (aus 12 Zutaten)"]);
  var hilfe = mt.querySelector(".lesehilfe");
  pruefe("Lesehilfe/T-0082: zugeklappt vor dem Rezept, je Ansicht ein eigener Absatz",
    [hilfe.tagName, hilfe.getAttribute("open"), hilfe.querySelectorAll(".nur-tabelle").length,
     hilfe.querySelectorAll(".nur-liste").length,
     mt.children.indexOf(hilfe) < mt.children.indexOf(mt.querySelector(".grid-rahmen"))],
    ["DETAILS", null, 1, 1, true]);

  // Kopplung per Tastatur: gleiche Antwort wie beim Ueberfahren.
  var zelle = ziel.querySelector('[data-schritt="s-teig"]');
  function gekoppelt() { return ziel.querySelectorAll(".gekoppelt").length > 0; }
  zelle.querySelector(".schritt-knopf").ausloesen("click");   // die Festsetzung von oben loesen
  var vorFokus = gekoppelt();
  zelle.ausloesen("focusin");
  var mitFokus = gekoppelt();
  zelle.ausloesen("focusout");
  pruefe("Kopplung/T-0081: der Fokus koppelt und loest wieder", [vorFokus, mitFokus, gekoppelt()], [false, true, false]);

  // Kochmodus: die aktive Stufe ist nicht nur an der Deckkraft zu sehen.
  var km = K.kochmodusBauen(sp.modell, ziel);
  function dran() {
    var ids = {};
    ziel.querySelectorAll("[data-schritt]").forEach(function (n) {
      if (n.getAttribute("aria-current") === "step") ids[n.dataset.schritt] = true;
    });
    return Object.keys(ids).length;
  }
  var ohne = dran(); km.starten(); var mit = dran(); km.beenden();
  pruefe("Kochmodus/T-0081: genau eine Stufe ist als aktuell ausgezeichnet, danach keine",
    [ohne, mit, dran()], [0, 1, 0]);

  // Eine Meldung verdraengt die h1 nicht vom Seitenanfang.
  var kaputt = JSON.parse(fs.readFileSync(path.join(rezeptOrdner, "spaetzle.json"), "utf8"));
  kaputt.zutaten.push({ id: "z-lose", name: "Lose Zutat", menge: 1, einheit: "g" });
  var wo = DOM.knotenBauen("div");
  R.rezeptRendern(kaputt, wo);
  var text = wo.textContent;
  pruefe("Rezept/T-0081: die Seite beginnt mit h1, die Meldung folgt",
    [wo.querySelectorAll(".probleme").length,
     text.indexOf("Spätzle") < text.indexOf(wo.querySelector(".probleme").textContent)], [1, true]);
})();

// --- 5a5i. Der Kochmodus folgt der Stufe (T-0071) -------------------
// Bis T-0071 setzte jeder Stufenwechsel nur Klassen; am Telefon lag die
// aktive Stufe ab Schritt 2-3 unter der Leiste, am Tablet die neue Zutat
// unterhalb des Bildschirms. Geprueft wird, WELCHER Knoten angesprungen
// wird — die Attrappe merkt sich das —, und zwar je Ansicht: was CSS
// verbirgt, stellt `unsichtbar` nach.
(function () {
  var K = global.RezeptKochmodus;
  var still = { vorbereiten: function () {}, abgelaufen: function () {} };
  var ohneWache = { an: function () {}, aus: function () {} };

  function aufbauen(id, verbergen) {
    var r = JSON.parse(fs.readFileSync(path.join(rezeptOrdner, id + ".json"), "utf8"));
    var ziel = DOM.knotenBauen("div");
    ziel.className = "rezept";
    R.rezeptRendern(r, ziel);
    ziel.querySelectorAll("[data-schritt], .zutat, .menge").forEach(function (k) {
      if (verbergen(k)) k.unsichtbar = true;
    });
    return { ziel: ziel, km: K.kochmodusBauen(G.gridModellBauen(r), ziel, still, ohneWache) };
  }

  // Liefert, was beim Wechsel auf Stufe `i` angesprungen wurde.
  function sprungBei(a, i) {
    var alle = a.ziel.querySelectorAll("[data-schritt], .zutat");
    alle.forEach(function (k) { k.wurdeAngesprungen = false; });
    a.km.gehe(i);
    return alle.filter(function (k) { return k.wurdeAngesprungen; });
  }

  function beschreiben(k) {
    return k.tagName + (k.dataset.schritt ? ":" + k.dataset.schritt : "") +
      (k.classList.contains("zutat") ? ":" + k.querySelector(".zutat-name").textContent : "");
  }

  // Telefon: Tabelle verborgen, die Stufenliste traegt den Wortlaut.
  var telefon = aufbauen("maultaschen", function (k) { return k.tagName === "TD"; });
  telefon.km.starten();
  var falsch = telefon.km.stufen.map(function (s, i) {
    var t = sprungBei(telefon, i);
    return t.length === 1 && t[0].tagName === "ARTICLE" && t[0].dataset.schritt === s.schritt.id
      ? null : "Stufe " + (i + 1) + ": " + t.map(beschreiben).join(", ");
  }).filter(Boolean);
  telefon.km.beenden();
  pruefe("Kochmodus/Telefon: jede Stufe springt zu ihrem Eintrag der Stufenliste",
    falsch, []);

  // Tablet: Stufenliste verborgen. "in Bruehe ziehen" spannt die ganze
  // Tabelle; die einzige neue Zutat steht unten — die zaehlt.
  var tablet = aufbauen("maultaschen", function (k) { return k.tagName === "ARTICLE"; });
  tablet.km.starten();
  var letzte = tablet.km.stufen.length - 1;
  var t = sprungBei(tablet, letzte);
  tablet.km.beenden();
  pruefe("Kochmodus/Tablet: die letzte Maultaschen-Stufe springt zur neuen Zutat, nicht zur Zelle",
    t.map(beschreiben), ["TD:Fleischbrühe"]);

  // Ohne neue Zutat bleibt die Zelle (Omelett "fuellen und falten").
  var omelett = aufbauen("omelett-mit-pilzen", function (k) { return k.tagName === "ARTICLE"; });
  omelett.km.starten();
  var ohneNeue = omelett.km.stufen.filter(function (s) { return s.eigeneZeilen.length === 0; })[0];
  var o = sprungBei(omelett, ohneNeue.index);
  omelett.km.beenden();
  pruefe("Kochmodus/Tablet: eine Stufe ohne neue Zutat springt zu ihrer Zelle",
    o.map(beschreiben), ["TD:" + ohneNeue.schritt.id]);
  // Ausrichtung: Zelle und Eintrag am Anfang (sie sind oft hoeher als der
  // freie Platz), die einzelne Zutatenzeile nur so weit wie noetig.
  pruefe("Kochmodus: Zelle am Anfang, Zutatenzeile nur so weit wie noetig",
    [o[0].angesprungenMit.block, t[0].angesprungenMit.block], ["start", "nearest"]);

  // Reduzierte Bewegung: gesprungen wird trotzdem, nur ohne Animation.
  var echtMM = global.matchMedia;
  global.matchMedia = function (q) { return { matches: /reduce/.test(q) }; };
  var ruhig = aufbauen("maultaschen", function (k) { return k.tagName === "TD"; });
  ruhig.km.starten();
  var r1 = sprungBei(ruhig, 1);
  ruhig.km.beenden();
  global.matchMedia = echtMM;
  pruefe("Kochmodus: bei reduzierter Bewegung ohne Animation",
    r1.map(function (k) { return k.angesprungenMit && k.angesprungenMit.behavior; }), ["auto"]);
})();

// --- 5a5j. Eine Uhr je Stufe, Alarm bis zur Quittung (T-0072) -------
// Bis T-0072 setzte jeder Stufenwechsel die einzige Uhr zurueck — bei
// "Teig ruhen lassen", nach dem man weiterblaettert. Der Alarm klang
// einmal und war dann still; ein Neuladen verlor Stufe und Uhr.
(function () {
  var K = global.RezeptKochmodus;

  // Erst das Uhrwerk allein, mit einstellbarer Wanduhr.
  var t = 0;
  var werk = K.uhrwerkBauen([60, 120, null], function () { return t; });
  werk.umschalten(0);
  t = 10000;
  werk.umschalten(1);
  t = 30000;
  pruefe("Uhrwerk: eine gestartete Uhr laeuft weiter, waehrend eine andere startet",
    [werk.uhr(0).stand(), werk.uhr(1).stand(), werk.uhr(2).stand()], [30, 100, null]);

  t = 61000;
  var meldungen = [werk.pruefen(), werk.pruefen()];
  t = 61000 + K.WIEDERHOLEN_MS;
  meldungen.push(werk.pruefen());
  werk.quittieren(0);
  t = 200000;
  meldungen.push(werk.pruefen().filter(function (i) { return i === 0; }));
  pruefe("Uhrwerk: Alarm beim Ablauf, nicht bei jedem Tick, wieder nach der Frist, still nach Quittung",
    meldungen, [[0], [], [0], []]);
  pruefe("Uhrwerk: quittiert heisst zurueck auf die volle Zeit",
    [werk.uhr(0).stand(), werk.uhr(0).laeuft(), werk.abgelaufen(0)], [60, false, false]);

  // Der verspaetete Tick (Review zustand-11): der Knopf zeigt noch
  // "Pause", die Wanduhr ist laengst drueber. Der Druck darf nicht neu
  // starten, er muss melden.
  t = 0;
  var spaet = K.uhrwerkBauen([60], function () { return t; });
  spaet.umschalten(0);
  t = 100000;
  pruefe("Uhrwerk: Druck nach unbemerktem Ablauf meldet statt neu zu starten",
    [spaet.umschalten(0), spaet.abgelaufen(0), spaet.uhr(0).stand()], [[0], true, 0]);

  // Herstellen aus dem Merker prueft die Form (Review zustand-9).
  var heil = K.uhrwerkBauen([60, 120, null], function () { return t; });
  var gesichert = werk.sichern();
  pruefe("Uhrwerk: kaputte Staende werden abgewiesen, heile uebernommen",
    [heil.herstellen("x"), heil.herstellen([{ rest: "a", endeAt: null, gemeldet: null }, {}, {}]),
     heil.herstellen(gesichert), heil.uhr(1).stand() === werk.uhr(1).stand()],
    [false, false, true, true]);

  // Dann der Kochmodus im DOM.
  var sp = JSON.parse(fs.readFileSync(path.join(rezeptOrdner, "spaetzle.json"), "utf8"));
  var echtInterval = globalThis.setInterval, echtClear = globalThis.clearInterval;
  var tick = null;
  globalThis.setInterval = function (fn) { tick = fn; return 1; };
  globalThis.clearInterval = function () {};
  var echteUhr = Date.now, versatz = 0;
  Date.now = function () { return echteUhr() + versatz; };
  var gezaehlt = { alarm: 0 };
  var geber = { vorbereiten: function () {}, abgelaufen: function () { gezaehlt.alarm++; } };
  var ohneWache = { an: function () {}, aus: function () {} };

  // Ohne Ablage gerendert: rezeptRendern nimmt einen gemerkten Kochstand
  // sonst selbst auf und baute daneben eine zweite, verborgene Instanz.
  // Diesen Weg prueft der Fall "rezeptRendern nimmt ... auf" eigens.
  function neu() {
    var ziel = DOM.knotenBauen("div");
    ziel.className = "rezept";
    var ablage = globalThis.localStorage;
    delete globalThis.localStorage;
    try { R.rezeptRendern(sp, ziel); } finally { if (ablage) globalThis.localStorage = ablage; }
    return K.kochmodusBauen(G.gridModellBauen(sp), ziel, geber, ohneWache);
  }
  // Die zuletzt angehaengte Leiste ist die der laufenden Instanz; fruehere
  // Instanzen dieses Abschnitts (das "Neuladen") lassen ihre stehen.
  function leiste() {
    var alle = document.body.querySelectorAll(".koch-leiste");
    return alle.length ? alle[alle.length - 1] : null;
  }

  var km = neu();
  km.starten();
  km.gehe(1);
  km.timerUmschalten();
  km.gehe(2);
  var knoepfe = leiste().querySelectorAll(".koch-nebenher-knopf");
  pruefe("Kochmodus: Weiter laesst die Uhr der vorigen Stufe laufen und zeigt sie mit Namen",
    [km.zustand().laufend, knoepfe.length,
     knoepfe.length ? knoepfe[0].textContent.indexOf(km.stufen[1].schritt.titel) === 0 : false],
    [[1], 1, true]);
  if (knoepfe[0]) knoepfe[0].ausloesen("click");
  pruefe("Kochmodus: der Knopf der laufenden Uhr springt zu ihrer Stufe",
    [km.zustand().aktiv, km.zustand().laeuft], [1, true]);

  // Ablauf: sichtbar, wiederholt, bis quittiert.
  versatz = (km.stufen[1].schritt.dauer_s + 5) * 1000;
  tick();
  var meldung = leiste().querySelector(".koch-meldung");
  var warSichtbar = !meldung.hidden;
  var nannte = meldung.textContent.indexOf(km.stufen[1].schritt.titel) > -1;
  tick();
  var nachZweitemTick = gezaehlt.alarm;
  versatz += K.WIEDERHOLEN_MS;
  tick();
  var nachFrist = gezaehlt.alarm;
  meldung.querySelector("button").ausloesen("click");
  versatz += 60000;
  tick();
  pruefe("Kochmodus: abgelaufen steht sichtbar mit Stufenname da",
    [warSichtbar, nannte], [true, true]);
  pruefe("Kochmodus: Alarm einmal je Frist, nach Quittung still",
    [nachZweitemTick, nachFrist, gezaehlt.alarm, meldung.hidden], [1, 2, 2, true]);

  // Beenden mit laufender Uhr fragt nach.
  km.timerUmschalten();
  var gefragt = 0;
  global.confirm = function () { gefragt++; return false; };
  km.beenden();
  var bliebOffen = km.zustand().offen;
  global.confirm = function () { gefragt++; return true; };
  km.beenden();
  delete global.confirm;
  pruefe("Kochmodus: Beenden mit laufender Uhr fragt nach und respektiert die Antwort",
    [gefragt, bliebOffen, km.zustand().offen], [2, true, false]);

  // Der Kochstand ueberlebt ein Neuladen — auch ueber rezeptRendern.
  globalThis.localStorage = DOM.speicherBauen();
  versatz = 0;
  var vorher = neu();
  vorher.starten();
  vorher.gehe(2);
  vorher.timerUmschalten();
  var restVorher = vorher.zustand().verbleibend;
  document.body.classList.remove("kochmodus");
  var nachher = neu();
  nachher.starten();
  pruefe("Kochmodus: nach dem Neuladen dieselbe Stufe, die Uhr laeuft weiter",
    [nachher.zustand().aktiv, nachher.zustand().laufend, nachher.zustand().verbleibend <= restVorher],
    [2, [2], true]);

  var ziel2 = DOM.knotenBauen("div");
  ziel2.className = "rezept";
  var modell2 = R.rezeptRendern(sp, ziel2);
  pruefe("Kochmodus: rezeptRendern nimmt einen gemerkten Kochstand von selbst auf",
    modell2.kochmodus() ? modell2.kochmodus().zustand().aktiv : null, 2);
  if (modell2.kochmodus()) modell2.kochmodus().beenden();
  var nachBeenden = globalThis.localStorage.getItem(M.PRAEFIX + "koch:spaetzle");
  var dritter = neu();
  dritter.starten();
  pruefe("Kochmodus: Beenden vergisst den Kochstand",
    [nachBeenden, dritter.zustand().aktiv], [null, 0]);
  dritter.beenden();

  globalThis.localStorage.setItem(M.PRAEFIX + "koch:spaetzle",
    JSON.stringify({ stand: Date.now(), daten: { aktiv: "zwei", uhren: "kaputt" } }));
  var kaputt = neu();
  var geworfen = null;
  try { kaputt.starten(); } catch (e) { geworfen = e.message; }
  pruefe("Kochmodus: ein kaputter Kochstand faellt auf Stufe 1 zurueck, ohne Wurf",
    [geworfen, kaputt.zustand().aktiv], [null, 0]);
  kaputt.beenden();

  // Heile Uhren, aber eine Stufe, die es nicht gibt oder keine ganze Zahl
  // ist: je ein Fall, damit die Pruefung von aktiv nicht im Schatten der
  // Uhren-Pruefung steht. Geprueft wird auch, dass die Leiste gezeichnet
  // ist — bei 99 kehrt gehe() frueh zurueck, und die Leiste bliebe leer.
  var heileUhren = K.uhrwerkBauen(km.stufen.map(function (s) { return s.schritt.dauer_s; })).sichern();
  var ergebnisse = [99, 1.5, "2"].map(function (wert) {
    globalThis.localStorage.setItem(M.PRAEFIX + "koch:spaetzle",
      JSON.stringify({ stand: Date.now(), daten: { aktiv: wert, uhren: heileUhren } }));
    var probe = neu();
    var fehler = null;
    try { probe.starten(); } catch (e) { fehler = e.message; }
    var ergebnis;
    try {
      var titel = leiste() ? leiste().querySelector(".koch-titel").textContent : null;
      ergebnis = [fehler, probe.zustand().aktiv, titel];
    } catch (e) { ergebnis = [fehler || e.message]; }
    try { probe.beenden(); } catch (e) { /* zaehlt oben */ }
    return ergebnis;
  });
  var erwartet = [null, 0, km.stufen[0].schritt.titel];
  pruefe("Kochmodus: Stufe 99, 1.5 oder \"2\" im Merker faellt auf Stufe 1 zurueck",
    ergebnisse, [erwartet, erwartet, erwartet]);

  delete globalThis.localStorage;
  Date.now = echteUhr;
  globalThis.setInterval = echtInterval;
  globalThis.clearInterval = echtClear;
})();

// --- 5a5k. Zeitmass-Aussagen (T-0074) --------------------------------
(function () {
  function rezeptAus(schritte) {
    var zutaten = [];
    schritte.forEach(function (st) {
      st.zutaten.forEach(function (id) {
        zutaten.push({ id: id, name: id, menge: 100, einheit: "g", notiz: null });
      });
    });
    return { schema: 1, id: "probe", titel: "Probe", portionen: 2,
             zeit_aktiv_s: null, zeit_gesamt_s: null, quelle: null,
             zutaten: zutaten, schritte: schritte };
  }
  function stufe(id, dauer, zutaten, vorstufen, ruhe) {
    var st = { id: id, titel: id, anweisung: id, dauer_s: dauer, zutaten: zutaten, vorstufen: vorstufen };
    if (ruhe) st.unbeaufsichtigt = true;
    return st;
  }
  function rendern(r) {
    var ziel = DOM.knotenBauen("div");
    ziel.className = "rezept";
    var ablage = globalThis.localStorage;
    delete globalThis.localStorage;
    try { R.rezeptRendern(r, ziel); } finally { if (ablage) globalThis.localStorage = ablage; }
    return ziel;
  }

  // (b) Drei parallele Haende-Straenge zu je 10 Min, dann 1 Min
  // Zusammenfuehrung. Allein 31 Min, unbegrenzt viele Haende 11 Min —
  // ZU ZWEIT aber 21: zwei Straenge gleichzeitig, der dritte danach.
  var drei = [600, 600, 600, 60], dreiVor = [[], [], [], [0, 1, 2]];
  pruefe("Zu zweit: drei parallele Straenge brauchen zu zweit 21 Min, nicht den kritischen Pfad",
    [Z.realeGesamtdauer(drei, dreiVor), Z.zuZweit(drei, dreiVor), Z.gesamtdauer(drei, dreiVor)],
    [1860, 1260, 660]);
  pruefe("Zu zweit: mit einer Person ist der Plan unveraendert",
    Z.plan(drei, dreiVor, null, 1).gesamt, Z.plan(drei, dreiVor).gesamt);
  var warnung = rendern(rezeptAus([
    stufe("s-a", 600, ["z-a"], []), stufe("s-b", 600, ["z-b"], []),
    stufe("s-c", 600, ["z-c"], []), stufe("s-d", 60, ["z-d"], ["s-a", "s-b", "s-c"])
  ])).querySelector(".kennzahl-warnung");
  pruefe("Zu zweit: die Warnung im Kopf nennt den Zweipersonen-Plan",
    warnung ? /zu zweit 21 Min/.test(warnung.textContent) : "keine Warnung", true);

  // (c) Schmoren endet in Spalte 2, der Salat in Spalte 3 viel frueher:
  // das Planende gehoert an das Schmoren.
  var zwei = rendern(rezeptAus([
    stufe("s-braten", 600, ["z-fleisch"], []),
    stufe("s-schmoren", 3600, ["z-wein"], ["s-braten"], true),
    stufe("s-salat", 300, ["z-salat"], []),
    stufe("s-dressing", 300, ["z-essig"], ["s-salat"])
  ]));
  var marken = zwei.querySelectorAll(".zeitachse-marke");
  var mitEnde = marken.map(function (m, i) { return m.querySelector(".zeitachse-ende") ? i : -1; })
    .filter(function (i) { return i > -1; });
  var schmorSpalte = G.gridModellBauen(rezeptAus([
    stufe("s-braten", 600, ["z-fleisch"], []),
    stufe("s-schmoren", 3600, ["z-wein"], ["s-braten"], true),
    stufe("s-salat", 300, ["z-salat"], []),
    stufe("s-dressing", 300, ["z-essig"], ["s-salat"])
  ])).spalten.filter(function (sp) { return sp.schritt.id === "s-schmoren"; })[0].spalte;
  pruefe("Zeitachse: das Planende steht an der Spalte, die zuletzt endet",
    [mitEnde, marken.length - 1 !== schmorSpalte], [[schmorSpalte], true]);

  // (d) Kein darstellbarer Schritt: dasselbe Format wie sonst, und die
  // Seite zeigt ihre Problembox, statt in breitenAnwenden abzustuerzen.
  var leer = Z.spaltenbreiten([]);
  var geworfen = null, box = null;
  try {
    box = rendern(rezeptAus([stufe("s-ofen", 900, [], [])])).querySelector(".probleme");
  } catch (e) { geworfen = e.message; }
  pruefe("Breiten: ohne Stufen dasselbe Format, die Seite zeigt ihre Probleme",
    [leer.mengePx > 0, Array.isArray(leer.achsenanteil), geworfen, !!box],
    [true, true, null, true]);
})();

// --- 5a5g. Kopplung, die stehen bleibt (T-0066) ----------------------
// Auf einem Tablet steht die Tabelle (ab 600 px), aber es gibt kein
// Ueberfahren — die Kopplung Stufe/Zutaten war dort nicht erreichbar und
// wurde von `@media (hover: none)` sogar sichtbar abgeschaltet. Der Tipp
// auf die Stufenzelle setzt sie jetzt fest. Keine neue Geste: derselbe
// Tipp springt seit T-0038 zum Wortlaut.
(function () {
  var mt = JSON.parse(fs.readFileSync(path.join(rezeptOrdner, "maultaschen.json"), "utf8"));
  var ziel = DOM.knotenBauen("div");
  ziel.className = "rezept";
  var modell = R.rezeptRendern(mt, ziel);

  function fest() {
    return ziel.querySelectorAll(".gekoppelt-fest").map(function (n) {
      return n.dataset.schritt || ("zeile" + n.dataset.zeile);
    });
  }
  function tippen(id) {
    var td = ziel.querySelector('[data-schritt="' + id + '"]');
    (td.querySelector(".schritt-knopf") || td).ausloesen("click");
  }

  pruefe("Kopplung: vor dem Tippen ist nichts festgesetzt", fest(), []);

  // "Nudelteig kneten" bringt vier Zutaten mit — Zelle plus je Zeile die
  // Mengen- und die Zutatenzelle in beiden Ansichten.
  tippen("s-teig");
  var nachTipp = fest();
  // Die Zutatenzellen stehen im DOM VOR der Stufenzelle (die Zeile
  // beginnt links), deshalb wird gefiltert statt indiziert.
  pruefe("Kopplung: der Tipp setzt die Stufe fest",
    nachTipp.filter(function (x) { return x.indexOf("zeile") !== 0; }), ["s-teig"]);
  // Vier Zutaten, je Zeile vier Zellen: Menge und Zutat in der Tabelle
  // UND in der Stufenliste. Beide Ansichten stehen seit T-0040
  // gleichzeitig im DOM und tragen dieselben `data-zeile`-Marker; die
  // Marke wandert deshalb ueber beide, sichtbar ist sie (per CSS) nur in
  // der Tabelle. Dieselbe Mechanik wie beim Kochmodus.
  pruefe("Kopplung: und ihre Zutatenzeilen gleich mit, in beiden Ansichten",
    nachTipp.filter(function (x) { return x.indexOf("zeile") === 0; }).length, 16);

  // Eine andere Stufe uebernimmt die Marke, statt sie zu verdoppeln.
  tippen("s-fuellung");
  pruefe("Kopplung: eine andere Stufe uebernimmt, es bleibt bei einer",
    fest().filter(function (x) { return x.indexOf("zeile") !== 0; }), ["s-fuellung"]);

  // Zweiter Tipp auf dieselbe loest.
  tippen("s-fuellung");
  pruefe("Kopplung: der zweite Tipp auf dieselbe Stufe loest sie", fest(), []);

  // Im Kochmodus fuehrt die Stufennavigation. Eine stehengebliebene
  // Marke waere dort eine zweite, konkurrierende Hervorhebung.
  tippen("s-teig");
  pruefe("Kopplung: vor dem Kochmodus steht sie", fest().length > 0, true);
  var km = K.kochmodusBauen(modell, ziel);
  modell.kopplung().loesen();
  km.starten();
  pruefe("Kopplung: der Kochmodus raeumt sie weg", fest(), []);
  // Und waehrend er laeuft, faengt kein Tipp eine neue an.
  tippen("s-teig");
  pruefe("Kopplung: im Kochmodus setzt ein Tipp nichts fest", fest(), []);
  km.beenden();
})();

// --- 5a5f. Was die Seite sich merkt (T-0064) -------------------------
// Bis hierher lebte jeder Zustand nur als CSS-Klasse: ein Neuladen
// loeschte Haken, Portionswahl und Auswahl. Die Gegenrichtung waere
// genauso falsch — den Haken von gestern will beim Kochen niemand sehen.
// Der Unterschied ist die Zeit, also haengt alles an einem Verfallsdatum.
(function () {
  // Erst die Ablage allein, mit gestellter Uhr.
  var speicher = DOM.speicherBauen();
  var jetzt = 1700000000000;
  var merker = M.bauen(speicher, function () { return jetzt; });

  merker.schreiben("probe", { a: 1 });
  pruefe("Merker: was hineingeht, kommt heraus", merker.lesen("probe"), { a: 1 });

  jetzt += 23 * 60 * 60 * 1000;
  pruefe("Merker: nach 23 Stunden steht es noch", merker.lesen("probe"), { a: 1 });
  jetzt += 2 * 60 * 60 * 1000;
  pruefe("Merker: nach 25 Stunden ist es weg", merker.lesen("probe"), null);
  // Und zwar wirklich weg, nicht nur verschwiegen — sonst waechst die
  // Ablage mit jedem Rezept, das man einmal geoeffnet hat.
  pruefe("Merker: der abgelaufene Eintrag wird auch geloescht",
    speicher.getItem(M.PRAEFIX + "probe"), null);

  // Fremder oder kaputter Inhalt darf die Seite nicht aufhalten.
  speicher.setItem(M.PRAEFIX + "kaputt", "{kein json");
  pruefe("Merker: kaputter Eintrag liefert nichts", merker.lesen("kaputt"), null);
  speicher.setItem(M.PRAEFIX + "ohnestand", JSON.stringify({ daten: 1 }));
  pruefe("Merker: Eintrag ohne Zeitstempel liefert nichts", merker.lesen("ohnestand"), null);
  // Eine verstellte Uhr macht das Alter unbeurteilbar.
  merker.schreiben("zukunft", { a: 1 });
  jetzt -= 60 * 60 * 1000;
  pruefe("Merker: ein Stand aus der Zukunft gilt nicht", merker.lesen("zukunft"), null);

  // Ohne Ablage (privates Fenster, file://, voller Speicher) laeuft alles
  // weiter, nur ohne Gedaechtnis.
  var ohne = M.bauen({
    getItem: function () { throw new Error("SecurityError"); },
    setItem: function () { throw new Error("QuotaExceededError"); },
    removeItem: function () { throw new Error("SecurityError"); }
  }, function () { return jetzt; });
  var geworfen = null;
  try {
    ohne.schreiben("x", { a: 1 });
    ohne.lesen("x");
    ohne.vergessen("x");
  } catch (e) { geworfen = e.message; }
  pruefe("Merker: eine Ablage, die wirft, wirft nicht weiter", geworfen, null);
  pruefe("Merker: und meldet ehrlich, dass nichts gespeichert wurde",
    ohne.schreiben("x", { a: 1 }), false);

  // --- Jetzt am echten DOM ------------------------------------------
  globalThis.localStorage = DOM.speicherBauen();

  var sp = JSON.parse(fs.readFileSync(path.join(rezeptOrdner, "spaetzle.json"), "utf8"));
  function zeigen() {
    var ziel = DOM.knotenBauen("div");
    ziel.className = "rezept";
    R.rezeptRendern(sp, ziel);
    return ziel;
  }

  var erst = zeigen();
  erst.querySelectorAll("td.zutat")[0].ausloesen("click");
  erst.querySelectorAll("td.zutat")[2].ausloesen("click");
  erst.querySelectorAll(".portionen-knopf")[3].ausloesen("click");   // 8 Portionen
  var hakenVorher = erst.querySelectorAll(".abgehakt").length;

  var wieder = zeigen();
  pruefe("Merker/DOM: die Portionszahl ueberlebt das Neuladen",
    wieder.querySelectorAll(".portionen-knopf.ist-aktiv").map(function (k) {
      return k.textContent;
    }), ["8"]);
  pruefe("Merker/DOM: und die Mengen stehen passend dazu",
    wieder.querySelectorAll(".menge")[0].textContent, "800 g");
  pruefe("Merker/DOM: die Haken ueberleben es auch, in beiden Ansichten",
    wieder.querySelectorAll(".abgehakt").length, hakenVorher);
  pruefe("Merker/DOM: und aria-checked geht mit",
    wieder.querySelectorAll("td.zutat")[0].getAttribute("aria-checked"), "true");

  // Abhaken zuruecknehmen wirkt auch auf die Ablage.
  wieder.querySelectorAll("td.zutat")[0].ausloesen("click");
  var drittes = zeigen();
  pruefe("Merker/DOM: ein zurueckgenommener Haken bleibt zurueckgenommen",
    drittes.querySelectorAll(".abgehakt").length, hakenVorher - 4);

  // Eine Portionszahl, die es nicht mehr gibt, wird verworfen statt
  // gezeigt — sonst steht im Kopf eine Zahl, die kein Knopf traegt.
  globalThis.localStorage.setItem(M.PRAEFIX + "rezept:spaetzle",
    JSON.stringify({ stand: Date.now(), daten: { portionen: 7, abgehakt: [] } }));
  pruefe("Merker/DOM: eine unmoegliche Portionszahl faellt auf die Basis zurueck",
    zeigen().querySelectorAll(".portionen-knopf.ist-aktiv").map(function (k) {
      return k.textContent;
    }), ["4"]);

  // Ein Eintrag mit falschem Typ faellt weg, statt die Seite bis zu
  // seinem Verfall lahmzulegen (T-0077). `lesen` loescht ihn auch — sonst
  // kaeme er bei jedem Neuladen wieder.
  [["rezept:spaetzle", { portionen: 8, abgehakt: "z-mehl" }], ["rezept:spaetzle", 7],
   ["auswahl", { ids: "spaetzle" }], ["einkauf:spaetzle", { abgehakt: { a: 1 } }]
  ].forEach(function (fall) {
    globalThis.localStorage = DOM.speicherBauen();
    M.schreiben(fall[0], fall[1]);
    var wurf = null, ziel = DOM.knotenBauen("div");
    try {
      if (fall[0] === "auswahl") R.uebersichtRendern([sp], ziel);
      else if (fall[0] === "einkauf:spaetzle") R.einkaufRendern([{ rezept: sp, portionen: 4 }], ziel);
      else R.rezeptRendern(sp, ziel);
    } catch (e) { wurf = e.message; }
    pruefe("Merker/DOM: falsche Form unter " + fall[0] + " " + JSON.stringify(fall[1]) + " faellt weg",
      [wurf, globalThis.localStorage.getItem(M.PRAEFIX + fall[0])], [null, null]);
  });

  // Einkaufsliste: dieselbe Frage, andere Liste.
  globalThis.localStorage = DOM.speicherBauen();
  var mt = JSON.parse(fs.readFileSync(path.join(rezeptOrdner, "maultaschen.json"), "utf8"));
  function einkauf() {
    var ziel = DOM.knotenBauen("div");
    R.einkaufRendern([{ rezept: sp, portionen: 4 }, { rezept: mt, portionen: 4 }], ziel);
    return ziel;
  }
  var liste1 = einkauf();
  liste1.querySelectorAll(".einkauf-posten")[1].ausloesen("click");
  liste1.querySelectorAll(".einkauf-posten")[3].ausloesen("click");
  var namenVorher = liste1.querySelectorAll(".einkauf-posten.abgehakt").map(function (li) {
    return li.querySelector(".posten-name").textContent;
  });
  pruefe("Merker/DOM: zwei Posten abgehakt", namenVorher.length, 2);
  pruefe("Merker/DOM: die Haken der Einkaufsliste ueberleben das Neuladen",
    einkauf().querySelectorAll(".einkauf-posten.abgehakt").map(function (li) {
      return li.querySelector(".posten-name").textContent;
    }), namenVorher);

  // Haken gehoeren zur Liste, nicht zum Posten (T-0075, ui-mobil-11): eine
  // andere Auswahl mit "Butter" und "Eier" beginnt ohne Haken; dieselbe
  // Auswahl mit anderer Portionszahl behaelt sie (T-0044).
  var eierRez = JSON.parse(fs.readFileSync(path.join(rezeptOrdner, "eierkuchen.json"), "utf8"));
  var andere = DOM.knotenBauen("div");
  R.einkaufRendern([{ rezept: sp, portionen: 4 }, { rezept: eierRez, portionen: eierRez.portionen }], andere);
  var gemeinsam = andere.querySelectorAll(".einkauf-posten").filter(function (li) {
    return namenVorher.indexOf(li.querySelector(".posten-name").textContent) > -1;
  }).length;
  pruefe("Merker/DOM: die andere Liste teilt Posten mit der ersten (Testvoraussetzung)",
    gemeinsam > 0, true);
  pruefe("Merker/DOM: eine andere Auswahl beginnt ohne Haken",
    andere.querySelectorAll(".einkauf-posten.abgehakt").length, 0);
  var groesser = DOM.knotenBauen("div");
  R.einkaufRendern([{ rezept: mt, portionen: 8 }, { rezept: sp, portionen: 8 }], groesser);
  pruefe("Merker/DOM: dieselbe Auswahl mit anderen Portionen behaelt die Haken",
    groesser.querySelectorAll(".einkauf-posten.abgehakt").length, namenVorher.length);

  // Unbekannte ids aus dem Link stehen auf der Seite (T-0075, zustand-12).
  var mitFehlt = DOM.knotenBauen("div");
  R.einkaufRendern([{ rezept: sp, portionen: 4 }], mitFehlt, [], ["maultaschn"]);
  pruefe("Merker/DOM: unbekannte Rezepte aus dem Link werden genannt",
    mitFehlt.querySelectorAll(".probleme p").map(function (p) { return p.textContent; }),
    ["Nicht auf der Liste: maultaschn."]);

  // Uebersicht: die Auswahl und die Leiste, die daran haengt.
  globalThis.localStorage = DOM.speicherBauen();
  var alle = dateien.map(function (d) {
    return JSON.parse(fs.readFileSync(path.join(rezeptOrdner, d), "utf8"));
  });
  var u1 = DOM.knotenBauen("div");
  R.uebersichtRendern(alle, u1);
  pruefe("Merker/DOM: ohne Auswahl bleibt die Leiste verborgen",
    u1.querySelector(".einkauf-leiste").hidden, true);
  u1.querySelectorAll(".karte-wahl input")[0].checked = true;
  u1.querySelectorAll(".karte-wahl input")[0].ausloesen("change");

  var u2 = DOM.knotenBauen("div");
  R.uebersichtRendern(alle, u2);
  pruefe("Merker/DOM: die Auswahl der Uebersicht ueberlebt",
    u2.querySelectorAll(".karte-wahl input:checked").length, 1);
  pruefe("Merker/DOM: und die Leiste kommt gleich mit",
    [u2.querySelector(".einkauf-leiste").hidden,
     u2.querySelector(".einkauf-zaehler").textContent],
    [false, "1 Rezept gewählt"]);

  delete globalThis.localStorage;
})();

// --- 5b. Das zweite Rezept im Detail ----------------------------------
var eier = JSON.parse(fs.readFileSync(path.join(rezeptOrdner, "eierkuchen.json"), "utf8"));
var me = G.gridModellBauen(eier);
pruefe("Eierkuchen: 7 Zeilen, 6 Spalten", [me.zeilen.length, me.spalten.length], [7, 6]);
pruefe("Eierkuchen: Bloecke",
  me.spalten.map(function (s) { return [s.von, s.bis]; }),
  [[0,2],[0,3],[0,4],[0,5],[0,5],[0,6]]);
// Dieselbe Zutat zweimal im Rezept: zwei Eintraege, zwei Zeilen.
pruefe("Eierkuchen: Milch belegt zwei getrennte Zeilen",
  me.zeilen.map(function (z) { return z.zutat.name; })
    .reduce(function (n, name) { return name === "Milch" ? n + 1 : n; }, 0), 2);
pruefe("Eierkuchen: Ruhestufe hat keine neuen Zutaten",
  me.spalten[4].eigeneZeilen.length, 0);
pruefe("Eierkuchen: Ruhestufe ist unbeaufsichtigt",
  me.spalten[4].schritt.unbeaufsichtigt, true);
// Reine Stueckzahl ohne Einheit.
var eierZutat = eier.zutaten.find(function (z) { return z.id === "z-eier"; });
pruefe("Eierkuchen: 4 Eier ohne Einheit", P.mengeFormatieren(eierZutat, 1), "4");
pruefe("Eierkuchen: 8 Portionen -> 8 Eier", P.mengeFormatieren(eierZutat, 2), "8");
pruefe("Stueckzahl ohne Einheit wird als Bruch gerundet",
  P.mengeFormatieren({menge: 3, einheit: null}, 1.5), "4½");
pruefe("Prise bleibt bei skalieren:false fix",
  P.mengeFormatieren({menge: 1, einheit: "Prise", skalieren: false}, 3), "1 Prise");


// --- Stufenliste (T-0040) ---------------------------------------------
// Maultaschen sind der Pruefstein: zwei Straenge, ein Zusammenlauf, eine
// Ruhezeit, die einen zweiten Strang traegt.
var mtM = G.gridModellBauen(maultaschen);

pruefe("Stufenliste: Tiefen bei zwei Straengen", S.tiefen(mtM), [0, 1, 0, 2, 3]);
pruefe("Stufenliste: Fuellung liegt in der Teigruhe",
  S.ruhefenster(mtM), [null, null, "Teig ruhen lassen", null, null]);

// Genau eine Stufe hat mehr als eine Vorstufe, und sie bringt die
// Zeilenbloecke beider Straenge mit.
var gab = S.gabeln(mtM);
pruefe("Stufenliste: nur der Zusammenlauf hat eine Gabel",
  gab.map(function (x) { return !!x; }), [false, false, false, true, false]);
pruefe("Stufenliste: Gabel kennt die Tiefen der Straenge", gab[3].tiefen, [1, 0]);
pruefe("Stufenliste: Gabel zaehlt die eingehenden Zutaten",
  gab[3].teile.map(function (t) { return t.zutaten; }), [4, 12]);

// Ein lineares Rezept muss eine Treppe ohne Luecken ergeben, sonst stimmt
// die Einrueckung nicht mit der Klammer der Tabelle ueberein.
var ekM = G.gridModellBauen(eier);
pruefe("Stufenliste: lineares Rezept steigt um eins je Stufe",
  S.tiefen(ekM), [0, 1, 2, 3, 4, 5]);
pruefe("Stufenliste: lineares Rezept hat keinen Zusammenlauf",
  S.gabeln(ekM).filter(Boolean).length, 0);

// Die Einrueckung darf den Schirm nicht verlassen.
pruefe("Stufenliste: Einrueckung ist begrenzt",
  [S.einzug(3), S.einzug(12) === S.einzug(S.MAX_EBENEN)], [3 * S.EINZUG_PX, true]);
pruefe("Stufenliste: tiefste Einrueckung laesst 250 px Inhalt",
  343 - S.einzug(S.MAX_EBENEN) - 13 >= 250, true);

// Eigener Zusatz: die Liste muss JEDE Stufe zeigen, sonst faellt auf dem
// Telefon stillschweigend ein Arbeitsschritt weg. Gegen alle Rezepte.
var listeLuecken = [];
["eierkuchen", "pfannkuchen", "spaetzle", "maultaschen"].forEach(function (id) {
  var r = JSON.parse(fs.readFileSync(path.join(rezeptOrdner, id + ".json"), "utf8"));
  var mm = G.gridModellBauen(r);
  if (S.tiefen(mm).length !== mm.spalten.length) listeLuecken.push(id + ": Tiefen unvollstaendig");
  if (S.ruhefenster(mm).length !== mm.spalten.length) listeLuecken.push(id + ": Ruhefenster unvollstaendig");
  // Eine Stufe darf nie in ihrem eigenen Ruhefenster liegen.
  S.ruhefenster(mm).forEach(function (traeger, i) {
    if (traeger && traeger === mm.spalten[i].schritt.titel) listeLuecken.push(id + ": " + traeger + " traegt sich selbst");
  });
});
pruefe("Stufenliste: jede Stufe kommt in allen Rezepten vor", listeLuecken, []);

// --- 6. Ladeweg: wann darf das Manifest einspringen? (T-0047) ---------
// Ueber file:// ist der Fallback der Ladeweg, ueber http(s) ein Fehler,
// der wie ein Erfolg aussieht: bis T-0047 zeigte jeder HTTP-500, jeder
// Netzwerkabbruch und jede kaputte JSON kommentarlos die von Hand
// erzeugte Manifest-Kopie. Deshalb hier mit gestelltem fetch durchgespielt.
function ladewegPruefen() {
  var echt = { id: "spaetzle", titel: "frisch vom Server" };
  var manifest = { spaetzle: { id: "spaetzle", titel: "alte Manifest-Fassung" } };
  globalThis.REZEPTE = manifest;
  var letzterAbruf = null;

  function fetchStellen(art) {
    globalThis.fetch = function (pfad, optionen) {
      letzterAbruf = { pfad: pfad, cache: (optionen || {}).cache };
      if (art === "ok") {
        return Promise.resolve({ ok: true, json: function () { return Promise.resolve(echt); } });
      }
      if (art === "500") return Promise.resolve({ ok: false, status: 500 });
      if (art === "kaputt") {
        return Promise.resolve({
          ok: true,
          json: function () { return Promise.reject(new SyntaxError("Unexpected token }")); }
        });
      }
      if (art === "abgerissen") {
        return Promise.resolve({
          ok: true,
          json: function () { return Promise.reject(new TypeError("network error")); }
        });
      }
      // file:// — der Browser laesst fetch gar nicht erst zu; ueber http
      // sieht ein fehlendes Netz genauso aus.
      return Promise.reject(new TypeError("Failed to fetch"));
    };
  }

  function lauf(name, art, protokoll, pruefung) {
    fetchStellen(art);
    return A.rezeptLaden("spaetzle", protokoll)
      .then(function (r) { pruefe(name, pruefung(null, r), true); })
      .catch(function (e) { pruefe(name, pruefung(e, null), true); });
  }

  pruefe("Ladeweg: Fallback nur ueber file://",
    [A.fallbackErlaubt("file:"), A.fallbackErlaubt("http:"), A.fallbackErlaubt("https:")],
    [true, false, false]);

  return Promise.resolve()
    .then(function () {
      return lauf("Ladeweg: http + alles gut -> Fassung vom Server", "ok", "http:",
        function (e, r) { return !e && !r.offline && r.rezept.titel === "frisch vom Server"; });
    })
    .then(function () {
      // Ohne no-store kaeme das Rezept bis zu zehn Minuten alt aus dem
      // Zwischenspeicher (Review mutation-21).
      pruefe("Ladeweg: die Rezeptdatei wird am Zwischenspeicher vorbei geholt",
        letzterAbruf, { pfad: "rezepte/spaetzle.json", cache: "no-store" });
    })
    .then(function () {
      return lauf("Ladeweg: http + Netz weg -> Manifest-Fassung, als offline markiert", "blockiert", "https:",
        function (e, r) { return !e && r.offline && r.rezept.titel === "alte Manifest-Fassung"; });
    })
    .then(function () {
      return lauf("Ladeweg: http + Verbindung reisst mitten in der Antwort ab -> ebenso", "abgerissen", "http:",
        function (e, r) { return !e && r.offline && r.rezept.titel === "alte Manifest-Fassung"; });
    })
    .then(function () {
      return lauf("Ladeweg: http + HTTP 500 -> Fehler statt alter Kopie", "500", "http:",
        function (e, r) { return !r && !!e && e.message.indexOf("HTTP 500") > -1; });
    })
    .then(function () {
      return lauf("Ladeweg: http + kaputte JSON -> Fehler statt alter Kopie", "kaputt", "http:",
        function (e, r) { return !r && !!e && e.message.indexOf("Unexpected token") > -1; });
    })
    .then(function () {
      return lauf("Ladeweg: file:// + fetch blockiert -> Manifest springt ein", "blockiert", "file:",
        function (e, r) { return !e && !r.offline && r.rezept.titel === "alte Manifest-Fassung"; });
    })
    .then(function () {
      globalThis.REZEPTE = {};
      return lauf("Ladeweg: nichts da -> \"nicht gefunden\"", "blockiert", "file:",
        function (e, r) { return !r && !!e && e.message.indexOf("nicht gefunden") > -1; });
    })
    .then(function () { globalThis.REZEPTE = manifest; });
}

// --- 6b. Uebersicht und Einkaufsliste holen frisch (T-0061) ----------
// T-0047 hat den Ladeweg des EINZELNEN Rezepts geradegezogen, die Liste
// blieb am Manifest haengen. Wer eine JSON aenderte und build-manifest
// vergass, sah das Rezept mit neuen Mengen und die Einkaufsliste mit
// alten — zwei Zahlen fuer dieselbe Zutat, kein Hinweis.
function bestandLadewegPruefen() {
  var manifest = {
    spaetzle: { id: "spaetzle", titel: "alte Fassung", portionen: 4,
                zutaten: [{ id: "z-m", name: "Mehl", menge: 100, einheit: "g" }],
                schritte: [] },
    maultaschen: { id: "maultaschen", titel: "alte Fassung 2", portionen: 4,
                   zutaten: [{ id: "z-m", name: "Mehl", menge: 100, einheit: "g" }],
                   schritte: [] }
  };
  globalThis.REZEPTE = manifest;

  function frisch(id) {
    return { id: id, titel: "frisch vom Server", portionen: 4,
             zutaten: [{ id: "z-m", name: "Mehl", menge: 400, einheit: "g" }],
             schritte: [] };
  }

  // `kaputt` nennt die id, deren Datei sich nicht holen laesst.
  function fetchStellen(kaputt) {
    globalThis.fetch = function (pfad) {
      var id = String(pfad).replace("rezepte/", "").replace(".json", "");
      if (id === kaputt) return Promise.resolve({ ok: false, status: 404 });
      return Promise.resolve({ ok: true, json: function () { return Promise.resolve(frisch(id)); } });
    };
  }

  fetchStellen(null);
  return A.alleRezepteLaden("http:").then(function (stand) {
    pruefe("Bestand: ueber http kommen die Dateien frisch, nicht aus dem Manifest",
      stand.rezepte.map(function (r) { return r.titel; }).sort(),
      ["frisch vom Server", "frisch vom Server"]);
    pruefe("Bestand: dann gibt es auch nichts zu melden", stand.ausManifest, []);

    // Die Namen kommen weiter aus dem Manifest — ohne Server gibt es kein
    // Verzeichnis-Listing, daran aendert sich nichts.
    pruefe("Bestand: das Manifest liefert weiter die Liste der Namen",
      stand.rezepte.map(function (r) { return r.id; }).sort(),
      ["maultaschen", "spaetzle"]);

    fetchStellen("maultaschen");
    return A.alleRezepteLaden("http:");
  }).then(function (stand) {
    pruefe("Bestand: was sich nicht laden laesst, faellt zurueck — und wird gemeldet",
      stand.ausManifest, ["maultaschen"]);
    pruefe("Bestand: die uebrigen bleiben frisch",
      stand.rezepte.filter(function (r) { return r.id === "spaetzle"; })[0].titel,
      "frisch vom Server");

    // Und der Hinweis landet sichtbar in der Uebersicht, nicht nur im
    // Rueckgabewert.
    var ziel = DOM.knotenBauen("div");
    R.uebersichtRendern(stand.rezepte, ziel, stand.ausManifest);
    var box = ziel.querySelector(".probleme");
    pruefe("Bestand: die Uebersicht sagt es dem Leser",
      [!!box, box ? box.textContent.indexOf("maultaschen") > -1 : false], [true, true]);

    // Ohne Beanstandung darf keine Box erscheinen — sonst steht sie immer da.
    var sauber = DOM.knotenBauen("div");
    R.uebersichtRendern(stand.rezepte, sauber, []);
    pruefe("Bestand: ohne Beanstandung keine Box",
      sauber.querySelector(".probleme"), null);

    // Ueber file:// ist das Manifest der regulaere Ladeweg — dort wird
    // nichts geholt und nichts gemeldet.
    globalThis.fetch = function () { return Promise.reject(new TypeError("Failed to fetch")); };
    return A.alleRezepteLaden("file:");
  }).then(function (stand) {
    pruefe("Bestand: ueber file:// ist das Manifest der Ladeweg, ohne Meldung",
      [stand.rezepte.map(function (r) { return r.titel; }).sort(), stand.ausManifest],
      [["alte Fassung", "alte Fassung 2"], []]);
  });
}

// --- 6c. Die Seite als Ganzes: app.start (T-0077, T-0080) -------------
// Bis hierher lief `start` in keiner Pruefung. Hier laeuft die URL-Weiche
// mit einem heilen und zwei kaputten Rezepten: jede Seite zeigt, was heil
// ist, und nennt, was fehlt.
function seitenPruefen() {
  function lade(id) { return JSON.parse(fs.readFileSync(path.join(rezeptOrdner, id + ".json"), "utf8")); }
  var tagsText = lade("eierkuchen"); tagsText.tags = "schnell";
  var bestand = { spaetzle: lade("spaetzle"), eierkuchen: tagsText, omelett: null };
  globalThis.REZEPTE = bestand;
  globalThis.fetch = function (pfad) {
    var id = String(pfad).replace("rezepte/", "").replace(".json", "");
    if (!Object.prototype.hasOwnProperty.call(bestand, id)) return Promise.resolve({ ok: false, status: 404 });
    return Promise.resolve({ ok: true, json: function () { return Promise.resolve(bestand[id]); } });
  };

  function seiteLaden(suche, protokoll) {
    var ziel = DOM.knotenBauen("main");
    ziel.id = "rezept";
    globalThis.location = { protocol: protokoll || "http:", search: suche };
    return A.start().then(function () { return ziel; });
  }
  function texte(ziel, auswahl) {
    return ziel.querySelectorAll(auswahl).map(function (k) { return k.textContent; });
  }

  // Das Netz darunter: kommt ein kaputtes Rezept an der Formpruefung
  // vorbei bis in die Uebersicht, kostet es seine Karte, nicht die Seite.
  var direkt = DOM.knotenBauen("div");
  var wirft = lade("maultaschen"); wirft.schritte[1].vorstufen = "s-teig";
  R.uebersichtRendern([bestand.spaetzle, wirft], direkt);
  pruefe("Uebersicht: ein Rezept, an dem die Rechnung wirft, kostet nur seine Karte",
    [texte(direkt, ".karte-titel"), texte(direkt, ".probleme p")],
    [["Spätzle"], ["Hier fehlt: maultaschen."]]);

  return Promise.resolve()
    .then(function () { return seiteLaden(""); })
    .then(function (ziel) {
      pruefe("Seite: die Uebersicht zeigt die heilen Karten und nennt die kaputten",
        [texte(ziel, ".karte-titel"), texte(ziel, ".probleme h2"), texte(ziel, ".probleme p")],
        [["Spätzle"], ["2 Rezepte sind beschädigt"], ["Hier fehlt: eierkuchen, omelett."]]);
      pruefe("Seite: mit dem Grund je Datei", texte(ziel, ".probleme li"),
        ["eierkuchen: tags ist nicht eine Liste von Texten",
         "omelett: Die Datei enthält kein Rezept-Objekt"]);
      return seiteLaden("", "file:");
    })
    .then(function (ziel) {
      pruefe("Seite: dasselbe per Doppelklick", texte(ziel, ".karte-titel"), ["Spätzle"]);
      return seiteLaden("?rezept=spaetzle");
    })
    .then(function (ziel) {
      pruefe("Seite: das heile Rezept steht da",
        [texte(ziel, "h1"), document.title], [["Spätzle"], "Spätzle — rezept-grid"]);
      return seiteLaden("?rezept=eierkuchen");
    })
    .then(function (ziel) {
      pruefe("Seite: das kaputte Rezept wird benannt statt geworfen",
        texte(ziel, ".probleme").join("").indexOf("tags ist nicht eine Liste von Texten") > -1, true);
      return seiteLaden("?einkauf=spaetzle:8,eierkuchen,gibtsnicht");
    })
    .then(function (ziel) {
      pruefe("Seite: die Einkaufsliste behaelt das heile Rezept",
        [texte(ziel, ".einkauf-quelle-name"), texte(ziel, ".portionen-knopf.ist-aktiv")],
        [["Spätzle"], ["8"]]);
      pruefe("Seite: und trennt beschaedigt von unbekannt", texte(ziel, ".probleme p"),
        ["Nicht auf der Liste: eierkuchen.", "Nicht auf der Liste: gibtsnicht."]);
      return seiteLaden("?rezept=constructor", "file:");
    })
    .then(function (ziel) {
      pruefe("Seite: ?rezept=constructor findet keine Objekt-Eigenschaft",
        texte(ziel, ".probleme").join("").indexOf("gibt es hier nicht") > -1, true);
      pruefe("Seite/T-0081: die Fehlerseite hat h1, Titel und Ansage",
        [ziel.querySelectorAll("h1").length, document.title, ziel.querySelector(".probleme").getAttribute("role")],
        [1, "Fehler — rezept-grid", "alert"]);
      // Zwei Leser:innen, zwei Saetze (T-0082): die Seite erklaert, die
      // Konsole nennt Datei und Manifest. Und nicht jeder Fehler heisst,
      // dass es das Rezept nicht gibt.
      var echtFehler = console.error, konsole = [];
      console.error = function (t) { konsole.push(t); };
      function mit(antwort, suche) {
        globalThis.fetch = antwort;
        return seiteLaden(suche).then(function (z) { return z.querySelector(".probleme p").textContent; });
      }
      // Ein Skript, das nicht ankommt, faellt sonst nur am Telefon auf.
      var echteListe = globalThis.RezeptStufenliste;
      delete globalThis.RezeptStufenliste;
      return seiteLaden("?rezept=spaetzle").then(function (z) {
        globalThis.RezeptStufenliste = echteListe;
        pruefe("Seite/T-0085: ein fehlendes Modul wird gemeldet, statt dass still etwas fehlt",
          [texte(z, ".probleme p"), konsole.splice(0)],
          [["Die Seite ist nur zum Teil angekommen. Bitte neu laden."], ["Nicht geladen: RezeptStufenliste"]]);
        return mit(function () { return Promise.resolve({ ok: false, status: 404 }); }, "?rezept=fehlt");
      })
        .then(function (t404) {
          return mit(function () { return Promise.resolve({ ok: false, status: 500 }); }, "?rezept=fehlt").then(function (t500) {
            return mit(function () { return Promise.resolve({ ok: false, status: 500 }); }, "?rezept=spaetzle").then(function (tAlt) {
              console.error = echtFehler;
              pruefe("Seite/T-0082: die Meldung kommt ohne Entwicklersprache aus und trennt weg von gerade nicht da",
                [t404, t500, tAlt].map(function (t) {
                  return [/gibt es hier nicht/.test(t), /gerade nicht laden/.test(t), /Manifest|\.json|HTTP|node /.test(t)];
                }), [[true, false, false], [false, true, false], [false, true, false]]);
              pruefe("Seite/T-0082: die Einzelheiten stehen in der Konsole",
                [konsole.length, konsole.every(function (t) { return /Manifest/.test(t); })], [3, true]);
            });
          });
        });
    })
    .then(function () {
      // Netz weg (T-0086): alle drei Seiten stehen, mit Hinweis und Datum.
      globalThis.fetch = function () { return Promise.reject(new TypeError("Failed to fetch")); };
      globalThis.REZEPTE_STAND = "2026-11-04";
      return seiteLaden("?rezept=spaetzle");
    })
    .then(function (ziel) {
      pruefe("Seite: ohne Netz steht das Rezept da, der Hinweis ganz oben",
        [ziel.children[0].textContent, texte(ziel, "h1")],
        ["Offline. Gezeigt wird die gespeicherte Fassung, Stand vom 4.11.2026.", ["Spätzle"]]);
      return seiteLaden("");
    })
    .then(function (ziel) {
      pruefe("Seite: ohne Netz steht die Uebersicht da, ohne Meldung zum Manifest",
        [texte(ziel, ".offline-hinweis").length, texte(ziel, ".karte-titel"), texte(ziel, ".probleme h2")],
        [1, ["Spätzle"], ["2 Rezepte sind beschädigt"]]);
      return seiteLaden("?einkauf=spaetzle");
    })
    .then(function (ziel) {
      pruefe("Seite: ohne Netz steht die Einkaufsliste da",
        [texte(ziel, ".offline-hinweis").length, ziel.querySelectorAll(".einkauf-posten").length > 0],
        [1, true]);
      delete globalThis.REZEPTE_STAND;
      return seiteLaden("?rezept=spaetzle", "file:");
    })
    .then(function (ziel) {
      pruefe("Seite: per Doppelklick ist das Manifest der Ladeweg, ohne Offline-Hinweis",
        [texte(ziel, "h1"), texte(ziel, ".offline-hinweis")], [["Spätzle"], []]);

      // Aus einem fremden Rezepttext darf kein ausfuehrbarer Link werden.
      function quelllink(url) {
        var r = lade("spaetzle"); r.quelle = { titel: "Q", url: url };
        var wo = DOM.knotenBauen("div");
        R.rezeptRendern(r, wo);
        return [wo.querySelectorAll(".quelle a").length, wo.querySelector(".quelle").textContent];
      }
      pruefe("Quelle: nur http(s) wird ein Link, der Name steht immer da (T-0086)",
        [quelllink("https://example.org/x"), quelllink("javascript:alert(1)"), quelllink(" JavaScript:alert(1)")],
        [[1, "Quelle: Q"], [0, "Quelle: Q"], [0, "Quelle: Q"]]);
      globalThis.location = { protocol: "http:", search: "" };
    });
}

// --- Oberflaeche: was der Mutationstest offen liess (T-0080) ----------
//
// Nur Verhalten, das jemand beim Kochen oder Einkaufen bemerkt. Was
// bewusst offen bleibt, steht bei T-0080 in TASK.md.
(function () {
  var ablageVorher = globalThis.localStorage;
  globalThis.localStorage = DOM.speicherBauen();
  function lade(id) {
    return JSON.parse(fs.readFileSync(path.join(rezeptOrdner, id + ".json"), "utf8"));
  }
  function zeigen(rezept) {
    var ziel = DOM.knotenBauen("div");
    ziel.className = "rezept";
    R.rezeptRendern(rezept, ziel);
    return ziel;
  }

  // Die Tabelle so auslegen, wie der Browser es tut: jede Zelle rutscht in
  // die naechste freie Spalte. Eine Zelle zu viel oder zu wenig verschiebt
  // alles rechts davon. Die Fuehrungslinie wird an derselben Auslegung
  // geprueft, nicht an der Reihenfolge im Code.
  var breiten = [], linien = [], linienZahl = 0;
  fs.readdirSync(rezeptOrdner).filter(function (d) { return /\.json$/.test(d); }).forEach(function (d) {
    var rezept = lade(d.replace(/\.json$/, ""));
    var modell = G.gridModellBauen(rezept);
    var belegt = modell.zeilen.map(function () { return []; });
    zeigen(rezept).querySelectorAll("tbody tr").forEach(function (tr, r) {
      var c = 0;
      tr.children.forEach(function (td) {
        while (belegt[r][c]) c++;
        for (var k = 0; k < td.rowSpan; k++) if (belegt[r + k]) belegt[r + k][c] = td;
      });
    });
    belegt.forEach(function (zeile, r) {
      if (zeile.length !== modell.spaltenAnzahl + 2) breiten.push(d + " Zeile " + r + ": " + zeile.length);
      zeile.slice(2).forEach(function (td, c) {
        if (!td.classList.contains("leer")) return;
        var soll = modell.spalten.some(function (s) {
          return s.bis === r && s.spalte > c && s.spalte < modell.spaltenAnzahl - 1;
        });
        if (soll) linienZahl++;
        if (td.classList.contains("fuehrungslinie") !== soll) linien.push(d + " Zeile " + r + " Spalte " + c);
      });
    });
  });
  pruefe("Tabelle/DOM: jede Zeile fuellt genau alle Spalten", breiten, []);
  pruefe("Tabelle/DOM: die Fuehrungslinie laeuft von der Blockkante nach links",
    [linien, linienZahl > 0], [[], true]);

  // Eine festgesetzte Hervorhebung darf nicht in den Kochmodus hinein.
  var sp = lade("spaetzle");
  var ziel = zeigen(sp);
  ziel.querySelectorAll(".schritt-knopf")[0].ausloesen("click");
  var festVorher = ziel.querySelectorAll(".gekoppelt-fest").length > 0;
  ziel.querySelector(".koch-start").ausloesen("click");
  pruefe("Kochmodus: der Start loest eine festgesetzte Hervorhebung",
    [festVorher, document.body.classList.contains("kochmodus"),
     ziel.querySelectorAll(".gekoppelt-fest").length], [true, true, 0]);
  var leisten = document.body.querySelectorAll(".koch-leiste");
  leisten[leisten.length - 1].querySelector(".koch-knopf-aus").ausloesen("click");

  pruefe("Rezept/DOM: Hinweise und Wortlaut stehen da, auch in der Stufenliste",
    [ziel.querySelectorAll(".hinweise li").map(function (li) { return li.textContent; }),
     ziel.querySelectorAll(".stufenliste .anweisung-text").map(function (p) { return p.textContent; })],
    [sp.hinweise, G.gridModellBauen(sp).spalten.map(function (s) { return s.schritt.anweisung; })]);

  pruefe("Rezept/DOM: Ausstattung und Tags stehen auch einzeln im Anhang",
    [["Topf", []], [undefined, ["schnell"]], [undefined, []]].map(function (fall) {
      var r = lade("spaetzle"); r.tags = fall[1];
      if (fall[0]) r.gefaess = fall[0]; else delete r.gefaess;
      var z = zeigen(r);
      return [z.querySelectorAll(".gefaess").length, z.querySelectorAll(".tags li").length,
              z.querySelectorAll(".rezept-anhang").length];
    }), [[1, 0, 1], [0, 1, 1], [0, 0, 0]]);

  // Die Portionszahl aus der Ablage gilt fuer beide Ansichten.
  globalThis.localStorage = DOM.speicherBauen();
  M.schreiben("rezept:spaetzle", { portionen: 8, abgehakt: [] });
  var acht = zeigen(sp);
  pruefe("Merker/DOM: die gemerkte Portionszahl gilt auch in der Stufenliste",
    [acht.querySelectorAll(".grid .menge")[0].textContent,
     acht.querySelectorAll(".stufenliste .menge").some(function (m) { return m.textContent === "800 g"; })],
    ["800 g", true]);

  // Kochleiste: Raender und Zeitbalken.
  globalThis.localStorage = DOM.speicherBauen();
  var echteUhr = Date.now, versatz = 0;
  var echtInterval = globalThis.setInterval, echtClear = globalThis.clearInterval;
  var tick = null;
  globalThis.setInterval = function (fn) { tick = fn; return 1; };
  globalThis.clearInterval = function () {};
  Date.now = function () { return echteUhr() + versatz; };
  try {
    var still = { an: function () {}, aus: function () {} };
    var km = K.kochmodusBauen(G.gridModellBauen(sp), zeigen(sp),
      { vorbereiten: function () {}, abgelaufen: function () {} }, still);
    km.starten();
    km.gehe(0); km.gehe(-1);
    var links = km.zustand().aktiv;
    km.gehe(km.stufen.length - 1); km.gehe(km.stufen.length);
    pruefe("Kochmodus: vor der ersten und nach der letzten Stufe geht es nicht weiter",
      [links, km.zustand().aktiv], [0, km.stufen.length - 1]);

    var i = km.stufen.findIndex(function (s) { return s.schritt.dauer_s >= 60; });
    km.gehe(i);
    var alle = document.body.querySelectorAll(".koch-zeitbalken-fuellung");
    var fuellung = alle[alle.length - 1];
    var anfang = parseFloat(fuellung.style.width);
    km.timerUmschalten();
    versatz = km.stufen[i].schritt.dauer_s * 250;   // ein Viertel der Zeit
    tick();
    pruefe("Kochmodus: der Zeitbalken fuellt sich mit der verstrichenen Zeit",
      [anfang, Math.round(parseFloat(fuellung.style.width))], [0, 25]);
    globalThis.confirm = function () { return true; };
    km.beenden();
    delete globalThis.confirm;
  } finally {
    Date.now = echteUhr;
    globalThis.setInterval = echtInterval;
    globalThis.clearInterval = echtClear;
  }

  // Einkauf: Link der Uebersicht, Adresse nach dem Umschalten, Tastatur.
  globalThis.localStorage = DOM.speicherBauen();
  var uebersicht = DOM.knotenBauen("div");
  R.uebersichtRendern([sp, lade("maultaschen")], uebersicht);
  uebersicht.querySelectorAll("input").forEach(function (k) { k.checked = true; k.ausloesen("change"); });
  var adresse = uebersicht.querySelector(".einkauf-leiste a").href;
  pruefe("Uebersicht: der Link zur Einkaufsliste nennt alle gewaehlten Rezepte lesbar",
    globalThis.RezeptEinkauf.auswahlLesen(adresse.split("?einkauf=")[1] || "")
      .map(function (a) { return a.id; }).sort(), ["maultaschen", "spaetzle"]);

  var einkauf = DOM.knotenBauen("div"), geschrieben = [];
  var echtReplace = globalThis.history.replaceState;
  globalThis.history.replaceState = function (a, b, url) { geschrieben.push(url); };
  R.einkaufRendern([{ rezept: sp, portionen: 4 }], einkauf);
  einkauf.querySelectorAll(".portionen-knopf")[3].ausloesen("click");
  globalThis.history.replaceState = echtReplace;
  pruefe("Einkauf/DOM: die Adresse fuehrt nach dem Umschalten zur selben Liste",
    geschrieben, ["index.html?einkauf=spaetzle:8"]);
  pruefe("Tastatur: jede Zutat und jeder Einkaufsposten ist mit Tab erreichbar",
    [zeigen(sp).querySelectorAll("td.zutat"), einkauf.querySelectorAll(".einkauf-posten")]
      .map(function (l) { return l.length > 0 && l.every(function (k) { return k.tabIndex === 0; }); }),
    [true, true]);

  // Die Attrappe selbst: ein Selektor trifft das Gemeinte oder bricht ab.
  var probe = DOM.knotenBauen("div"), kind = DOM.knotenBauen("p"), laut = 0;
  kind.dataset.schritt = "s1";
  probe.appendChild(DOM.knotenBauen("p"));
  probe.appendChild(kind);
  ["#x", "p > a", "[a^=\"b\"]", "*"].forEach(function (s) {
    try { probe.querySelectorAll(s); } catch (e) { laut++; }
  });
  pruefe("Attrappe: [name] trifft nur Knoten mit dem Attribut, Unbekanntes wirft",
    [probe.querySelectorAll("[data-schritt]").length, laut], [1, 4]);

  // Tastatur und Vorlesezustand.
  function taste(knoten, key) {
    var verhindert = 0;
    knoten.ausloesen("keydown", { key: key, preventDefault: function () { verhindert++; } });
    return [knoten.getAttribute("aria-checked"), verhindert];
  }
  pruefe("Tastatur: Leertaste und Enter haken ab, ohne zu rollen",
    [zeigen(sp).querySelectorAll("td.zutat")[0], einkauf.querySelectorAll(".einkauf-posten")[0]]
      .map(function (k) { return [taste(k, " "), taste(k, "Enter"), taste(k, "a")]; }),
    [[["true", 1], ["false", 1], ["false", 0]], [["true", 1], ["false", 1], ["false", 0]]]);

  globalThis.localStorage = DOM.speicherBauen();
  var blatt = zeigen(sp);
  function gedrueckt() {
    return blatt.querySelectorAll(".portionen-knopf")
      .filter(function (k) { return k.getAttribute("aria-pressed") === "true"; })
      .map(function (k) { return k.textContent; });
  }
  var anfangs = gedrueckt();
  blatt.querySelectorAll(".portionen-knopf")[3].ausloesen("click");
  pruefe("Portionen: genau der gewaehlte Knopf wird als gedrueckt vorgelesen",
    [anfangs, gedrueckt()], [["4"], ["8"]]);

  // Ueberfahren hebt die Zutaten der Stufe hervor, im Kochmodus nicht.
  var zelle = blatt.querySelectorAll("[data-schritt]")[0];
  function hervor(art) { zelle.ausloesen(art); return blatt.querySelectorAll("td.gekoppelt").length > 1; }
  var drauf = hervor("mouseenter"), weg = hervor("mouseleave");
  document.body.classList.add("kochmodus");
  var imKochmodus = hervor("mouseenter");
  document.body.classList.remove("kochmodus");
  pruefe("Kopplung: Ueberfahren hebt hervor und laesst los, im Kochmodus gar nicht",
    [drauf, weg, imKochmodus], [true, false, false]);

  // Ohne Ruhezeit gibt es keine Kachel "0 Sek ohne Zutun".
  var knapp = lade("spaetzle");
  knapp.schritte.forEach(function (s) { delete s.unbeaufsichtigt; });
  knapp.gefaess = "Topf";
  var knappZiel = zeigen(knapp);
  pruefe("Kopf: ohne Ruhezeit keine Nullkachel, und die Ausstattung klebt nicht",
    [knappZiel.querySelectorAll(".kennzahl-label").map(function (k) { return k.textContent; }),
     knappZiel.querySelector(".gefaess").textContent],
    [["Arbeit", "gesamt"], "Ausstattung Topf"]);

  // Der echte Signalgeber an einem nachgebauten Tonkontext.
  var toene = [], wieder = 0, vibriert = 0;
  function param() { return { value: 0, exponentialRampToValueAtTime: function () {} }; }
  var acVorher = globalThis.AudioContext;
  var navVorher = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  globalThis.AudioContext = function () {
    return {
      state: "suspended", currentTime: 0, destination: {},
      resume: function () { wieder++; this.state = "running"; },
      createGain: function () { return { gain: param(), connect: function () {} }; },
      createOscillator: function () {
        var ton = { frequency: param(), connect: function () {}, stop: function () {},
                    start: function (t) { toene.push([ton.frequency.value, t]); } };
        return ton;
      }
    };
  };
  Object.defineProperty(globalThis, "navigator",
    { configurable: true, value: { vibrate: function () { vibriert++; } } });
  var geber = K.signalgeberBauen();
  geber.vorbereiten();
  var beimStart = wieder;
  geber.abgelaufen();
  if (navVorher) Object.defineProperty(globalThis, "navigator", navVorher); else delete globalThis.navigator;
  if (acVorher) globalThis.AudioContext = acVorher; else delete globalThis.AudioContext;
  pruefe("Alarm: Start schaltet den Ton frei, der Ablauf gibt zwei Toene und vibriert",
    [beimStart, toene, vibriert], [1, [[880, 0], [880, 0.35]], 1]);

  // Gesperrte Ablage: schon der Zugriff auf die Eigenschaft wirft.
  delete globalThis.localStorage;
  Object.defineProperty(globalThis, "localStorage",
    { configurable: true, get: function () { throw new Error("SecurityError"); } });
  var wurf = null, titel = null;
  try { titel = zeigen(sp).querySelector("h1").textContent; } catch (e) { wurf = e.message; }
  delete globalThis.localStorage;
  pruefe("Merker: eine gesperrte Ablage haelt die Rezeptseite nicht auf", [wurf, titel], [null, "Spätzle"]);
  if (ablageVorher) globalThis.localStorage = ablageVorher;
})();

ladewegPruefen().then(bestandLadewegPruefen).then(seitenPruefen).then(function () {
  console.log(fehler === 0 ? "\nALLE PRUEFUNGEN GRUEN" : "\n" + fehler + " FEHLER");
  process.exit(fehler ? 1 : 0);
});
