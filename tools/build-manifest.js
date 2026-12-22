#!/usr/bin/env node
// build-manifest.js — buendelt alle rezepte/*.json zu rezepte/manifest.js
// und setzt die Versionskennungen in index.html (T-0086).
//
// Warum es das gibt: Beim Oeffnen von index.html per file:// blockieren
// Chrome, Firefox und Safari fetch() auf lokale Dateien. Das Manifest ist
// die einzige Form, in der die App die Rezepte dann noch lesen kann.
// Ueber http(s) (GitHub Pages, T-0009) wird es nicht benutzt — dort holt
// app.js die JSON-Dateien direkt; nur ohne Netz zeigt sie die Fassung von
// hier, mit dem Datum aus REZEPTE_STAND (T-0086).
//
// Quelle der Wahrheit bleiben die .json-Dateien. Nach jeder Aenderung an
// rezepte/, js/ oder css/ neu laufen lassen:  node tools/build-manifest.js

"use strict";

var fs = require("fs");
var path = require("path");
var V = require("./versionen.js");

var wurzel = path.resolve(__dirname, "..");
var rezeptOrdner = path.join(wurzel, "rezepte");
var ziel = path.join(rezeptOrdner, "manifest.js");

var dateien = fs.readdirSync(rezeptOrdner)
  .filter(function (d) { return d.endsWith(".json"); })
  .sort();

var teile = [
  "// GENERIERT von tools/build-manifest.js — nicht von Hand bearbeiten.",
  "// Quelle der Wahrheit sind die .json-Dateien in diesem Ordner.",
  "window.REZEPTE = window.REZEPTE || {};",
  ""
];

var fehler = 0;

dateien.forEach(function (datei) {
  var pfad = path.join(rezeptOrdner, datei);
  var rezept;
  try {
    rezept = JSON.parse(fs.readFileSync(pfad, "utf8"));
  } catch (e) {
    console.error("FEHLER  " + datei + ": kein gueltiges JSON — " + e.message);
    fehler++;
    return;
  }
  var erwarteteId = path.basename(datei, ".json");
  if (rezept.id !== erwarteteId) {
    console.error('FEHLER  ' + datei + ': id "' + rezept.id + '" passt nicht zum Dateinamen.');
    fehler++;
    return;
  }
  teile.push('window.REZEPTE[' + JSON.stringify(rezept.id) + '] = ' + JSON.stringify(rezept, null, 2) + ";");
  teile.push("");
  console.log("ok      " + datei);
});

if (fehler > 0) {
  console.error("\n" + fehler + " Datei(en) uebersprungen.");
  process.exit(1);
}

// Das Datum sagt, von wann die Rezepte sind — nicht, wann das Skript zuletzt
// lief. Hat sich an ihnen nichts geaendert, bleibt es stehen.
var STAND = /^window\.REZEPTE_STAND = "(\d{4}-\d{2}-\d{2})";\n/m;
var inhalt = teile.join("\n");
var bisher = fs.existsSync(ziel) ? fs.readFileSync(ziel, "utf8") : "";
var alterStand = STAND.exec(bisher);
var heute = new Date();
var stand = alterStand && bisher.replace(STAND, "") === inhalt
  ? alterStand[1]
  : [heute.getFullYear(), heute.getMonth() + 1, heute.getDate()].map(function (n) {
      return String(n).padStart(2, "0");
    }).join("-");
var kopfzeile = "window.REZEPTE = window.REZEPTE || {};\n";
fs.writeFileSync(ziel, inhalt.replace(kopfzeile,
  kopfzeile + 'window.REZEPTE_STAND = "' + stand + '";\n'), "utf8");

// Erst jetzt: die Kennung des Manifests haengt an seinem Inhalt.
var seite = path.join(wurzel, "index.html");
var html = fs.readFileSync(seite, "utf8");
var neu = V.versionenSetzen(html, wurzel);
if (neu !== html) fs.writeFileSync(seite, neu, "utf8");
console.log("\ngeschrieben: rezepte/manifest.js (" + dateien.length + " Rezept(e))");
console.log(neu === html ? "unveraendert: index.html" : "geschrieben: index.html (Versionskennungen)");
