# Canvas-Anbindung

Einziger Ort in der Web-App, der mit der Canvas-Engine aus `packages/canvas` spricht (CLAUDE.md, Regel 4).
Der Rest der App kennt nur `BoardScreen`.

| Datei                 | Aufgabe                                                                                      |
| --------------------- | -------------------------------------------------------------------------------------------- |
| `board-screen.tsx`    | Lädt den Stand, erzeugt Y.Doc und `Editor`, Speichern, Bild-Upload (Knopf, Einfügen, Drop)   |
| `persistence.ts`      | Speichern (nur Änderungen, 1 s Verzögerung, keepalive beim Verlassen), Vorschaubild          |
| `images.ts`           | `ImageProvider` für die Engine, Upload mit fertig übersetzten Fehlermeldungen                |
| `topbar.tsx`          | Zurück, Titel umbenennen, Speicherstatus, Präsenz-Platzhalter, Teilen                        |
| `toolbar.tsx`         | Werkzeuge, Bild, Raster-Einrasten, Undo/Redo, Zoom – Texte aus `messages/de.json`            |
| `context-bar.tsx`     | Farben, Pfeilspitzen und Löschen über der Auswahl                                            |
| `shortcuts.ts`        | Tastenkürzel (Miro-kompatibel) und System-Zwischenablage (greift nicht in Eingabefeldern)    |
| `theme.ts`            | Liest Farben und Schrift aus den Design-Tokens (`--color-canvas-*`, Sticky-Farben)           |
| `use-editor-state.ts` | `useSyncExternalStore` auf den Editor-Zustand                                                |
| `mcp-board.ts`        | Nur Server: Gliederung, Suche und neue Stickies/Frames/Mindmaps für den MCP-Server (ADR-008) |

Serverseitig: `src/app/api/boards/[id]/{document,assets,thumbnail}` und `src/app/api/assets/[id]`,
Rechte über `src/lib/api-authz.ts`, Dateiablage über `src/lib/assets.ts`.

Nur lokal und in E2E-Läufen (`NODE_ENV !== "production"` oder `E2E=1`):

- `?bench=2000` erzeugt Formen für die Messlatte (werden nicht gespeichert)
- `window.__wytboard` gibt Tests Zugriff auf den Editor

Ab Sprint 3 kommt das Dokument live vom Sync-Server.
