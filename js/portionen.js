// portionen.js — Mengen skalieren und metrisch sinnvoll runden.
//
// Reine Rechnung, kein DOM. Regeln aus TASK.md T-0003:
//   Gewicht/Volumen (g, ml, ...) -> ab 10 ganzzahlig, darunter eine
//   Nachkommastelle. Stueck-artige Einheiten (EL, TL, Zehe, Blatt, ...)
//   -> auf gaengige Kuechenbrueche runden (1/4, 1/3, 1/2, 2/3, 3/4).
//
// Warum zwei Regeln: 133,333 ml sind eine Scheingenauigkeit, 130 ml sind
// abmessbar. Umgekehrt ist "1,3 Zehen Knoblauch" keine Anweisung, die
// jemand ausfuehren kann — "1 1/3" schon.
//
// Dazu eine dritte fuer kg und l (T-0058). Die Nachkommastelle ist eine
// Aussage ueber die FEINHEIT, nicht ueber die Ziffer: bei ml ist ein
// Zehntel 0,1 ml und damit feiner als jedes Messgeraet, bei l sind es
// 100 ml. Aus 0,75 l wurde deshalb "0,8 l" — fuenfzig Milliliter daneben,
// und bei 1,25 kg Mehl entsprechend. Grosse Einheiten bekommen darum zwei
// Nachkommastellen; das sind wieder 10 ml bzw. 10 g, dieselbe
// Groessenordnung wie die eine Stelle bei ml und g. Ab 10 reicht eine
// Stelle, ab 100 keine (T-0083): aus 12,5 l wurden vorher "13 l".

