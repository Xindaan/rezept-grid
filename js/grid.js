// grid.js — Layout-Berechnung fuer die Chu-Tabelle.
//
// Kern des Projekts: aus einem Rezept nach docs/schema.md wird das
// Tabellen-Layout BERECHNET (Zeilenreihenfolge, rowspans, Luecken).
// Reine Rechnung, kein DOM, kein I/O — damit testbar und wiederverwendbar.
// Braucht js/zeitmass.js (der Zeitplan bestimmt die Spalten, T-0032);
// deshalb steht zeitmass.js in index.html davor.

(function (global) {
  "use strict";

  // Baut das Grid-Modell. Liefert immer ein Ergebnis; erkannte Fehler
  // stehen in `probleme` und werden sichtbar gemacht statt zu werfen —
  // ein halb kaputtes Rezept soll trotzdem etwas anzeigen.
  function gridModellBauen(rezept) {
    var probleme = [];
    var zutatNachId = new Map();
    var i;

    for (i = 0; i < rezept.zutaten.length; i++) {
      var z = rezept.zutaten[i];
      if (zutatNachId.has(z.id)) {
        probleme.push('Zutaten-ID "' + z.id + '" ist doppelt vergeben.');
      }
      zutatNachId.set(z.id, z);
    }

    // Ohne die Meldung verwiese jede Vorstufe still auf die letzte Stufe
    // dieses Namens (T-0077).
    var schrittIds = new Set();
    rezept.schritte.forEach(function (s) {
      if (schrittIds.has(s.id)) probleme.push('Schritt-ID "' + s.id + '" ist doppelt vergeben.');
      schrittIds.add(s.id);
    });

    // --- 1. Zeilenreihenfolge = Reihenfolge der Erstverwendung ---------
    var zeilen = [];
    var zeileVonZutat = new Map();

    rezept.schritte.forEach(function (schritt) {
      (schritt.zutaten || []).forEach(function (zid) {
        var zutat = zutatNachId.get(zid);
        if (!zutat) {
          probleme.push('Schritt "' + schritt.id + '" verweist auf die unbekannte Zutat "' + zid + '".');
          return;
        }
        if (zeileVonZutat.has(zid)) {
          probleme.push('Zutat "' + zid + '" wird in mehreren Schritten gelistet. Eine Zutat belegt genau eine Zeile — mehrfach verwendete Zutaten brauchen je einen eigenen Eintrag (siehe docs/schema.md).');
          return;
        }
        zeileVonZutat.set(zid, zeilen.length);
        zeilen.push({ zutat: zutat, schrittId: schritt.id });
      });
    });

    // --- 1b. Zeilenreihenfolge aus dem Stufenbaum (T-0079) -----------
    // Die Erstverwendung allein haengt an der Array-Reihenfolge: stehen
    // zwei unabhaengige Straenge im Array verschraenkt (A1, B1, A2), liegt
    // die Zeile von B1 mitten im Block von A2, und das Rezept galt als
    // "nicht zusammenhaengend", obwohl es darstellbar ist. Gemessen: 25 bis
    // 30 % zufaelliger Rezepte ohne Verschraenkung (Review planer-6).
    //
    // Deshalb wird umgeordnet, in Nachordnung des Stufenbaums: erst die
    // Zeilen der Vorstufen, dann die eigenen. So liegt jeder Teilbaum
    // geschlossen beieinander. Geschwister kommen in der Reihenfolge ihrer
    // fruehesten Erstverwendung — wo die Erstverwendung schon
    // zusammenhaengend war, aendert sich dadurch nichts (die fuenf Rezepte
    // des Bestands bleiben, wie sie waren).
    //
    // Was so nicht aufgeht, ist echte Verschraenkung: eine Stufe, die in
    // ZWEI spaeteren weiterverwendet wird. Sie steht nur einmal da, und
    // Schritt 2 meldet die Luecke wie bisher.
    zeilen = zeilenNachStufenbaum(rezept.schritte, zeilen, zeileVonZutat,
      global.RezeptZeitmass.vorstufenIds(rezept.schritte));
    zeilen.forEach(function (zeile, idx) { zeileVonZutat.set(zeile.zutat.id, idx); });

    // Nicht referenzierte Zutaten haengen unten an, damit sie nicht
    // stillschweigend verschwinden.
    rezept.zutaten.forEach(function (zutat) {
      if (zeileVonZutat.has(zutat.id)) return;
      probleme.push('Zutat "' + zutat.id + '" wird von keinem Schritt verwendet.');
      zeileVonZutat.set(zutat.id, zeilen.length);
      zeilen.push({ zutat: zutat, schrittId: null });
    });

    // --- 2. Zeilenblock je Schritt ------------------------------------
    // block(s) = eigene neue Zutaten + Bloecke aller Vorstufen.
    var zeilenVonSchritt = new Map(); // schritt-id -> Set<zeilenindex>
    var spalten = [];

    // Die Default-Regel steht in zeitmass.js (T-0049). Hier wird die
    // ID-Form gebraucht, nicht die gefilterte Indexform: unbekannte
    // Vorstufen sollen gemeldet werden, nicht verschwinden.
    var vorstufenJeSchritt = global.RezeptZeitmass.vorstufenIds(rezept.schritte);
    var wurzelOhneZeilen = [];

    rezept.schritte.forEach(function (schritt, index) {
      var vorstufen = vorstufenJeSchritt[index];

      var meine = new Set();
      // Zeilen der Zutaten, die genau bei diesem Schritt dazukommen —
      // getrennt vom geerbten Block, weil der Kochmodus (T-0004) nur die
      // neuen hervorheben soll. Der Block waechst kumulativ; ihn komplett
      // zu markieren waere beim letzten Schritt das ganze Rezept.
      var eigeneZeilen = [];

      (schritt.zutaten || []).forEach(function (zid) {
        var r = zeileVonZutat.get(zid);
        if (r !== undefined) {
          meine.add(r);
          eigeneZeilen.push(r);
        }
      });

      vorstufen.forEach(function (vid) {
        var vorher = zeilenVonSchritt.get(vid);
        if (!vorher) {
          probleme.push('Schritt "' + schritt.id + '": Vorstufe "' + vid + '" ist unbekannt oder steht nicht vor diesem Schritt.');
          return;
        }
        vorher.forEach(function (r) { meine.add(r); });
      });

      zeilenVonSchritt.set(schritt.id, meine);

      if (meine.size === 0) {
        // Zutatenlose Wurzelstufe ("Ofen vorheizen", T-0078): ohne Zutaten
        // und ohne Vorstufe hat sie keine eigenen Zeilen. Sie bekommt nach
        // dieser Schleife den Block der Stufe, die auf sie wartet — dort
        // gehoert sie hin, und so zaehlt sie in Plan, Achse, Kopf und
        // Kochmodus. Eine Stufe mit unbekannter Vorstufe ist dagegen ein
        // Fehler im Rezept und wird oben schon gemeldet.
        if (!vorstufen.length && !(schritt.zutaten || []).length) {
          wurzelOhneZeilen.push({ schritt: schritt, index: index });
          return;
        }
        probleme.push('Schritt "' + schritt.id + '" hat weder neue Zutaten noch eine gueltige Vorstufe und wird nicht dargestellt.');
        return;
      }

      var von = Infinity, bis = -Infinity;
      meine.forEach(function (r) {
        if (r < von) von = r;
        if (r > bis) bis = r;
      });

      // Zusammenhaengend? Wenn im Bereich [von,bis] Zeilen liegen, die
      // nicht zu diesem Strang gehoeren, ist das Rezept nicht linear.
      var luecken = (bis - von + 1) - meine.size;
      if (luecken > 0) {
        probleme.push('Schritt "' + schritt.id + '" umfasst keinen zusammenhaengenden Zeilenblock (' + luecken + ' fremde Zeile(n) dazwischen). Das passiert, wenn eine Stufe in zwei spaeteren Stufen weiterverwendet wird; jede Stufe darf nur in einer weiteren aufgehen (docs/schema.md).');
      }

      spalten.push({
        index: index,
        schritt: schritt,
        vorstufen: vorstufen,
        von: von,
        bis: bis,
        hoehe: bis - von + 1,
        eigeneZeilen: eigeneZeilen.sort(function (a, b) { return a - b; }),
        neueZutaten: (schritt.zutaten || []).length
      });
    });

    // --- 2b. Zutatenlose Wurzelstufen einhaengen (T-0078) ------------
    // Sie uebernehmen den Block der ersten spaeteren Stufe, die sie als
    // Vorstufe nennt. Wartet niemand auf sie, gibt es keinen Ort und
    // keinen Zeitpunkt, an dem sie zaehlt — dann die Meldung mit Ausweg.
    wurzelOhneZeilen.forEach(function (w) {
      var nachfolger = null;
      for (var j = w.index + 1; j < rezept.schritte.length && !nachfolger; j++) {
        if (vorstufenJeSchritt[j].indexOf(w.schritt.id) > -1 &&
            zeilenVonSchritt.get(rezept.schritte[j].id) &&
            zeilenVonSchritt.get(rezept.schritte[j].id).size) {
          nachfolger = rezept.schritte[j];
        }
      }
      if (!nachfolger) {
        probleme.push('Schritt "' + w.schritt.id + '" hat weder Zutaten noch eine Vorstufe, und keine spaetere Stufe wartet auf ihn — er wird nicht dargestellt. Ausweg: bei der Stufe, die ihn braucht, unter "vorstufen" eintragen (etwa "Ofen vorheizen" bei "backen").');
        return;
      }
      var block = zeilenVonSchritt.get(nachfolger.id);
      var von = Infinity, bis = -Infinity;
      block.forEach(function (r) { if (r < von) von = r; if (r > bis) bis = r; });
      spalten.push({
        index: w.index,
        schritt: w.schritt,
        vorstufen: [],
        von: von,
        bis: bis,
        hoehe: bis - von + 1,
        eigeneZeilen: [],
        neueZutaten: 0
      });
    });
    // Die Spalten stehen in Array-Reihenfolge; der Plan liest sie so.
    spalten.sort(function (a, b) { return a.index - b.index; });

    // --- 3. Zeitplan fuer eine Person ---------------------------------
    // Erst der Plan, dann die Spalten — nicht umgekehrt (T-0032). Vorher
    // ergab sich die Spalte aus der Abhaengigkeitstiefe: eine Stufe ohne
    // Vorstufen landete in Spalte 0, egal wann man sie realistisch macht.
    // Bei den Maultaschen stand "Fuellung mischen" dadurch neben dem
    // Kneten, obwohl beides die Haende braucht. Sie gehoert in die
    // Ruhezeit des Teigs, und genau das rechnet der Plan aus.
    var indexNachId = Object.create(null);
    spalten.forEach(function (s, i) { indexNachId[s.schritt.id] = i; });

    var plan = global.RezeptZeitmass.plan(
      spalten.map(function (s) { return s.schritt.dauer_s; }),
      spalten.map(function (s) {
        return s.vorstufen.map(function (vid) { return indexNachId[vid]; })
                          .filter(function (j) { return j !== undefined; });
      }),
      spalten.map(function (s) { return !!s.schritt.unbeaufsichtigt; })
    );
    spalten.forEach(function (s, i) {
      s.start = plan.starts[i];
      s.ende = plan.enden[i];
    });

    // --- 4. Spaltenzuordnung ------------------------------------------
    // Eine Spalte ist ein Zeitpunkt: Stufen, die zusammen beginnen,
    // teilen sie sich. Das geht nur, wenn ihre Zeilenbloecke sich nicht
    // ueberschneiden — sonst rueckt die spaetere nach rechts. Bei
    // linearen Rezepten faellt daraus wieder genau eine Spalte je Stufe.
    var belegung = [];
    var minSpalte = 0, letzterStart = null;

    spalten.map(function (s, i) { return i; })
      .sort(function (a, b) {
        return (spalten[a].start - spalten[b].start) || (a - b);
      })
      .forEach(function (i) {
        var s = spalten[i];
        // Neuer Zeitpunkt: alles bisher Platzierte liegt links davon.
        if (letzterStart !== null && s.start > letzterStart) minSpalte = belegung.length;
        letzterStart = s.start;

        // Redundant, solange jede Stufe positive Dauer hat — aber eine
        // Stufe ohne Dauer beginnt zeitgleich mit ihrer Vorstufe und
        // duerfte sonst links von ihr landen.
        var c = minSpalte;
        s.vorstufen.forEach(function (vid) {
          var vor = spalten[indexNachId[vid]];
          if (vor && vor.spalte !== undefined) c = Math.max(c, vor.spalte + 1);
        });

        while (belegung[c] && belegung[c].some(function (b) {
          return !(s.bis < b.von || s.von > b.bis);
        })) c++;

        s.spalte = c;
        belegung[c] = belegung[c] || [];
        belegung[c].push({ von: s.von, bis: s.bis });
      });

    return {
      rezept: rezept,
      zeilen: zeilen,
      spalten: spalten,
      spaltenAnzahl: belegung.length,
      probleme: probleme
    };
  }

  // Ordnet `zeilen` (Erstverwendung) in Nachordnung des Stufenbaums um
  // (T-0079). Vorstufen zaehlen nur, wenn sie bekannt sind und im Array
  // davor stehen — alles andere meldet Schritt 2.
  function zeilenNachStufenbaum(schritte, zeilen, zeileVonZutat, vorstufenJeSchritt) {
    var indexVonId = new Map();
    schritte.forEach(function (s, i) { if (!indexVonId.has(s.id)) indexVonId.set(s.id, i); });

    // Eigene Zeilen je Stufe, in Erstverwendungs-Reihenfolge.
    var eigene = schritte.map(function () { return []; });
    zeilen.forEach(function (zeile, r) {
      var i = indexVonId.get(zeile.schrittId);
      if (i !== undefined) eigene[i].push(r);
    });

    var kinder = vorstufenJeSchritt.map(function (ids, i) {
      return ids.map(function (vid) { return indexVonId.get(vid); })
        .filter(function (j) { return j !== undefined && j < i; });
    });

    // Rang = frueheste Erstverwendung im Teilbaum; ohne Zeilen ganz hinten.
    var rang = [];
    schritte.forEach(function (s, i) {
      var r = eigene[i].length ? eigene[i][0] : Infinity;
      kinder[i].forEach(function (j) { r = Math.min(r, rang[j]); });
      rang[i] = r;
    });
    function nachRang(a, b) { return (rang[a] - rang[b]) || (a - b); }

    var verwendet = new Set();
    schritte.forEach(function (s, i) { kinder[i].forEach(function (j) { verwendet.add(j); }); });

    var besucht = new Set(), reihe = [];
    function besuchen(i) {
      if (besucht.has(i)) return;
      besucht.add(i);
      kinder[i].slice().sort(nachRang).forEach(besuchen);
      eigene[i].forEach(function (r) { reihe.push(zeilen[r]); });
    }
    schritte.map(function (s, i) { return i; })
      .filter(function (i) { return !verwendet.has(i); })
      .sort(nachRang)
      .forEach(besuchen);
    // Jede Stufe ist Wurzel oder Vorstufe einer spaeteren (j < i, also
    // ohne Kreis) — von den Wurzeln aus wird damit jede erreicht.
    return reihe;
  }

  // --- Formatierung ---------------------------------------------------

  // Sekunden -> "45 Sek" / "6 Min" / "1 Std 15 Min".
  function dauerFormatieren(sekunden) {
    if (sekunden === null || sekunden === undefined) return "";
    if (sekunden < 60) return sekunden + " Sek";
    var minuten = Math.round(sekunden / 60);
    if (minuten < 60) return minuten + " Min";
    var stunden = Math.floor(minuten / 60);
    var rest = minuten % 60;
    return rest === 0 ? stunden + " Std" : stunden + " Std " + rest + " Min";
  }

  // Zahl mit deutschem Dezimalkomma, ohne unnoetige Nullen.
  function zahlFormatieren(wert) {
    if (Number.isInteger(wert)) return String(wert);
    return String(Math.round(wert * 100) / 100).replace(".", ",");
  }

  // Mengen-Formatierung liegt in portionen.js, weil sie vom
  // Portionsfaktor und von der Einheit abhaengt (T-0003).

  global.RezeptGrid = {
    gridModellBauen: gridModellBauen,
    dauerFormatieren: dauerFormatieren,
    zahlFormatieren: zahlFormatieren
  };
})(typeof window !== "undefined" ? window : globalThis);
