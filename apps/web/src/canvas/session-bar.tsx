"use client";

import type { Editor } from "@wytboard/canvas";
import type { SessionCommand } from "@wytboard/shared";
import { useEffect, useRef, useState } from "react";
import { ui } from "@/components/ui";
import type { Translate } from "@/i18n";
import { useT } from "@/i18n/client";
import { formatCountdown, type SessionClient, type SessionSnapshot } from "./session";
import { panel } from "./toolbar";

const SOUND_KEY = "wytboard.timerSound";
const RESULTS_SHOWN = 10;

interface Props {
  editor: Editor;
  session: SessionClient;
  snapshot: SessionSnapshot;
  /** Ab Editor: Timer und Voting steuern */
  canModerate: boolean;
  /** Abstimmen gerade aktiv (sonst normal bearbeiten) */
  picking: boolean;
  onTogglePicking: () => void;
  /** Präsentation einer anderen Person: Mitschauen */
  onWatch: (clientId: number) => void;
  watching: boolean;
  /** Eigene Awareness-ID – die eigene Präsentation nicht als fremde anzeigen */
  ownClientId: number | null;
}

function readSound(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) !== "off";
  } catch {
    return true;
  }
}

/** Kurzer Ton am Ende des Timers (ohne Audiodatei). */
function beep(): void {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.2, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
    osc.onended = () => void ctx.close();
  } catch {
    // Kein Audio verfügbar – der Hinweis reicht
  }
}

/** Text einer Form für die Ergebnisliste */
function shapeLabel(t: Translate, editor: Editor, id: string): string {
  const s = editor.board.store.get(id);
  if (!s) return t("board.voting.shapeFallback");
  const text = "text" in s && typeof s.text === "string" ? s.text.trim() : "";
  return text.split("\n")[0]?.slice(0, 60) || t("board.voting.shapeFallback");
}

