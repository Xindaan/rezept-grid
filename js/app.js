// app.js — Laden des Rezepts und Seiten-Verdrahtung.
//
// Ladeweg: ueber http(s) wird die JSON-Datei direkt geholt (immer aktuell).
// Beim Oeffnen per file:// blockieren alle Browser fetch auf lokale
// Dateien; dann greift das vorgenerierte rezepte/manifest.js
// (siehe tools/build-manifest.js).

(function (global) {
  "use strict";

  function rezeptIdErmitteln() {
    var params = new URLSearchParams(global.location.search);
    return params.get("rezept");
  }

  // Welche Rezepte es gibt, weiss nur das Manifest: ohne Server gibt es
  // kein Verzeichnis-Listing. WAS in ihnen steht, ist ueber http dagegen
  // eine andere Frage (T-0061).
  //
  // Bis dahin nahm die Uebersicht — und mit ihr die Einkaufsliste — den
  // Inhalt ebenfalls aus dem Manifest. Das ist derselbe Fehler, den
  // T-0047 fuer das Einzelrezept behoben hat, nur eine Seite weiter: das
  // Manifest wird von Hand erzeugt, und wer eine JSON aendert und
  // `build-manifest` vergisst, sah das Rezept mit neuen Mengen, die
  // Einkaufsliste dazu aber mit alten. Zwei Zahlen fuer dieselbe Zutat,
  // kein Hinweis.
  //
  // Jetzt gilt auch hier: ueber http kommen die Dateien frisch, das
  // Manifest liefert nur noch die Liste der Namen. Was sich nicht laden
  // laesst, faellt auf die Manifest-Fassung zurueck — und wird gemeldet,
  // statt still einzuspringen.
  function rezeptNamen() {
    return Object.keys(global.REZEPTE || {});
  }

  function alleRezepteLaden(protokoll) {
    var prot = protokoll || global.location.protocol;
    var namen = rezeptNamen();

    if (fallbackErlaubt(prot)) {
      return Promise.resolve(aussortieren(namen.map(function (id) {
        return { id: id, rezept: imManifest(id), alt: false };
      })));
    }

    return Promise.all(namen.map(function (id) {
      return rezeptLaden(id, prot).then(
        function (t) { return { id: id, rezept: t.rezept, offline: t.offline, alt: false }; },
        function () { return { id: id, rezept: imManifest(id), alt: true }; }
      );
    })).then(aussortieren);
  }

  // Ein Rezept, mit dem sich nicht rechnen laesst, darf die anderen nicht
  // mitreissen (T-0077): bis dahin genuegte ein `tags` als Text, und statt
  // der Uebersicht stand eine rote Box. Hier ist die eine Stelle, durch
  // die alle Rezepte von Uebersicht und Einkaufsliste kommen.
  function aussortieren(teile) {
    var stand = { rezepte: [], ausManifest: [], kaputt: [], offline: false };
    teile.forEach(function (t) {
      if (t.offline) stand.offline = true;
      var gruende = formFehler(t.id, t.rezept);
      if (gruende.length) { stand.kaputt.push({ id: t.id, gruende: gruende }); return; }
      stand.rezepte.push(t.rezept);
      if (t.alt) stand.ausManifest.push(t.id);
    });
    return stand;
  }

  // Unter der eigenen id muss auch das eigene Rezept stehen: Karte, Merker
  // und Einkaufsliste haengen an `rezept.id`, geladen wird ueber den
  // Dateinamen.
  function formFehler(id, rezept) {
    var gruende = global.RezeptSchema.schwereFehler(rezept);
    if (!gruende.length && rezept.id !== id) {
      gruende.push('id "' + rezept.id + '" passt nicht zum Dateinamen');
    }
    return gruende;
  }

  // Ohne hasOwnProperty faende `?rezept=constructor` eine Funktion.
  function imManifest(id) {
    var alle = global.REZEPTE || {};
    return Object.prototype.hasOwnProperty.call(alle, id) ? alle[id] : null;
  }

  // Der Fallback aufs Manifest ist der file://-Weg, kein Allzweck-Netz
  // (T-0047).
  //
  // Ueber file:// blockiert jeder Browser fetch auf lokale Dateien —
  // dort IST das Manifest der Ladeweg, und der Fallback ist richtig.
  // Ueber http(s) ist er falsch: bis T-0047 fing der Catch alles ab, was
  // schiefgehen kann — HTTP 500, Netzwerkabbruch, Syntaxfehler in der
  // JSON. Alle drei zeigten kommentarlos die Manifest-Kopie, und die
  // wird von Hand erzeugt (tools/build-manifest.js). Der Nutzer sah dann
  // alte Mengen ohne jeden Hinweis. Das ist die schlechteste Sorte
  // Fehler: er sieht aus wie ein Erfolg.
  //
  // Eine Ausnahme, seit T-0086: ist nur das NETZ weg (Telefon in der
  // Kueche, der Tab wird beim Entsperren neu geladen), hilft eine rote Box
  // niemandem. Dann kommt die Manifest-Fassung MIT sichtbarem Hinweis und
  // ihrem Datum. Antwortet der Server — mit einem Fehler oder mit kaputter
  // JSON — bleibt es beim Fehler.
  function fallbackErlaubt(protokoll) {
    return protokoll === "file:";
  }

  // Zwei Leser:innen, zwei Saetze (T-0082): `message` sagt, was kaputt
  // ist und wie man es behebt, und geht in die Konsole; `nutzertext` steht
  // auf der Seite.
  var NICHT_ERREICHBAR = "Das Rezept lässt sich gerade nicht laden. Bitte später noch einmal versuchen.";

  function meldung(technisch, nutzertext) {
    var f = new Error(technisch);
    f.nutzertext = nutzertext;
    return f;
  }

  // Liefert { rezept, offline }.
  function rezeptLaden(id, protokoll) {
    var prot = protokoll || global.location.protocol;
    return fetch("rezepte/" + encodeURIComponent(id) + ".json", { cache: "no-store" })
      .then(function (antwort) {
        if (!antwort.ok) {
          var f = new Error("HTTP " + antwort.status);
          f.vomServer = true;
          throw f;
        }
        return antwort.json();
      })
      .then(function (rezept) { return { rezept: rezept, offline: false }; })
      .catch(function (fehler) {
        var eingebettet = imManifest(id);
        if (eingebettet && fallbackErlaubt(prot)) {
          return { rezept: eingebettet, offline: false };
        }
        // Reisst die Verbindung mitten in der Antwort ab, wirft json()
        // keinen SyntaxError — auch das ist das Netz, nicht die Datei.
        var netzWeg = !fehler.vomServer && !(fehler instanceof SyntaxError);
        if (eingebettet && netzWeg) return { rezept: eingebettet, offline: true };
        if (eingebettet) {
          throw meldung('Rezept "' + id + '" konnte nicht geladen werden: ' +
            fehler.message + '. Im Manifest steht eine Fassung, sie wird ' +
            'aber nicht gezeigt — sie kann veraltet sein. Neu erzeugen mit: ' +
            'node tools/build-manifest.js', NICHT_ERREICHBAR);
        }
        // Gibt es das Rezept nicht, oder kommt nur gerade niemand heran?
        var gibtEsNicht = prot === "file:" || fehler.message === "HTTP 404";
        throw meldung('Rezept "' + id + '" nicht gefunden — weder als rezepte/' + id + '.json erreichbar noch im Manifest.',
          gibtEsNicht
            ? "Ein Rezept „" + id + "“ gibt es hier nicht. Vielleicht ist der Link unvollständig oder das Rezept heißt inzwischen anders."
            : NICHT_ERREICHBAR);
      });
  }

  function fehlerZeigen(ziel, fehler) {
    ziel.textContent = "";
    var box = document.createElement("section");
    box.className = "probleme";
    box.setAttribute("role", "alert");
    // Die einzige Ueberschrift der Seite, also h1 — und der Titel im Reiter
    // sagt es auch (T-0081).
    var h = document.createElement("h1");
    h.textContent = "Rezept konnte nicht geladen werden";
    document.title = "Fehler — rezept-grid";
    var p = document.createElement("p");
    p.textContent = fehler.nutzertext || fehler.message;
    if (fehler.nutzertext && global.console) global.console.error(fehler.message);
    var zurueck = document.createElement("a");
    zurueck.className = "zurueck-link";
    // Siehe render.js: "./" oeffnet per file:// den Finder.
    zurueck.href = "index.html";
    zurueck.textContent = "Alle Rezepte";
    box.appendChild(h);
    box.appendChild(p);
    box.appendChild(zurueck);
    ziel.appendChild(box);
  }

  // Ganz oben, vor allem anderen: wer offline kocht, soll wissen, dass die
  // Mengen von einem bestimmten Tag sind (T-0086).
  function offlineZeigen(ziel) {
    var teile = /^(\d{4})-(\d{2})-(\d{2})$/.exec(global.REZEPTE_STAND || "");
    var p = document.createElement("p");
    p.className = "offline-hinweis";
    p.textContent = "Offline. Gezeigt wird die gespeicherte Fassung" +
      (teile ? ", Stand vom " + Number(teile[3]) + "." + Number(teile[2]) + "." + teile[1] : "") + ".";
    ziel.insertBefore(p, ziel.firstChild);
  }

  // Ohne diese Module fehlt ein Teil der Seite, und zwar still: am Telefon
  // stand ohne stufenliste.js keine einzige Stufe da (T-0085). merker.js
  // steht nicht in der Liste, ohne Gedaechtnis laeuft alles andere weiter.
  var PFLICHT = ["RezeptDom", "RezeptZeitmass", "RezeptGrid", "RezeptPortionen", "RezeptSchema",
                 "RezeptEinkauf", "RezeptKochmodus", "RezeptStufenliste", "RezeptRender"];

  // Gibt das Promise zurueck, damit die Pruefung auf die fertige Seite
  // warten kann (T-0080).
  function start() {
    var ziel = document.getElementById("rezept");
    var id = rezeptIdErmitteln();

    var fehlend = PFLICHT.filter(function (name) { return !global[name]; });
    if (fehlend.length) {
      fehlerZeigen(ziel, meldung("Nicht geladen: " + fehlend.join(", "),
        "Die Seite ist nur zum Teil angekommen. Bitte neu laden."));
      return Promise.resolve();
    }

    // ?einkauf=<id>[:portionen],... zeigt die Einkaufsliste (T-0026).
    var einkauf = new URLSearchParams(global.location.search).get("einkauf");
    if (einkauf) {
      return alleRezepteLaden().then(function (stand) {
        // Regeln in einkauf.js (T-0075): Portionszahl aus der URL, sonst
        // die gemerkte der Rezeptseite, sonst die Basis; unbekannte ids
        // werden gemeldet statt verschluckt.
        var M = global.RezeptMerker;
        var aufgeloest = global.RezeptEinkauf.auswahlAufloesen(einkauf, stand.rezepte,
          global.RezeptPortionen.portionsOptionen,
          function (rid) {
            var g = M ? M.lesen("rezept:" + rid, M.mitListe("abgehakt")) : null;
            return g && typeof g.portionen === "number" ? g.portionen : null;
          });
        var auswahl = aufgeloest.auswahl;
        // Gemeldet wird nur, was auch auf der Liste steht — ein veraltetes
        // Rezept, das gar nicht gewaehlt wurde, geht niemanden an.
        var gewaehlt = Object.create(null);
        auswahl.forEach(function (a) { gewaehlt[a.rezept.id] = true; });
        // Ein beschaedigtes Rezept gibt es sehr wohl — es soll nicht als
        // Tippfehler im Link gemeldet werden.
        function istKaputt(rid) {
          return stand.kaputt.some(function (k) { return k.id === rid; });
        }
        global.RezeptRender.einkaufRendern(auswahl, ziel,
          stand.ausManifest.filter(function (rid) { return gewaehlt[rid]; }),
          aufgeloest.unbekannt.filter(function (rid) { return !istKaputt(rid); }),
          stand.kaputt.filter(function (k) {
            return aufgeloest.unbekannt.indexOf(k.id) > -1;
          }));
        if (stand.offline) offlineZeigen(ziel);
        document.title = "Einkaufsliste — rezept-grid";
      }).catch(function (fehler) { fehlerZeigen(ziel, fehler); });
    }

    // Ohne ?rezept= zeigt die App die Uebersicht.
    if (!id) {
      return alleRezepteLaden().then(function (stand) {
        global.RezeptRender.uebersichtRendern(stand.rezepte, ziel, stand.ausManifest, stand.kaputt);
        if (stand.offline) offlineZeigen(ziel);
        document.title = "Rezepte — rezept-grid";
      }).catch(function (fehler) { fehlerZeigen(ziel, fehler); });
    }

    return rezeptLaden(id)
      .then(function (geladen) {
        var rezept = geladen.rezept;
        var gruende = formFehler(id, rezept);
        if (gruende.length) {
          throw new Error('Die Datei zu "' + id + '" ist beschädigt: ' +
            gruende.join("; ") + ".");
        }
        var modell = global.RezeptRender.rezeptRendern(rezept, ziel);
        if (geladen.offline) offlineZeigen(ziel);
        document.title = rezept.titel + " — rezept-grid";
        // Fuer den Smoke-Test von aussen greifbar.
        global.aktuellesModell = modell;
      })
      .catch(function (fehler) {
        fehlerZeigen(ziel, fehler);
      });
  }

  // Fuer tools/pruefe-grid.js greifbar — der Ladeweg ist Logik und
  // gehoert geprueft, nicht nur im Browser durchgeklickt (T-0047).
  global.RezeptApp = {
    rezeptLaden: rezeptLaden,
    alleRezepteLaden: alleRezepteLaden,
    fallbackErlaubt: fallbackErlaubt,
    start: start
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})(window);
