// dom.js — kleine DOM-Helfer, die mehrere Module brauchen.

(function (global) {
  "use strict";

  // Art des Bildlaufs: wer am Geraet weniger Bewegung eingestellt hat,
  // bekommt den Sprung ohne Fahrt (T-0071, T-0081). Die CSS-Medienabfrage
  // allein deckt das nicht ab — sie weiss nichts von scrollIntoView.
  function bildlauf() {
    var ruhig = global.matchMedia &&
      global.matchMedia("(prefers-reduced-motion: reduce)").matches;
    return ruhig ? "auto" : "smooth";
  }

  global.RezeptDom = { bildlauf: bildlauf };
})(typeof window !== "undefined" ? window : globalThis);
