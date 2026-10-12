import type { Camera } from "./camera.js";
import type { Vec } from "./geometry/vec.js";

/**
 * Präsenz anderer Personen auf dem Board. Die Engine kennt den Sync nicht (ADR-001): Die Web-App
 * liest die Yjs-Awareness und reicht fertige Präsenzen herein; die eigene Präsenz meldet die
 * Engine über einen Callback nach außen.
 */
export interface PeerPresence {
  /** Awareness-Client-ID (stabil für die Dauer einer Verbindung) */
  id: number;
  name: string;
  /** Fertige Farbe aus den Design-Tokens */
  color: string;
  /** Cursor in Weltkoordinaten, null = außerhalb des Boards */
  cursor: Vec | null;
  selection: readonly string[];
}

/** Sichtbereich als Mitte + Zoom – unabhängig von der Fenstergröße (für den Folgen-Modus). */
export interface ViewCenter {
  x: number;
  y: number;
  z: number;
}

export interface LocalPresence {
  cursor: Vec | null;
  selection: readonly string[];
  view: ViewCenter;
}

/** Kamera, die `view` in einem Viewport der Größe width × height zeigt. */
export function cameraForView(view: ViewCenter, width: number, height: number): Camera {
  return { x: view.x - width / 2 / view.z, y: view.y - height / 2 / view.z, z: view.z };
}

export function viewOfCamera(camera: Camera, width: number, height: number): ViewCenter {
  return { x: camera.x + width / 2 / camera.z, y: camera.y + height / 2 / camera.z, z: camera.z };
}
