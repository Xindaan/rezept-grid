# STATE.md — rezept-grid

Stand: 2026-12-30. Langtext bis 08.10.: `docs/state_archiv_2026-10-21.md` (wortgleich).

## Ziel

Statische Rezept-App in Chu-Tabellen-Notation fuer Familie+Freunde; neue
Rezepte werden in Claude-Code-Sessions (Abo, keine API) zu JSON
konvertiert.

Erfolgskriterium (bestaetigt 2026-11-04): Jedes Rezept im Bestand
rendert auf Telefon und Tablet ohne Meldung, die Kacheln im Kopf gehen
auf, Einkaufsliste und Kochmodus sind auf dem Telefon bedienbar, und
`node tools/pruefe-grid.js` ist gruen.

## Status

- **Funktional fertig**, auch per Doppelklick ohne Server. Fuenf Rezepte
  (`eierkuchen`, `pfannkuchen`, `spaetzle`, `maultaschen`,
  `omelett-mit-pilzen`), Portions-Skalierung, Kochmodus mit Uhr je Stufe,
  Zutaten abhaken, Einkaufsliste, Merker (24 h), Lesehilfe,
  Druck-Stylesheet. Repo oeffentlich, Pages laeuft (T-0009).
- **Review Oktober 2026 abgearbeitet und veroeffentlicht** (T-0071 bis
  T-0086, Bericht `docs/review-2026-10.md`), auf `main` gepusht am
  2026-12-23.
- **Ein kaputtes Rezept** faellt einzeln aus, mit Meldung; Uebersicht und
  andere Seiten laufen weiter (T-0077).
- **T-0092 und T-0093 umgesetzt, noch nicht veroeffentlicht:** Zweig
  `claude/entscheidungen-t0089-t0094`, wartet auf Freigabe.
- **Auslieferung:** `index.html` traegt je Datei eine Kennung aus dem
  Inhalt. Nach jeder Aenderung an `js/`, `css/` oder `rezepte/`:
  `node tools/build-manifest.js`, `index.html` mit committen (T-0086).
- **Pruefung:** `node tools/pruefe-grid.js` — 489 gruen (2026-12-30).
  Prueft Schema, Layout, Zeitplan, Manifest, Kennungen und per
  `tools/dom-attrappe.js` die DOM-Schicht.
- Vorschau: `python3 -m http.server 8412 --bind 127.0.0.1`.

## Live-Risiken / Stolpersteine

- Neuer Klon ohne `git config core.hooksPath .githooks`: dann laeuft die
  Pruefung vor dem Push nicht (T-0090, README).
- Umschaltpunkte im CSS und echter Umbruch sind nur im Browser messbar,
  nicht in der Pruefung (T-0080).
- Wake Lock und Alarmton sind nur am Nachbau belegt, endgueltig nur auf
  dem Geraet pruefbar (T-0076).

## Bei Dir

- Auf dem Telefon ansehen: Text und Platz der Lesehilfe, Kreise zum
  Abhaken, groessere Schrift, Einkaufsliste mit aufgerundeten Stueckzahlen.
- Kochmodus einmal auf dem Telefon: Schirm bleibt an, Ton kommt (T-0076).
- Freigabe: T-0092 und T-0093 auf `main` bringen und pushen (geht sofort live).

## Next actions

1. T-0092 und T-0093 veroeffentlichen, sobald freigegeben.
2. T-0089 und T-0094 warten auf ihren Ausloeser (TASK.md, Backlog).

## Termine

keine

## Letzte Done

- T-0093 Ruecksprung "zur Tabelle" im Wortlaut (2026-12-30)
- T-0092 Omelett-Hinweis ohne feste Menge (2026-12-30)
- T-0090 Pruefung vor dem Push per pre-push-Hook (2026-12-23)
- T-0091 Vorrat auf der Einkaufsliste, Leitungswasser raus (2026-12-23)
- T-0080 Pruefsuite: Oberflaeche geprueft, Attrappe treuer (2026-12-22)

<!-- snapshot-ende -->