/** Leiste oben in der Mitte: Sperre, Timer, Voting, Ergebnis, laufende Präsentation. */
export function SessionBar(props: Props) {
  const t = useT();
  const { editor, session, snapshot, canModerate } = props;
  const { state, myVotes } = snapshot;
  const send = (command: SessionCommand) => session.send(command);
  const [remaining, setRemaining] = useState<number | null>(() => session.timerRemaining());
  const [sound, setSound] = useState(readSound);
  const lastRemaining = useRef<number | null>(null);

  // Countdown lokal ticken lassen; der Server schickt nur Start/Ende
  useEffect(() => {
    const tick = () => setRemaining(session.timerRemaining());
    tick();
    if (!state.timer || state.timer.endsAt === null) return;
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [session, state.timer]);

  useEffect(() => {
    const prev = lastRemaining.current;
    lastRemaining.current = remaining;
    if (sound && prev !== null && prev > 0 && remaining === 0) beep();
  }, [remaining, sound]);

  const toggleSound = () => {
    setSound((on) => {
      try {
        localStorage.setItem(SOUND_KEY, on ? "off" : "on");
      } catch {
        // Ohne Speicher gilt die Einstellung nur bis zum Neuladen
      }
      return !on;
    });
  };

  const voting = state.voting;
  const used = Object.values(myVotes).reduce((a, b) => a + b, 0);
  const presenter =
    state.presenter && state.presenter.clientId !== props.ownClientId ? state.presenter : null;
  const results =
    voting?.status === "closed" && voting.totals
      ? Object.entries(voting.totals)
          .filter(([, n]) => n > 0)
          .sort((a, b) => b[1] - a[1])
          .slice(0, RESULTS_SHOWN)
      : null;

  const timer = state.timer;
  const nothing = !state.locked && !timer && !voting && !presenter;
  if (nothing) return null;

  return (
    <div
      className="flex flex-col items-center gap-2"
      onPointerDown={(e) => e.stopPropagation()}
      data-testid="session-bar"
    >
      <div className={`${panel} flex-wrap items-center justify-center gap-2 px-2 py-1 text-sm`}>
        {state.locked && (
          <span
            className="px-2 font-medium"
            title={t("board.workshop.lockedHint")}
            data-testid="locked"
          >
            🔒 {t("board.workshop.locked")}
          </span>
        )}

        {timer && remaining !== null && (
          <span className="flex items-center gap-1" data-testid="timer">
            <span
              role="timer"
              aria-label={t("board.timer.label", { time: formatCountdown(remaining) })}
              title={t("board.timer.by", { name: timer.by })}
              className={`min-w-14 px-2 text-center font-mono text-base font-semibold tabular-nums ${remaining === 0 ? "text-brand" : ""}`}
            >
              {formatCountdown(remaining)}
            </span>
            {remaining === 0 && <span role="status">{t("board.timer.done")}</span>}
            {timer.endsAt === null && remaining > 0 && (
              <span className="text-text-muted">{t("board.timer.paused")}</span>
            )}
            {canModerate && (
              <>
                {timer.endsAt !== null && remaining > 0 && (
                  <button
                    type="button"
                    className={ui.buttonGhost}
                    onClick={() => send({ t: "timer.pause" })}
                  >
                    {t("board.timer.pause")}
                  </button>
                )}
                {timer.endsAt === null && (
                  <button
                    type="button"
                    className={ui.buttonGhost}
                    onClick={() => send({ t: "timer.resume" })}
                  >
                    {t("board.timer.resume")}
                  </button>
                )}
                <button
                  type="button"
                  className={ui.buttonGhost}
                  onClick={() => send({ t: "timer.add", ms: 60_000 })}
                >
                  {t("board.timer.addMinute")}
                </button>
                <button
                  type="button"
                  className={ui.buttonGhost}
                  aria-label={t("board.timer.stop")}
                  title={t("board.timer.stop")}
                  onClick={() => send({ t: "timer.stop" })}
                >
                  ×
                </button>
              </>
            )}
            <button
              type="button"
              className={ui.buttonGhost}
              aria-pressed={sound}
              title={t("board.timer.sound")}
              aria-label={t("board.timer.sound")}
              onClick={toggleSound}
            >
              {sound ? "🔔" : "🔕"}
            </button>
          </span>
        )}

        {voting?.status === "open" && (
          <span className="flex items-center gap-1" data-testid="voting">
            <span className="px-2 font-medium">{t("board.voting.running")}</span>
            <span data-testid="votes-left">
              {t("board.voting.remaining", {
                n: voting.votesPerPerson - used,
                total: voting.votesPerPerson,
              })}
            </span>
            <span className="px-1 text-text-muted">
              · {t("board.voting.voters", { n: voting.voters })}
            </span>
            <button type="button" className={ui.buttonGhost} onClick={props.onTogglePicking}>
              {props.picking ? t("board.voting.pause") : t("board.voting.resumeVoting")}
            </button>
            {canModerate && (
              <button
                type="button"
                className={ui.buttonSecondary}
                onClick={() => send({ t: "vote.end" })}
              >
                {t("board.voting.end")}
              </button>
            )}
          </span>
        )}

        {presenter && (
          <span className="flex items-center gap-1">
            <span className="px-2">{t("board.present.others", { name: presenter.name })}</span>
            {!props.watching && (
              <button
                type="button"
                className={ui.buttonSecondary}
                onClick={() => props.onWatch(presenter.clientId)}
              >
                {t("board.present.watch")}
              </button>
            )}
          </span>
        )}
      </div>

      {voting?.status === "open" && props.picking && (
        <p className="rounded-ui bg-surface-raised px-3 py-1 text-xs text-text-muted shadow-soft">
          {t("board.voting.hint")}
        </p>
      )}

      {results && (
        <section
          aria-label={t("board.voting.results")}
          className={`${panel} w-72 flex-col p-0 text-sm`}
          data-testid="voting-results"
        >
          <div className="flex items-center justify-between border-b border-border px-3 py-2">
            <h2 className="font-medium">{t("board.voting.results")}</h2>
            {canModerate && (
              <button
                type="button"
                className="rounded-ui px-2 text-text-muted hover:bg-surface-muted"
                aria-label={t("board.voting.close")}
                title={t("board.voting.close")}
                onClick={() => send({ t: "vote.clear" })}
              >
                ×
              </button>
            )}
          </div>
          {results.length === 0 ? (
            <p className="px-3 py-2 text-text-muted">{t("board.voting.noVotes")}</p>
          ) : (
            <ol className="max-h-64 overflow-y-auto py-1">
              {results.map(([id, n], i) => (
                <li key={id}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-surface-muted"
                    onClick={() => editor.zoomToShape(id)}
                  >
                    <span className="w-5 shrink-0 text-right text-xs text-text-muted">{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate">{shapeLabel(t, editor, id)}</span>
                    <span className="font-medium tabular-nums">
                      {n === 1 ? t("board.voting.point") : t("board.voting.points", { n })}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
    </div>
  );
}
