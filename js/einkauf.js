// einkauf.js — Zutaten mehrerer Rezepte zu einer Einkaufsliste (T-0026).
//
// Reine Rechnung, kein DOM. Sechs Regeln, alle aus dem Umstand, dass
// Mengen sich nicht beliebig addieren lassen:
//
//   1. Gleicher Name UND gleiche Einheit -> summiert. Dieselbe Einheit
//      sind auch g und kg, ml und l, "Stueck" und keine Einheit: die
//      Umrechnung ist exakt (T-0083). Ab 1000 steht kg bzw. l da.
//   2. Gleicher Name, VERSCHIEDENE Einheit -> zwei Posten. "200 g
//      Zwiebeln" und "1 Zwiebel" ist keine Rechnung, die ich raten
//      sollte; im Laden sieht man beides und weiss selbst Bescheid.
//   3. `skalieren: false` wird ueber Rezepte nicht summiert, sondern das
//      Maximum genommen. Zwei Rezepte mit je "1 Prise Salz" brauchen keine
//      zwei Prisen, und "4 l Kochwasser" zweimal ist Unsinn. Innerhalb
//      EINES Rezepts summieren feste Zeilen desselben Postens (T-0075).
//   4. Mengenlose Zutaten ("nach Geschmack") stehen einmal ohne Menge da
//      — und gar nicht als eigene Zeile, wenn derselbe Name schon mit
//      Menge auf der Liste steht (T-0083). Dessen Posten nennt dann auch
//      ihr Rezept.
//   5. Spannen ("1-2 EL") addieren sich als Spanne: die Untergrenzen zur
//      Untergrenze, die Obergrenzen zur Obergrenze. Eine Zutat OHNE
//      Spanne zaehlt dabei mit ihrer Menge auf beiden Seiten (T-0057) —
//      sie ist die Spanne [menge, menge]. Vorher trug sie zur Obergrenze
//      gar nichts bei: aus "1 EL" plus "1-2 EL" wurde "2-2 EL" statt
//      "2-3 EL", und der Fehler wuchs mit jedem mengenlos addierten
//      Rezept.
//   6. Was man nur ganz kaufen kann, wird NACH der Summe aufgerundet
//      (T-0083): "7½ Eier" gibt es im Laden nicht.
//   7. Vorrat (T-0091): Zutaten mit `vorrat: true` (Salz, Pfeffer, Zucker
//      in Loeffeln, Kochfett) sind keine Einkaufsrechnung, sondern ein
//      Blick in den Schrank. Sie stehen je Name einmal, ohne Menge, mit
//      `vorrat: true` am Posten und hinter allen anderen. Mit einem
//      gleichnamigen Posten MIT Menge ("60 g Zucker") verschmelzen sie
//      nicht: der eine wird gekauft, der andere geprueft. Zutaten mit
//      `einkaufen: false` (Leitungswasser) fehlen ganz.
//
// Jeder Posten merkt sich, aus welchen Rezepten er kommt — sonst steht
// man im Laden vor "600 g Mehl" und weiss nicht mehr, wofuer.

(function (global) {
  "use strict";

  // Einheit -> [Einheit, in der gerechnet wird, Faktor dorthin].
  var GRUNDEINHEIT = { kg: ["g", 1000], l: ["ml", 1000], Stueck: [null, 1] };
  var GROSSE_EINHEIT = { g: "kg", ml: "l" };

  function grundeinheit(einheit) {
    return GRUNDEINHEIT[einheit] || [einheit || null, 1];
  }

  function schluessel(zutat) {
    if (zutat.vorrat === true) return zutat.name + "|vorrat";
    if (zutat.menge === null || zutat.menge === undefined) return zutat.name + "|ohne";
    var art = zutat.skalieren === false ? "fix" : "skaliert";
    return zutat.name + "|" + (grundeinheit(zutat.einheit)[0] || "") + "|" + art;
  }

  // Regel 4: das Rezept der mengenlosen Zeile geht an den Posten mit
  // Menge. Gibt es davon mehrere ("1 EL" fest und "2 TL"), an den ersten;
  // die Rezepte stehen danach in der Reihenfolge der Auswahl, egal in
  // welcher Folge die Zeilen kamen.
  function mengenloseEinordnen(posten, auswahl) {
    var folge = auswahl.map(function (a) { return a.rezept && a.rezept.titel; });
    return posten.filter(function (p) {
      if (!p.mengenlos || p.vorrat) return true;
      var mitMenge = posten.filter(function (q) { return !q.mengenlos && q.name === p.name; })[0];
      if (!mitMenge) return true;
      p.quellen.forEach(function (q) {
        if (mitMenge.quellen.indexOf(q) === -1) mitMenge.quellen.push(q);
      });
      mitMenge.quellen.sort(function (a, b) { return folge.indexOf(a) - folge.indexOf(b); });
      return false;
    });
  }

  // Regeln 1 und 6: die Menge so, wie man sie im Laden verlangt. Der
  // Schluessel bleibt bei der Grundeinheit — sonst verloere der Posten
  // beim Portionswechsel an der 1000er-Grenze seinen Haken.
  function kaufbar(p) {
    if (p.mengenlos) return p;
    var gross = GROSSE_EINHEIT[p.einheit];
    function je(f) {
      p.menge = f(p.menge);
      if (p.menge_bis !== null) p.menge_bis = f(p.menge_bis);
    }
    if (gross && p.menge >= 1000) {
      p.einheit = gross;
      je(function (w) { return w / 1000; });
    } else if (global.RezeptPortionen.nurGanzKaeuflich(p.einheit)) {
      // Der Abzug faengt Rechenreste: 3 * (4/3) darf nicht 5 werden.
      je(function (w) { return Math.ceil(w - 1e-9); });
    }
    return p;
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
        if (z.einkaufen === false) return;  // Regel 7: Leitungswasser
        var k = schluessel(z);
        var vorhanden = posten.get(k);
        var vorrat = z.vorrat === true;
        var mengenlos = vorrat || z.menge === null || z.menge === undefined;
        var fix = !vorrat && z.skalieren === false;

        if (!vorhanden) {
          vorhanden = {
            // Identitaet des Postens, auch fuer die Anzeige (T-0044):
            // was denselben Schluessel behaelt, behaelt seinen Haken.
            schluessel: k,
            name: z.name,
            einheit: mengenlos ? null : grundeinheit(z.einheit)[0],
            menge: mengenlos ? null : 0,
            menge_bis: null,
            mengenlos: mengenlos,
            vorrat: vorrat,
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
          var mal = grundeinheit(z.einheit)[1] * (fix ? 1 : faktor);
          var wert = z.menge * mal;
          var bis = hatBis ? z.menge_bis * mal : wert;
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

    return mengenloseEinordnen(Array.from(posten.values()), auswahl).map(function (p) {
      p.menge_bis = p.hatSpanne ? p.obergrenze : null;
      delete p.obergrenze;
      delete p.hatSpanne;
      return kaufbar(p);
    }).sort(function (a, b) {
      // Regel 7: der Vorrat hinter den Einkauf, sonst alphabetisch.
      if (a.vorrat !== b.vorrat) return a.vorrat ? 1 : -1;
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
