# Canvas-Anbindung

Einziger Ort in der Web-App, der mit der Canvas-Engine aus `packages/canvas` spricht (CLAUDE.md, Regel 4).
Der Rest der App kennt nur `BoardCanvas`.

| Datei                 | Aufgabe                                                                                   |
| --------------------- | ----------------------------------------------------------------------------------------- |
| `board-canvas.tsx`    | Erzeugt Y.Doc und `Editor`, räumt beim Verlassen auf, reicht `readonly` durch             |
| `toolbar.tsx`         | Werkzeuge, Raster-Einrasten, Undo/Redo, Zoom – Texte aus `messages/de.json`               |
| `shortcuts.ts`        | Tastenkürzel und System-Zwischenablage (greift nicht in Eingabefeldern)                   |
| `theme.ts`            | Liest die Farben aus den Design-Tokens (`--color-canvas-*`, Sticky-Farben) für die Engine |
| `use-editor-state.ts` | `useSyncExternalStore` auf den Editor-Zustand                                             |

Nur lokal und in E2E-Läufen (`NODE_ENV !== "production"` oder `E2E=1`):

- `?bench=2000` erzeugt Formen für die Messlatte
- `window.__wytboard` gibt Tests Zugriff auf den Editor

Ab Sprint 2b kommt das Dokument aus der Persistenz, ab Sprint 3 aus dem Sync-Server.
