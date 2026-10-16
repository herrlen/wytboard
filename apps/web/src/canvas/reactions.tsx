"use client";

import type { Editor } from "@wytboard/canvas";
import { REACTION_EMOJIS, type ReactionEmoji, type SessionEvent } from "@wytboard/shared";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/i18n/client";
import type { SessionClient } from "./session";
import { iconButton, panel } from "./toolbar";

const FLOAT_MS = 2200;
/** Höchstens so viele schwebende Reaktionen gleichzeitig (Rest fällt weg) */
const MAX_FLOATING = 40;

interface Floating {
  key: number;
  emoji: ReactionEmoji;
  x: number;
  y: number;
  by: string;
}

let nextKey = 0;

/** Zufällige Streuung um 0 (±spread/2) */
function jitter(spread: number): number {
  return (Math.random() - 0.5) * spread;
}

/** Eine Reaktion: steigt einmal auf und verblasst (Animation nur beim Erscheinen). */
function FloatingEmoji({ item }: { item: Floating }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    ref.current?.animate(
      [
        { transform: "translate(-50%, -50%) scale(0.6)", opacity: 0 },
        { transform: "translate(-50%, -90%) scale(1.1)", opacity: 1, offset: 0.15 },
        { transform: "translate(-50%, -400%) scale(1)", opacity: 0 },
      ],
      { duration: FLOAT_MS, easing: "ease-out", fill: "forwards" },
    );
  }, []);
  return (
    <span
      ref={ref}
      title={item.by}
      className="absolute text-3xl"
      data-testid="reaction"
      style={{ left: item.x, top: item.y, transform: "translate(-50%, -50%)" }}
    >
      {item.emoji}
    </span>
  );
}

/** Emoji-Leiste unten in der Mitte und aufsteigende Reaktionen aller Personen. */
export function Reactions({ editor, session }: { editor: Editor; session: SessionClient }) {
  const t = useT();
  const [floating, setFloating] = useState<Floating[]>([]);

  useEffect(
    () =>
      session.onEvent((event: SessionEvent) => {
        if (event.t !== "reaction") return;
        // Position zum Zeitpunkt des Eintreffens: steigt an der Stelle auf, egal wohin man scrollt
        const p = editor.worldToScreen(event.at);
        const item = { key: nextKey++, emoji: event.emoji, x: p.x, y: p.y, by: event.by };
        setFloating((list) => [...list.slice(-(MAX_FLOATING - 1)), item]);
        setTimeout(() => setFloating((list) => list.filter((f) => f !== item)), FLOAT_MS);
      }),
    [editor, session],
  );

  const react = (emoji: ReactionEmoji) => {
    // In der Mitte der eigenen Sicht, leicht gestreut, damit mehrere nicht übereinanderliegen
    const view = editor.getView();
    const spread = 120 / view.z;
    session.send({
      t: "reaction",
      emoji,
      at: {
        x: view.x + jitter(spread),
        y: view.y + jitter(spread),
      },
    });
  };

  return (
    <>
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        {floating.map((f) => (
          <FloatingEmoji key={f.key} item={f} />
        ))}
      </div>
      <div
        role="group"
        aria-label={t("board.reactions.label")}
        className={`${panel} absolute bottom-3 left-1/2 -translate-x-1/2`}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {REACTION_EMOJIS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            className={`${iconButton} text-lg`}
            aria-label={t("board.reactions.send", { emoji })}
            title={t("board.reactions.send", { emoji })}
            onClick={() => react(emoji)}
          >
            {emoji}
          </button>
        ))}
      </div>
    </>
  );
}
