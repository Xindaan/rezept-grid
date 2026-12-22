// versionen.js — Versionskennungen in index.html (T-0086).
//
// Ohne Kennung darf ein Browser nach dem Veroeffentlichen eine frische
// index.html mit alten Skripten aus seinem Zwischenspeicher mischen; in der
// Vorschau ist genau das passiert. Deshalb traegt jedes Skript und das
// Stylesheet eine Kennung aus seinem INHALT (`js/grid.js?v=1a2b3c4d`):
// aendert sich die Datei, aendert sich die Adresse, und der Browser muss
// sie neu holen. Unveraenderte Dateien bleiben im Zwischenspeicher.
//
// Per Doppelklick (file://) wird der Teil hinter dem Fragezeichen beim
// Oeffnen der Datei ignoriert.
//
// Geschrieben von tools/build-manifest.js, nachgerechnet von
// tools/pruefe-grid.js.

"use strict";
var fs = require("fs"), path = require("path"), crypto = require("crypto");

function kennung(pfad) {
  return crypto.createHash("sha1").update(fs.readFileSync(pfad)).digest("hex").slice(0, 8);
}

// Gibt den Text von index.html mit frischen Kennungen zurueck. Trifft jeden
// Verweis auf eine eigene .js- oder .css-Datei, mit und ohne alte Kennung.
function versionenSetzen(html, wurzel) {
  return html.replace(/(src|href)="((?:[\w-]+\/)*[\w.-]+\.(?:js|css))(?:\?v=[0-9a-f]*)?"/g,
    function (_, attribut, datei) {
      return attribut + '="' + datei + "?v=" + kennung(path.join(wurzel, datei)) + '"';
    });
}

module.exports = { versionenSetzen: versionenSetzen };
