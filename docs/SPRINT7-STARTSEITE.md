# Sprint 7 – Arbeitsauftrag animierte Startseite

Abgelegt am 13.10.2026 auf Wunsch von Len. Wird **zu Beginn von Sprint 7** zusammen mit
KONZEPT §5 als Grundlage für den Plan genommen (Plan-Mode, Freigabe abwarten). Quelle: Lens
projektübergreifender Prompt „Animierte Startseite im Stil von fingerprint.to“.

## Hinweise für wytboard (vorab geklärt)

- **Ideal-Motive:** Sticky Notes erscheinen, Cursor anderer Personen bewegen sich live, ein Pfeil
  verbindet zwei Karten (passt zu KONZEPT §5: animiertes Board-Mockup im Hero).
- **Impressum, Datenschutz, AGB, AVV** gibt es noch nicht – sie entstehen ebenfalls in Sprint 7.
  Ohne Impressum geht die neue Startseite nicht öffentlich. Rechtstexte liefert bzw. gibt Len frei.
- **Preise:** Erst mit Sprint 8 festgelegt (Plan-Limits bis dahin aus). Kein Preisabschnitt mit
  Beträgen, höchstens „Kostenlos starten“ bzw. Preise-Teaser ohne Zahlen, solange nichts feststeht.
- **Kennzahlen-Chips nur, wenn belegbar:** z. B. „Gehostet in Deutschland (mittwald)“, „DSGVO“,
  „Live mit mehreren Personen“, „Mermaid-Import“. Keine Nutzerzahlen; „60 fps“ ist eine interne
  Messlatte, kein Werbeversprechen.
- **Schrift:** `next/font/google` liefert Inter beim Build selbst aus – kein Laufzeit-Abruf bei
  Google, erfüllt „keine Google Fonts“.
- **Produktausschnitte als HTML/CSS-Nachbau** (wie unten verlangt), nicht die echte Canvas-Engine:
  die würde das 10-KB-Budget für die Marketing-Seite sprengen.

## Auftrag

```
Überarbeite die Marketing-Startseite dieses Projekts im Stil von https://fingerprint.to:
Die Seite zeigt das Produkt nicht mit statischen Screenshots, sondern mit
nachgebauten, LEBENDEN Produktausschnitten in HTML/CSS, die sich beim
Scrollen bewegen und „arbeiten“ (Text tippt sich ein, Ergebnisse laufen
nacheinander ein, Zähler zählen hoch, Listen filtern sich, Karten schweben
leicht).

Produkt in einem Satz: wytboard ist ein Online-Whiteboard für Teams,
gehostet in Deutschland.

## Vorgehen
1. Lies zuerst CLAUDE.md, AGENTS.md und die Entwicklerregeln dieses Repos
   sowie die bestehende Startseite, die Design-Tokens und das Layout. Die
   Regeln dieses Repos haben IMMER Vorrang vor diesem Prompt (Farben nur
   über Tokens, Sprache, Commit-Stil, Bundle-Budget, verbotene Elemente).
2. Schau dir die echte Oberfläche der App im Code an (Komponenten, Seiten,
   Texte) und wähle die 3–4 Momente aus, die den Nutzen am besten zeigen.
3. Zeig mir einen kurzen Plan (Abschnitte, welche Animation pro Abschnitt,
   betroffene Dateien, ob eine neue Abhängigkeit nötig ist) und warte auf
   meine Freigabe, bevor du Code schreibst.

## Aufbau der Seite
- Hero: Claim, ein Satz Nutzen, ein primärer und ein sekundärer Button,
  2–3 Kennzahlen-Chips. Rechts bzw. darunter ein großer „Browserrahmen“
  (Adresszeile mit der echten App-Domain), in dem ein nachgebauter
  Produktausschnitt läuft: Eingabe tippt sich ein → Ergebnis baut sich
  Element für Element auf → kurze Pause → Schleife.
- „So funktioniert's“: 3 Schritte als Karten (01 / 02 / 03). Jede Karte
  enthält eine eigene kleine Live-Animation des Schritts.
- Funktionen: 3–6 Kacheln (Bento-Raster), jede mit einem animierten
  Mini-Ausschnitt statt eines Icons.
- Vertrauen: „Made & hosted in Germany“, DSGVO, Hosting bei mittwald,
  ohne Logos, die wir nicht wirklich haben.
- Optional: Preise, FAQ als <details>-Akkordeon, Abschluss-CTA.
- Footer mit Impressum, Datenschutz und ggf. AGB (bestehende Links behalten).

## Technik
- Die Produktausschnitte sind echtes HTML/CSS mit den Tokens des Projekts,
  keine Bilder und kein Video. Sie sind dadurch scharf, leicht, im
  Dunkelmodus korrekt und ändern sich mit dem Design.
- Animationen mit CSS (@keyframes, transition) und wenig Vanilla-JS:
  IntersectionObserver startet eine Animation erst, wenn der Abschnitt
  sichtbar ist, und pausiert sie außerhalb. Keine neue Bibliothek, außer du
  begründest im Plan, warum es ohne nicht geht (Größe in KB nennen).
- Nur transform und opacity animieren (keine Layout-Sprünge, kein CLS).
- prefers-reduced-motion: Dann keine Bewegung, sondern der Endzustand
  jeder Animation statisch sichtbar.
- Ohne JavaScript muss die Seite vollständig lesbar sein (Endzustand).
- Animierte Ausschnitte sind dekorativ: aria-hidden="true", der Inhalt
  steht zusätzlich als normaler Text auf der Seite. Schleifen dürfen
  nicht blinken (max. 3 Wechsel pro Sekunde).
- Responsive ab 375 px: Auf dem Handy werden Ausschnitte vereinfacht und
  untereinander gestapelt; keine horizontale Scrollleiste.
- Keine externen Ressourcen: keine Google Fonts, keine CDNs, keine
  Favicons von fremden Servern (z. B. gstatic), kein Tracking. Icons als
  Inline-SVG.
- Performance: Lighthouse Performance und Accessibility ≥ 95, kein
  zusätzliches JS > 10 KB gzip für die Animationen.

## Inhalte
- UI-Texte auf Deutsch, über das i18n-/Textsystem des Projekts, wenn es
  eins gibt.
- Demo-Daten in den Ausschnitten sind erkennbar Beispiele (z. B.
  „beispiel-shop.de“, „Max Muster“). Keine erfundenen Kennzahlen, Nutzer-
  zahlen, Bewertungen oder Kundenlogos als Tatsachen ausgeben. Zahlen in
  den Hero-Chips nur, wenn sie stimmen.
- Keine echten Personen, Marken oder Logos Dritter in den Demos.

## Abschluss
- Lint, Typecheck und Tests des Projekts laufen grün.
- Prüfe die Seite im Browser bei 375 px und 1440 px, hell und dunkel, und
  mit reduzierter Bewegung.
- Commit nach der Commit-Konvention dieses Repos, kurze Zusammenfassung,
  was ich prüfen soll.
```
