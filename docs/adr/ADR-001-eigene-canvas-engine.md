# ADR-001: Eigene Canvas-Engine statt tldraw

- **Status:** angenommen
- **Datum:** 2026-10-11
- **Entschieden von:** Len

## Kontext

Das Konzept sah das tldraw SDK für den Canvas und `@tldraw/sync-core` für den Multiplayer vor.
Die Lizenzlage (geprüft am 2026-10-11):

| Option | Lizenz | Kommerziell im Live-Betrieb |
| --- | --- | --- |
| tldraw (aktuell) | eigene „tldraw license“ | nur mit kostenpflichtigem Schlüssel; ohne Schlüssel läuft der Canvas in Produktion nicht, Umgehen ist untersagt. Preis nur auf Anfrage („value-based“) |
| tldraw v1 | MIT | erlaubt, aber seit 2024 archiviert |
| Excalidraw | MIT | erlaubt |
| obsidian-excalidraw-plugin | AGPL-3.0 | Obsidian-Plugin, keine Web-Bibliothek; AGPL würde Offenlegung des gesamten Codes verlangen |

## Entscheidung

wytboard bekommt eine **eigene Canvas-Engine** in `packages/canvas`. Schwierige, gut gelöste
Teilprobleme übernehmen wir aus MIT-Bibliotheken statt sie neu zu schreiben:

| Baustein | Aufgabe | Lizenz |
| --- | --- | --- |
| `yjs` (+ `y-protocols`) | Datenhaltung als CRDT, Multiplayer ohne Konflikte, Awareness für Cursor/Präsenz | MIT |
| `rbush` | räumlicher Index: nur Sichtbares zeichnen, schnelle Treffer- und Rahmenauswahl | MIT |
| `perfect-freehand` | natürliche Freihand-Striche | MIT |

Selbst gebaut: Szenengraph, Kamera, Canvas2D-Rendering, Auswahl und Transformation, Werkzeuge,
Text (DOM-Overlay), Konnektoren mit Andocken, Undo/Redo, Export, Sync-Server.

Leitplanken:
- Die Engine ist framework-frei (kein React, kein Next, keine API-Aufrufe). Die Web-App bindet sie
  ausschließlich über `apps/web/src/canvas/` ein.
- Das Datenmodell ist von Anfang an ein Yjs-Dokument, damit Sprint 3 (Multiplayer) keinen Umbau
  braucht.
- Abhängigkeiten werden einzeln im PR begründet (CLAUDE.md, Regel 7).

## Folgen

- **Plus:** keine Lizenzkosten, keine Abhängigkeit von einem Anbieter, volle Kontrolle über
  Darstellung und Funktionen; der Canvas wird Teil der Marke.
- **Minus:** deutlich mehr Arbeit. Sprint 2 wird zu 2a (Kern) und 2b (Inhalte und Persistenz),
  Sprint 3 baut den Sync mit Yjs selbst. Der Launch rückt nach Schätzung um 4–6 Wochen.
- **Risiko:** Die Engine erreicht die Qualität nicht rechtzeitig. Messlatte nach Sprint 2a:
  2.000 Objekte bei 60 fps beim Zoomen und Verschieben. Wird sie verfehlt, entscheidet Len über
  Plan B: Excalidraw (MIT) hinter derselben Schicht `apps/web/src/canvas/`.
