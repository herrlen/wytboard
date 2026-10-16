"use client";

import { TECH_LIMITS } from "@wytboard/shared";
import { useLayoutEffect, useRef, useState } from "react";
import { ui } from "@/components/ui";
import { useT } from "@/i18n/client";
import { encodeMentions, type Person } from "./comments-client";

const MAX_SUGGESTIONS = 6;

interface Props {
  people: readonly Person[];
  placeholder: string;
  submitLabel: string;
  initial?: { text: string; people: Person[] };
  autoFocus?: boolean;
  onSubmit: (body: string) => Promise<boolean>;
  onCancel?: () => void;
}

/** Offene Erwähnung direkt vor dem Cursor („@be“) oder null */
function mentionQuery(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const match = /(^|\s)@([^\s@]{0,30})$/.exec(before);
  if (!match) return null;
  return { start: caret - match[2]!.length - 1, query: match[2]!.toLowerCase() };
}

/**
 * Eingabe für Kommentare mit @-Erwähnungen: „@“ öffnet eine Liste der Mitglieder (Pfeiltasten,
 * Enter/Tab wählt). Im Feld steht „@Name“; gesendet wird `@[Name](id)`. Strg/Cmd+Enter sendet.
 */
export function Composer(props: Props) {
  const t = useT();
  const [text, setText] = useState(props.initial?.text ?? "");
  const [chosen, setChosen] = useState<Person[]>(props.initial?.people ?? []);
  const [caret, setCaret] = useState(0);
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  /** Cursorstelle nach dem Einsetzen einer Erwähnung – vor dem nächsten Tastendruck setzen */
  const pendingCaret = useRef<number | null>(null);

  useLayoutEffect(() => {
    const pos = pendingCaret.current;
    if (pos === null || !ref.current) return;
    pendingCaret.current = null;
    ref.current.setSelectionRange(pos, pos);
  }, [text]);

  const query = props.people.length > 0 ? mentionQuery(text, caret) : null;
  const suggestions = query
    ? props.people
        .filter((p) => p.name.toLowerCase().includes(query.query))
        .slice(0, MAX_SUGGESTIONS)
    : [];

  const pick = (person: Person) => {
    if (!query) return;
    const next = `${text.slice(0, query.start)}@${person.name} ${text.slice(caret)}`;
    const pos = query.start + person.name.length + 2;
    pendingCaret.current = pos;
    setText(next);
    setCaret(pos);
    setChosen((list) => [...list, person]);
    setActive(0);
  };

  const submit = async () => {
    const body = encodeMentions(text.trim(), chosen);
    if (!body || busy) return;
    setBusy(true);
    const ok = await props.onSubmit(body);
    setBusy(false);
    if (ok) {
      setText("");
      setChosen([]);
    }
  };

  return (
    <form
      className="relative flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <textarea
        ref={ref}
        autoFocus={props.autoFocus}
        aria-label={props.placeholder}
        placeholder={props.placeholder}
        className={`${ui.input} min-h-16 resize-y text-sm`}
        value={text}
        maxLength={TECH_LIMITS.commentMaxLength}
        onChange={(e) => {
          setText(e.target.value);
          setCaret(e.target.selectionStart);
          setActive(0);
        }}
        onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
        onKeyDown={(e) => {
          // Eingaben gehören dem Feld, nicht den Board-Kürzeln
          e.stopPropagation();
          if (suggestions.length > 0) {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const step = e.key === "ArrowDown" ? 1 : -1;
              setActive((i) => (i + step + suggestions.length) % suggestions.length);
              return;
            }
            if (e.key === "Enter" || e.key === "Tab") {
              e.preventDefault();
              pick(suggestions[active]!);
              return;
            }
          }
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            void submit();
          }
          if (e.key === "Escape") props.onCancel?.();
        }}
      />
      {suggestions.length > 0 && (
        <ul
          role="listbox"
          aria-label={t("board.comments.mentionList")}
          className={`${ui.card} absolute top-full left-0 z-10 mt-1 w-full py-1 text-sm`}
        >
          {suggestions.map((p, i) => (
            <li
              key={p.id}
              role="option"
              aria-selected={i === active}
              className={`cursor-pointer px-3 py-1 ${i === active ? "bg-surface-muted" : ""}`}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(p);
              }}
            >
              {p.name}
            </li>
          ))}
        </ul>
      )}
      <div className="flex justify-end gap-2">
        {props.onCancel && (
          <button type="button" className={ui.buttonGhost} onClick={props.onCancel}>
            {t("board.comments.cancel")}
          </button>
        )}
        <button type="submit" className={ui.button} disabled={busy || !text.trim()}>
          {props.submitLabel}
        </button>
      </div>
    </form>
  );
}
