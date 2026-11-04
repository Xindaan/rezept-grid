# STATE.md — rezept-grid

Stand: 2026-11-04. Langtext bis 08.10.: `docs/state_archiv_2026-10-21.md` (wortgleich).

## Ziel

Statische Rezept-App in Chu-Tabellen-Notation fuer Familie+Freunde; neue
Rezepte werden in Claude-Code-Sessions (Abo, keine API) zu JSON
konvertiert.

Vorschlag, vom Maintainer unbestaetigt — Erfolgskriterium (beobachtbar): Jedes
Rezept im Bestand rendert auf Telefon und Tablet ohne Meldung, die Kacheln
im Kopf gehen auf, und `node tools/pruefe-grid.js` ist gruen.

## Status

- **Funktional fertig**, auch per Doppelklick ohne Server. Fuenf Rezepte
  (`eierkuchen`, `pfannkuchen`, `spaetzle`, `maultaschen`,
  `omelett-mit-pilzen`), Portions-Skalierung, Kochmodus mit Uhr je Stufe,
  Zutaten abhaken, Einkaufsliste, Merker (24 h), Druck-Stylesheet. Repo
  oeffentlich, Pages laeuft (T-0009).
- **Zeilenreihenfolge wird berechnet** (T-0079): aus dem Stufenbaum,
  nicht aus der Array-Reihenfolge. Gemeldet wird nur noch echte
  Verschraenkung (eine Stufe in zwei spaeteren weiterverwendet).
- **Eine Rechnung fuer jede Zeit** (T-0059, T-0070, T-0074): Kopf,
  Zeitachse und Uebersichtskarte lesen denselben Einpersonen-Plan; die
  Zeitachse ist im Browser nachgemessen (Marken auf den Spaltengrenzen).
- **Pruefung:** `node tools/pruefe-grid.js` — 355/355 gruen
  (2026-11-04). Prueft Schema, Layout, Zeitplan, Manifest und per
  `tools/dom-attrappe.js` die DOM-Schicht. Nach jeder Rezeptaenderung:
  `node tools/build-manifest.js`.
- **Review Oktober 2026** (T-0088): Bericht `docs/review-2026-10.md`,
  Aufgaben T-0071 bis T-0087. T-0071 bis T-0076 und T-0079 umgesetzt;
  T-0077, T-0078 (neu zugeschnitten), T-0080 bis T-0087 offen.
- Vorschau: `python3 -m http.server 8412` (`.claude/launch.json`).

## Live-Risiken / Stolpersteine

- Ein kaputtes Rezept (falscher Typ, Tippfehler im Feld) legt die ganze
  Uebersicht lahm; der Schema-Waechter sieht es nicht (T-0077).
- Auslieferung ohne Versionskennung: Browser mischen alte und neue
  Dateien, in der Vorschau am 2026-11-04 wieder gemessen (T-0086).
  Vor jeder Browserpruefung die Dateien mit `cache: "reload"` holen.
- Kochleiste und Stufenliste sind duenn durch Tests gedeckt; die
  DOM-Attrappe weicht vom Browser ab (T-0080).
- Wake Lock und Ton sind nur per Attrappe belegt, endgueltig nur auf
  Hardware pruefbar (T-0076).
- Autorenweg: "Ofen vorheizen" als eigener Strang faellt aus dem Plan
  (T-0078).

## Bei Dir

- T-0084: Kuechenurteile zu Maultaschen, Spaetzle-Teig und Pfannkuchen
  entscheiden (Entscheidung beim Maintainer).
- T-0078: Vorheizen im Modell tragen ODER als Ausweg in der Anleitung
  festschreiben.
- Erfolgskriterium oben bestaetigen oder aendern.
- Wake Lock und Alarmton einmal auf dem Telefon ausprobieren (T-0076).

## Next actions

1. T-0077 Kaputte Daten legen keine Seite lahm.
2. T-0078 Vorheizen, sobald entschieden; Plan-Ausgabe im Pruefskript.
3. T-0080 Pruefsuite: Attrappe treuer, `app.start` pruefbar.

## Termine

keine

## Letzte Done

- T-0076 Kochmodus: Fokus rein und raus, Modifier-Tasten, Wake Lock nach
  Sichtwechsel, Ton-resume beim Alarm (2026-11-04)
- T-0079 Zeilenreihenfolge aus dem Stufenbaum; T-0078 neu zugeschnitten
  (2026-11-04)
- T-0075 Einkaufsliste: gemerkte Portionen, Haken je Liste, URL streng,
  360 px ohne Ueberlauf (2026-11-04)
- T-0074 Zeitmass-Aussagen stimmen (2026-10-08)

<!-- snapshot-ende -->
