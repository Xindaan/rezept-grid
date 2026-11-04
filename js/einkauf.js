// einkauf.js — Zutaten mehrerer Rezepte zu einer Einkaufsliste (T-0026).
//
// Reine Rechnung, kein DOM. Vier Regeln, alle aus dem Umstand, dass
// Mengen sich nicht beliebig addieren lassen:
//
//   1. Gleicher Name UND gleiche Einheit -> summiert.
//   2. Gleicher Name, VERSCHIEDENE Einheit -> zwei Posten. "200 g
//      Zwiebeln" und "1 Zwiebel" ist keine Rechnung, die ich raten
//      sollte; im Laden sieht man beides und weiss selbst Bescheid.
//   3. `skalieren: false` wird ueber Rezepte nicht summiert, sondern das
//      Maximum genommen. Zwei Rezepte mit je "1 Prise Salz" brauchen keine
//      zwei Prisen, und "4 l Kochwasser" zweimal ist Unsinn. Innerhalb
//      EINES Rezepts summieren feste Zeilen desselben Postens (T-0075).
//   4. Mengenlose Zutaten ("nach Geschmack") stehen einmal ohne Menge da.
//   5. Spannen ("1-2 EL") addieren sich als Spanne: die Untergrenzen zur
//      Untergrenze, die Obergrenzen zur Obergrenze. Eine Zutat OHNE
//      Spanne zaehlt dabei mit ihrer Menge auf beiden Seiten (T-0057) —
//      sie ist die Spanne [menge, menge]. Vorher trug sie zur Obergrenze
//      gar nichts bei: aus "1 EL" plus "1-2 EL" wurde "2-2 EL" statt
//      "2-3 EL", und der Fehler wuchs mit jedem mengenlos addierten
//      Rezept.
//
// Jeder Posten merkt sich, aus welchen Rezepten er kommt — sonst steht
// man im Laden vor "600 g Mehl" und weiss nicht mehr, wofuer.

