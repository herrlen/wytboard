import { useCallback, useSyncExternalStore } from "react";
import type { Editor, EditorState } from "@wytboard/canvas";

const noState = () => null;

/** Zustand des Editors (Werkzeug, Auswahl, Zoom, Undo) für React-Komponenten. */
export function useEditorState(editor: Editor | null): EditorState | null {
  const subscribe = useCallback(
    (onChange: () => void) => (editor ? editor.subscribe(onChange) : () => {}),
    [editor],
  );
  const getSnapshot = useCallback(() => (editor ? editor.getState() : null), [editor]);
  return useSyncExternalStore(subscribe, getSnapshot, noState);
}
