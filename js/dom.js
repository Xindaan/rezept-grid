// dom.js — Bausteine, die mehrere Ansichten brauchen (T-0081, T-0085).
//
// Tabelle, Stufenliste und Kochleiste zeigen dieselben Zutaten und Stufen.
// Was sie gemeinsam haben, steht hier einmal: vorher baute jede Ansicht
// ihre eigene Fassung, und ein geaenderter Text galt nur in einer.

(function (global) {
  "use strict";

  function el(tag, klasse, text) {
    var n = document.createElement(tag);
    if (klasse) n.className = klasse;
    if (text !== undefined && text !== null && text !== "") n.textContent = text;
    return n;
  }

  // Menge und Name einer Zutat, als Zellen (`td`) oder Spannen (`span`).
  // Beide tragen die Marker, ueber die Portionswechsel, Abhaken und
  // Kochmodus sie in jeder Ansicht finden.
  function zutatPaarBauen(tag, zutat, zeile, mengeText) {
    var menge = el(tag, "menge" + (mengeText ? "" : " menge-leer"), mengeText);
    menge.dataset.zutat = zutat.id;
    menge.dataset.zeile = zeile;

    var name = el(tag, "zutat");
    name.dataset.zeile = zeile;
    name.appendChild(el("span", "zutat-name", zutat.name));

    // Die Leerzeichen stehen als Text da, nicht als CSS-Marge (T-0042):
    // sonst kopiert man "WasserFIXzum Kochen".
    // Die Marke "fix" ist der zweite Traeger neben der gedaempften Schrift.
    if (zutat.skalieren === false && zutat.menge !== null) {
      menge.classList.add("menge-fix");
      menge.title = "wird nicht mit den Portionen skaliert";
      name.appendChild(document.createTextNode(" "));
      name.appendChild(el("span", "marke-fix", "fix"));
    }
    if (zutat.notiz) {
      name.appendChild(document.createTextNode(" "));
      name.appendChild(el("span", "zutat-notiz", zutat.notiz));
    }
    return { menge: menge, name: name };
  }

  // Was ueber eine Stufe neben ihrem Titel zu sagen ist, als Text. Leer
  // heisst: nichts zu sagen.
  function stufenAngaben(schritt) {
    return {
      dauer: global.RezeptGrid.dauerFormatieren(schritt.dauer_s) || "",
      temperatur: schritt.temperatur_c ? schritt.temperatur_c + " °C" : "",
      allein: schritt.unbeaufsichtigt ? "läuft von allein" : ""
    };
  }

  // Art des Bildlaufs: wer am Geraet weniger Bewegung eingestellt hat,
  // bekommt den Sprung ohne Fahrt (T-0071, T-0081). Die CSS-Medienabfrage
  // allein deckt das nicht ab — sie weiss nichts von scrollIntoView.
  function bildlauf() {
    var ruhig = global.matchMedia &&
      global.matchMedia("(prefers-reduced-motion: reduce)").matches;
    return ruhig ? "auto" : "smooth";
  }

  global.RezeptDom = {
    el: el,
    zutatPaarBauen: zutatPaarBauen,
    stufenAngaben: stufenAngaben,
    bildlauf: bildlauf
  };
})(typeof window !== "undefined" ? window : globalThis);