(function (global) {
  "use strict";

  function schluessel(zutat) {
    if (zutat.menge === null || zutat.menge === undefined) return zutat.name + "|ohne";
    var art = zutat.skalieren === false ? "fix" : "skaliert";
    return zutat.name + "|" + (zutat.einheit || "") + "|" + art;
  }

  // auswahl: [{ rezept, portionen }]
  function listeBauen(auswahl) {
    var posten = new Map();

    auswahl.forEach(function (eintrag) {
      var r = eintrag.rezept;
      if (!r || !r.zutaten) return;
      var faktor = (eintrag.portionen || r.portionen) / r.portionen;
      // Feste Mengen INNERHALB eines Rezepts summieren sich (T-0075,
      // mengen-1): zwei Zeilen "1 Prise Salz" im Omelett verbrauchen zwei
      // Prisen. Erst diese Rezeptsumme geht ins Maximum ueber die Rezepte.
      var fixImRezept = Object.create(null);

      r.zutaten.forEach(function (z) {
        var k = schluessel(z);
        var vorhanden = posten.get(k);
        var mengenlos = z.menge === null || z.menge === undefined;
        var fix = z.skalieren === false;

        if (!vorhanden) {
          vorhanden = {
            // Identitaet des Postens, auch fuer die Anzeige (T-0044):
            // was denselben Schluessel behaelt, behaelt seinen Haken.
            schluessel: k,
            name: z.name,
            einheit: mengenlos ? null : z.einheit,
            menge: mengenlos ? null : 0,
            menge_bis: null,
            mengenlos: mengenlos,
            fix: fix,
            quellen: [],
            // Obergrenze wird IMMER mitgefuehrt, auch ohne Spanne — sonst
            // haengt sie davon ab, welches Rezept zuerst kam (T-0057).
            // Sichtbar wird sie nur, wenn wenigstens eine Zutat wirklich
            // eine Spanne hatte; sonst waere jeder Posten "2-2 EL".
            obergrenze: mengenlos ? null : 0,
            hatSpanne: false
          };
          posten.set(k, vorhanden);
        }

        if (!mengenlos) {
          var hatBis = z.menge_bis !== null && z.menge_bis !== undefined;
          var wert = fix ? z.menge : z.menge * faktor;
          var bis = hatBis ? (fix ? z.menge_bis : z.menge_bis * faktor) : wert;
          if (fix) {
            // Ueber Rezepte summieren feste Mengen nicht — dort zaehlt der
            // groesste Bedarf; innerhalb des Rezepts schon (siehe oben).
            var summe = fixImRezept[k] || (fixImRezept[k] = { menge: 0, bis: 0 });
            summe.menge += wert;
            summe.bis += bis;
            vorhanden.menge = Math.max(vorhanden.menge, summe.menge);
            vorhanden.obergrenze = Math.max(vorhanden.obergrenze, summe.bis);
          } else {
            vorhanden.menge += wert;
            vorhanden.obergrenze += bis;
          }
          if (hatBis) vorhanden.hatSpanne = true;
        }

        if (vorhanden.quellen.indexOf(r.titel) === -1) vorhanden.quellen.push(r.titel);
      });
    });

    return Array.from(posten.values()).map(function (p) {
      p.menge_bis = p.hatSpanne ? p.obergrenze : null;
      delete p.obergrenze;
      delete p.hatSpanne;
      return p;
    }).sort(function (a, b) {
      return a.name.localeCompare(b.name, "de");
    });
  }

  // Auswahl aus der URL: "spaetzle:8,maultaschen" -> [{id, portionen}].
  // Fehlt die Portionszahl oder ist sie unbrauchbar, gilt null (die
  // Entscheidung trifft auswahlAufloesen).
  //
  // Die URL ist Eingabe von aussen — sie ist teilbar, also kommt sie auch
  // aus fremder Hand oder aus einem Tippfehler. Brauchbar ist genau eine
  // ganze Zahl von 1 bis 999 aus Ziffern (T-0057, T-0075): `parseInt`
  // nahm "4.5" als 4 und "1e3" als 1 und kannte keine Obergrenze.
  // Doppelte ids zaehlen einmal, die erste gewinnt.
  function auswahlLesen(text) {
    if (!text) return [];
    var gesehen = Object.create(null);
    return text.split(",").map(function (teil) {
      var stueck = teil.split(":");
      var id = (stueck[0] || "").trim();
      if (!id || gesehen[id]) return null;
      gesehen[id] = true;
      var roh = (stueck[1] || "").trim();
      var brauchbar = stueck.length === 2 && /^[1-9][0-9]{0,2}$/.test(roh);
      return { id: id, portionen: brauchbar ? Number(roh) : null };
    }).filter(Boolean);
  }

  // Von der URL zur Liste (T-0075). Reine Rechnung, damit app.js nur
  // noch verdrahtet und die Regeln pruefbar sind.
  //
  //   rezepte   alle geladenen Rezepte
  //   optionen  function (basis) -> waehlbare Portionszahlen
  //   gemerkt   function (id) -> gemerkte Portionszahl der Rezeptseite
  //             oder null
  //
  // Portionszahl: die aus der URL, wenn ein Knopf sie traegt; sonst die
  // gemerkte der Rezeptseite, wenn ein Knopf sie traegt; sonst die Basis.
  // Wer Spaetzle fuer 8 eingestellt hat, kauft fuer 8 ein.
  //
  // Unbekannte ids fallen nicht still weg, sondern kommen als `unbekannt`
  // zurueck — ein Tippfehler im geteilten Link liesse sonst den Einkauf
  // unbemerkt kleiner ausfallen. Das Nachschlagen laeuft ohne Prototyp:
  // `?einkauf=constructor` fand vorher eine Funktion und zeigte ein
  // Phantomrezept "undefined".
  function auswahlAufloesen(text, rezepte, optionen, gemerkt) {
    var nachId = Object.create(null);
    (rezepte || []).forEach(function (r) { nachId[r.id] = r; });
    var auswahl = [], unbekannt = [];
    auswahlLesen(text).forEach(function (a) {
      var r = nachId[a.id];
      if (!r) { unbekannt.push(a.id); return; }
      var erlaubt = optionen(r.portionen);
      var kandidaten = [a.portionen, gemerkt ? gemerkt(a.id) : null];
      var portionen = r.portionen;
      for (var i = 0; i < kandidaten.length; i++) {
        if (erlaubt.indexOf(kandidaten[i]) > -1) { portionen = kandidaten[i]; break; }
      }
      auswahl.push({ rezept: r, portionen: portionen });
    });
    return { auswahl: auswahl, unbekannt: unbekannt };
  }

  // Unter welchem Merker-Schluessel die Haken einer Liste liegen
  // (T-0075). Er haengt an der MENGE der Rezepte, nicht an den
  // Portionen: der Portionswechsel behaelt die Haken (T-0044), eine
  // andere Auswahl beginnt ohne. Vorher lag alles unter "einkauf", und
  // "Eier" stand in der naechsten Liste schon abgehakt.
  function hakenSchluessel(ids) {
    var sortiert = ids.slice().sort();
    return "einkauf:" + sortiert.filter(function (id, i) {
      return sortiert.indexOf(id) === i;
    }).join(",");
  }

  function auswahlSchreiben(auswahl) {
    return auswahl.map(function (a) {
      return a.portionen ? a.id + ":" + a.portionen : a.id;
    }).join(",");
  }

  global.RezeptEinkauf = {
    listeBauen: listeBauen,
    auswahlLesen: auswahlLesen,
    auswahlAufloesen: auswahlAufloesen,
    hakenSchluessel: hakenSchluessel,
    auswahlSchreiben: auswahlSchreiben
  };
})(typeof window !== "undefined" ? window : globalThis);