(function (global) {
  "use strict";

  // Einheiten, die man zaehlt oder loeffelt statt wiegt.
  var BRUCH_EINHEITEN = [
    "EL", "TL", "Msp", "Prise",
    "Stueck", "Zehe", "Blatt", "Stiel", "Zweig",
    "Bund", "Dose", "Packung", "Scheibe", "Handvoll"
  ];

  var BRUECHE = [
    { wert: 0, zeichen: "" },
    { wert: 1 / 4, zeichen: "¼" },
    { wert: 1 / 3, zeichen: "⅓" },
    { wert: 1 / 2, zeichen: "½" },
    { wert: 2 / 3, zeichen: "⅔" },
    { wert: 3 / 4, zeichen: "¾" },
    { wert: 1, zeichen: null } // null = auf die naechste ganze Zahl aufrunden
  ];

  // Davon die, die auch im Laden halb sein duerfen. Alles andere — ohne
  // Einheit, Dose, Bund, Zehe — kauft man nur ganz (T-0083).
  var LOEFFEL_EINHEITEN = ["EL", "TL", "Msp", "Prise", "Handvoll"];

  // Mehrzahl, wo sie anders lautet. EL, TL, Msp, Bund, Handvoll und die
  // Masse bleiben, wie sie sind.
  var MEHRZAHL = {
    Prise: "Prisen", Zehe: "Zehen", Blatt: "Blätter", Stiel: "Stiele",
    Zweig: "Zweige", Dose: "Dosen", Packung: "Packungen", Scheibe: "Scheiben"
  };

  // Einheiten, in denen eine Nachkommastelle grob statt fein ist.
  var GROSSE_EINHEITEN = ["kg", "l"];

  // Gewogen oder gemessen statt gezaehlt. Zusammen mit BRUCH_EINHEITEN
  // ist das das vollstaendige Vokabular — und zwar an genau dieser Stelle
  // (T-0062). Vorher stand die Liste ein zweites Mal in
  // tools/pruefe-grid.js: wer hier eine Einheit ergaenzt haette, waere
  // dort auf ein FAIL gelaufen, ohne dass etwas falsch gewesen waere.
  var MASS_EINHEITEN = ["g", "kg", "ml", "l"];
  var ALLE_EINHEITEN = MASS_EINHEITEN.concat(BRUCH_EINHEITEN);

  function istGrosseEinheit(einheit) {
    return GROSSE_EINHEITEN.indexOf(einheit) > -1;
  }

  // Ohne Einheit ist die Menge eine reine Stueckzahl ("4 Eier") — die
  // gehoert zu den gezaehlten, nicht zu den gewogenen Groessen.
  // Sonst kaeme bei 3 Eiern und anderthalbfacher Menge "4,5 Eier" heraus.
  function istBruchEinheit(einheit) {
    if (einheit === null || einheit === undefined || einheit === "") return true;
    return BRUCH_EINHEITEN.indexOf(einheit) > -1;
  }

  // Gewicht/Volumen: ab 10 ganzzahlig, darunter eine Nachkommastelle —
  // bei kg und l zwei, siehe Kopf der Datei. Ohne Einheit gilt die
  // g/ml-Regel; so bleibt der alte Einzelaufruf gueltig.
  // Kleinstmengen fallen nicht auf 0, sondern auf die kleinste Stufe —
  // wie beim Bruch: "0 g Safran" hiesse, keinen zu nehmen (T-0083).
  function dezimalRunden(wert, einheit) {
    var gross = istGrosseEinheit(einheit);
    var stufe = gross ? (wert >= 100 ? 1 : wert >= 10 ? 10 : 100)
                      : (wert >= 10 ? 1 : 10);
    var gerundet = Math.round(wert * stufe) / stufe;
    return gerundet === 0 && wert > 0 ? 1 / stufe : gerundet;
  }

  // Stueck-artig: ganzer Anteil + naechstgelegener Kuechenbruch.
  function bruchFormatieren(wert) {
    if (wert <= 0) return "0";

    var ganz = Math.floor(wert);
    var rest = wert - ganz;

    var beste = BRUECHE[0];
    var kleinsterAbstand = Infinity;
    BRUECHE.forEach(function (kandidat) {
      var abstand = Math.abs(rest - kandidat.wert);
      if (abstand < kleinsterAbstand) {
        kleinsterAbstand = abstand;
        beste = kandidat;
      }
    });

    if (beste.zeichen === null) { // auf die naechste ganze Zahl gerundet
      ganz += 1;
      beste = BRUECHE[0];
    }

    // Sehr kleine Restmengen nicht auf 0 runden — lieber die kleinste
    // noch abmessbare Angabe zeigen.
    if (ganz === 0 && beste.zeichen === "") return "¼";
    if (ganz === 0) return beste.zeichen;
    return String(ganz) + beste.zeichen;
  }

  // Einzelwert -> Anzeigetext, je nach Einheit.
  function wertFormatieren(wert, einheit) {
    if (istBruchEinheit(einheit)) return bruchFormatieren(wert);
    return global.RezeptGrid.zahlFormatieren(dezimalRunden(wert, einheit));
  }

  // In den Daten steht die ASCII-Form, auf dem Bildschirm der Umlaut
  // (T-0077). Bis dahin waren "Stueck" und "Stück" beide erlaubt: die eine
  // Form stand ohne Umlaut in der Tabelle, und auf der Einkaufsliste
  // waren es zwei Posten.
  // `anzahl` ist die angezeigte Zahl als Text: massgeblich ist, was
  // dasteht, nicht der ungerundete Wert. Bis eins steht die Einzahl
  // ("½ Stiel", "1 Prise"), darueber die Mehrzahl (T-0083).
  function einheitAnzeigen(einheit, anzahl) {
    if (einheit === "Stueck") return "Stück";
    var einzahl = anzahl === undefined || /^[1¼⅓½⅔¾]$/.test(anzahl);
    return einzahl ? einheit : (MEHRZAHL[einheit] || einheit);
  }

  // Im Laden gibt es keine halbe Zwiebel.
  function nurGanzKaeuflich(einheit) {
    return istBruchEinheit(einheit) && LOEFFEL_EINHEITEN.indexOf(einheit) === -1;
  }

  // Menge + Einheit einer Zutat fuer den gewuenschten Faktor.
  // Mengenlose Zutaten ("nach Geschmack") liefern "".
  function mengeFormatieren(zutat, faktor) {
    if (zutat.menge === null || zutat.menge === undefined) return "";
    var f = (zutat.skalieren === false) ? 1 : (faktor === undefined ? 1 : faktor);

    var text = wertFormatieren(zutat.menge * f, zutat.einheit);
    if (zutat.menge_bis !== null && zutat.menge_bis !== undefined) {
      // Fallen beide Grenzen beim Runden zusammen, ist es keine Spanne
      // mehr: "11–11 g" (T-0083).
      var bis = wertFormatieren(zutat.menge_bis * f, zutat.einheit);
      if (bis !== text) {
        return text + "–" + bis + (zutat.einheit ? " " + einheitAnzeigen(zutat.einheit, bis) : "");
      }
    }
    return zutat.einheit ? text + " " + einheitAnzeigen(zutat.einheit, text) : text;
  }

  // Auswahlwerte fuer die Portions-Umschaltung: halbe, einfache,
  // anderthalbfache und doppelte Basis, sofern ganzzahlig.
  function portionsOptionen(basis) {
    var werte = [basis / 2, basis, basis * 1.5, basis * 2];
    var ergebnis = [];
    werte.forEach(function (w) {
      if (w >= 1 && Number.isInteger(w) && ergebnis.indexOf(w) === -1) ergebnis.push(w);
    });
    if (ergebnis.indexOf(basis) === -1) ergebnis.push(basis);
    return ergebnis.sort(function (a, b) { return a - b; });
  }

  global.RezeptPortionen = {
    mengeFormatieren: mengeFormatieren,
    wertFormatieren: wertFormatieren,
    einheitAnzeigen: einheitAnzeigen,
    bruchFormatieren: bruchFormatieren,
    dezimalRunden: dezimalRunden,
    istBruchEinheit: istBruchEinheit,
    istGrosseEinheit: istGrosseEinheit,
    nurGanzKaeuflich: nurGanzKaeuflich,
    BRUCH_EINHEITEN: BRUCH_EINHEITEN,
    MASS_EINHEITEN: MASS_EINHEITEN,
    ALLE_EINHEITEN: ALLE_EINHEITEN,
    portionsOptionen: portionsOptionen
  };
})(typeof window !== "undefined" ? window : globalThis);
