# STATE.md — rezept-grid

Stand: 2026-12-22. Langtext bis 08.10.: `docs/state_archiv_2026-10-21.md` (wortgleich).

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
- **Review Oktober 2026 abgearbeitet** (T-0071 bis T-0086, Bericht
  `docs/review-2026-10.md`). Das letzte Paket (T-0077, T-0080 bis T-0083,
  T-0085, T-0086) liegt auf dem Branch
  `claude/review-t0077-t0086-377306`, nicht auf `main` und nicht
  veroeffentlicht.
- **Ein kaputtes Rezept** faellt einzeln aus, mit Meldung; Uebersicht und
  andere Seiten laufen weiter (T-0077).
- **Auslieferung:** `index.html` traegt je Datei eine Kennung aus dem
  Inhalt. Nach jeder Aenderung an `js/`, `css/` oder `rezepte/`:
  `node tools/build-manifest.js`, `index.html` mit committen (T-0086).
- **Pruefung:** `node tools/pruefe-grid.js` — 473 gruen (2026-12-22).
  Prueft Schema, Layout, Zeitplan, Manifest, Kennungen und per
  `tools/dom-attrappe.js` die DOM-Schicht.
- Vorschau: `python3 -m http.server 8412 --bind 127.0.0.1`.

## Live-Risiken / Stolpersteine

- Wer Dateien aendert und das Bauen vergisst, liefert alte Fassungen aus.
  Die Pruefung meldet es, aber nichts erzwingt sie vor dem Push (T-0090).
- Umschaltpunkte im CSS und echter Umbruch sind nur im Browser messbar,
  nicht in der Pruefung (T-0080).
- Wake Lock und Alarmton sind nur am Nachbau belegt, endgueltig nur auf
  dem Geraet pruefbar (T-0076).

## Bei Dir

- Branch ansehen und zur Veroeffentlichung freigeben. Ansehen lohnt sich
  bei: Text und Platz der Lesehilfe, Kreise zum Abhaken, groessere
  Schrift, Einkaufsliste mit aufgerundeten Stueckzahlen.
- Kochmodus einmal auf dem Telefon: Schirm bleibt an, Ton kommt (T-0076).
- Vorlagen T-0089 bis T-0094 entscheiden (je mit Empfehlung in TASK.md).

## Next actions

1. Branch nach Freigabe mergen und veroeffentlichen.
2. T-0091 Vorraete auf der Einkaufsliste, sobald entschieden.
3. T-0090 Pruefung vor dem Push, sobald entschieden.

## Termine

keine

## Letzte Done

- T-0080 Pruefsuite: Oberflaeche geprueft, Attrappe treuer (2026-12-22)
- T-0085 Gemeinsame Bausteine in `js/dom.js`, Doku auf Stand (2026-12-22)
- T-0082 Lesehilfe, Klartext, Schriftgroessen, Abhak-Kreis (2026-12-22)
- T-0083 Mengenanzeige und zusammengefasste Einkaufsliste (2026-12-22)
- T-0081 Barrierefreiheit: Kontraste, Namen, Fokus (2026-12-22)

<!-- snapshot-ende -->
