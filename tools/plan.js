// plan.js — den berechneten Plan eines einzelnen Rezepts ausgeben (T-0078).
//
//   node tools/plan.js rezepte/spaetzle.json
//
// Fuer den Autorenweg: wer ein Rezept konvertiert, sieht hier, in welcher
// Reihenfolge der Planer die Stufen legt (die Array-Reihenfolge muss ihr
// folgen, Fallstrick 10), welche Spalte und welche Zeilen jede Stufe
// bekommt, und welche Werte zeit_aktiv_s und zeit_gesamt_s haben sollten.
// Nur lesend; die volle Pruefung bleibt tools/pruefe-grid.js.

"use strict";
var fs = require("fs"), path = require("path");
require("../js/zeitmass.js");
require("../js/grid.js");
require("../js/portionen.js");
require("../js/schema.js");

var datei = process.argv[2];
if (!datei) {
  console.log("Aufruf: node tools/plan.js <rezept.json>");
  process.exit(2);
}
var rezept = JSON.parse(fs.readFileSync(path.resolve(datei), "utf8"));
var schemaFehler = globalThis.RezeptSchema.pruefen(rezept);
if (schemaFehler.length) {
  console.log("Schema:");
  schemaFehler.forEach(function (f) { console.log("  - " + f.text); });
  console.log("");
}
if (schemaFehler.some(function (f) { return f.schwer; })) {
  console.log("Damit laesst sich kein Plan rechnen.");
  process.exit(1);
}
var m = globalThis.RezeptGrid.gridModellBauen(rezept);

function min(s) { return s === null || s === undefined ? "-" : String(Math.round(s / 6) / 10); }
function spalte(text, breite) { text = String(text); while (text.length < breite) text += " "; return text; }

console.log(rezept.titel + " (" + datei + ")\n");
console.log(spalte("#", 3) + spalte("Stufe", 22) + spalte("von-bis Min", 13) + spalte("Spalte", 8) +
            spalte("Zeilen", 8) + "Art");
m.spalten.forEach(function (s, i) {
  var falsch = i > 0 && s.start < m.spalten[i - 1].start ? "   <- beginnt vor der Stufe davor" : "";
  console.log(spalte(i + 1, 3) + spalte(s.schritt.id, 22) +
              spalte(min(s.start) + "-" + min(s.ende), 13) + spalte(s.spalte, 8) +
              spalte(s.von + "-" + s.bis, 8) +
              (s.schritt.unbeaufsichtigt ? "laeuft von allein" : "Arbeit") + falsch);
});

var ende = m.spalten.reduce(function (a, s) { return Math.max(a, s.ende || 0); }, 0);
var arbeit = m.spalten.reduce(function (a, s) {
  return a + (s.schritt.unbeaufsichtigt ? 0 : (s.schritt.dauer_s || 0));
}, 0);
console.log("\nPlanende:      " + min(ende) + " Min  -> zeit_gesamt_s " + ende +
            " (im Rezept: " + rezept.zeit_gesamt_s + ")");
console.log("Arbeit:        " + min(arbeit) + " Min  -> zeit_aktiv_s " + arbeit +
            " (im Rezept: " + rezept.zeit_aktiv_s + ")");
if (m.probleme.length) {
  console.log("\nMeldungen:");
  m.probleme.forEach(function (p) { console.log("  - " + p); });
}
