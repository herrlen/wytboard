"use client";

import type { Editor } from "@wytboard/canvas";
import { TECH_LIMITS, type SessionCommand, type SessionState } from "@wytboard/shared";
import { useEffect, useState } from "react";
import { ui } from "@/components/ui";
import { useT } from "@/i18n/client";

const PRESETS = [1, 3, 5, 10];
const MINUTE = 60_000;
const MAX_MINUTES = TECH_LIMITS.timerMaxMs / MINUTE;

interface Props {
  editor: Editor;
  state: SessionState;
  /** Owner: darf sperren */
  canLock: boolean;
  /** Anzahl ausgewählter Formen (für „nur die Auswahl“) */
  selected: readonly string[];
  connected: boolean;
  send: (command: SessionCommand) => boolean;
  onClose: () => void;
}

/** Popover „Workshop“ (ab Editor): Timer, Voting, „Alle zu mir“, Sperren. */
export function WorkshopMenu({
  editor,
  state,
  canLock,
  selected,
  connected,
  send,
  onClose,
}: Props) {
  const t = useT();
  const [minutes, setMinutes] = useState("");
  const [votes, setVotes] = useState(3);
  const [onlySelection, setOnlySelection] = useState(false);
  const [voteMinutes, setVoteMinutes] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const run = (command: SessionCommand) => {
    if (send(command)) onClose();
  };

  const startTimer = (m: number) => run({ t: "timer.start", durationMs: Math.round(m * MINUTE) });
  const customMinutes = Number(minutes.replace(",", "."));
  const customValid = customMinutes > 0 && customMinutes <= MAX_MINUTES;
  const voteDuration = Number(voteMinutes.replace(",", "."));

  const startVoting = (e: React.FormEvent) => {
    e.preventDefault();
    run({
      t: "vote.start",
      votesPerPerson: votes,
      ...(onlySelection && selected.length > 0
        ? { scope: selected.slice(0, TECH_LIMITS.voteMaxScopeShapes) }
        : {}),
      ...(voteDuration > 0 && voteDuration <= MAX_MINUTES
        ? { durationMs: Math.round(voteDuration * MINUTE) }
        : {}),
    });
  };

  return (
    <div
      role="dialog"
      aria-label={t("board.workshop.label")}
      className={`${ui.card} absolute top-full right-2 z-30 md:right-0 mt-2 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-4 p-4 text-sm`}
    >
      {!connected && (
        <p role="alert" className={ui.notice}>
          {t("board.workshop.offline")}
        </p>
      )}
      <section className="flex flex-col gap-2">
        <h2 className="font-medium">{t("board.timer.title")}</h2>
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((m) => (
            <button
              key={m}
              type="button"
              className={ui.buttonSecondary}
              disabled={!connected}
              onClick={() => startTimer(m)}
            >
              {t("board.timer.minutes", { n: m })}
            </button>
          ))}
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (customValid) startTimer(customMinutes);
          }}
        >
          <input
            aria-label={t("board.timer.custom")}
            placeholder={t("board.timer.custom")}
            inputMode="decimal"
            className={ui.input}
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
          />
          <button type="submit" className={ui.button} disabled={!connected || !customValid}>
            {t("board.timer.startCustom")}
          </button>
        </form>
      </section>

      <form className="flex flex-col gap-2" onSubmit={startVoting}>
        <h2 className="font-medium">{t("board.voting.title")}</h2>
        <label className="flex items-center justify-between gap-2">
          {t("board.voting.votes")}
          <input
            type="number"
            min={1}
            max={TECH_LIMITS.voteMaxPerPerson}
            className={`${ui.input} w-20`}
            value={votes}
            onChange={(e) =>
              setVotes(
                Math.min(TECH_LIMITS.voteMaxPerPerson, Math.max(1, Number(e.target.value) || 1)),
              )
            }
          />
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={onlySelection && selected.length > 0}
            disabled={selected.length === 0}
            onChange={(e) => setOnlySelection(e.target.checked)}
          />
          {t("board.voting.onlySelection", { n: selected.length })}
        </label>
        <label className="flex items-center justify-between gap-2">
          {t("board.voting.duration")}
          <input
            inputMode="decimal"
            className={`${ui.input} w-20`}
            value={voteMinutes}
            onChange={(e) => setVoteMinutes(e.target.value)}
          />
        </label>
        <button type="submit" className={ui.button} disabled={!connected}>
          {t("board.voting.start")}
        </button>
      </form>

      <section className="flex flex-col gap-2 border-t border-border pt-3">
        <button
          type="button"
          className={ui.buttonSecondary}
          disabled={!connected}
          onClick={() => run({ t: "summon", view: editor.getView() })}
        >
          {t("board.workshop.summon")}
        </button>
        {canLock && (
          <button
            type="button"
            className={ui.buttonSecondary}
            disabled={!connected}
            aria-pressed={state.locked}
            onClick={() => run({ t: "lock", locked: !state.locked })}
          >
            {state.locked ? t("board.workshop.unlock") : t("board.workshop.lock")}
          </button>
        )}
      </section>
    </div>
  );
}
