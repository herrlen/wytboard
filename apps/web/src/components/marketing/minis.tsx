import type { CSSProperties } from "react";
import { TEMPLATES } from "@wytboard/templates";
import { Cursor, PromptLine, Sticky, step } from "./board-mock";
import { MotionScene } from "./motion-scene";
import { getLocale } from "@/i18n/server";
import { templateText } from "@/lib/template-text";

/*
 * Kleine lebende Ausschnitte für Schritte, Einsatzbereiche und Funktionskacheln. Alle zeigen
 * ohne JavaScript bzw. bei reduzierter Bewegung ihren Endzustand. Beispieltexte sind erkennbar
 * Beispiele und kommen aus der Seite (i18n), damit hier keine Texte hart stehen.
 */

const frame = "wb-mock relative aspect-[16/10] overflow-hidden rounded-ui border border-border";

/** Vorlagen-Galerie: Karten treten zurück, eine Vorlage wird gewählt. */
export async function TemplatePickMini() {
  const picks = TEMPLATES.slice(0, 6).map(templateText(await getLocale()));
  const colors = ["yellow", "green", "blue", "pink", "violet", "orange"] as const;
  return (
    <MotionScene className={`${frame} p-[5%]`} cycle="7s">
      <div className="wb-mock-text-sm grid h-full grid-cols-3 gap-[4%]">
        {picks.map((tpl, i) => (
          <div
            key={tpl.slug}
            className={`flex flex-col overflow-hidden rounded-[4px] border border-border bg-surface ${i === 1 ? "wb-pick" : "wb-dim"}`}
          >
            <span className="h-[40%]" style={{ background: `var(--color-sticky-${colors[i]})` }} />
            <span className="truncate px-[6%] py-[4%] font-medium">{tpl.name}</span>
          </div>
        ))}
      </div>
    </MotionScene>
  );
}

/** Live zusammen: Avatare, ein Cursor, Stickies füllen sich. */
export function LiveMini({ names, texts }: { names: [string, string]; texts: [string, string] }) {
  const initials = (n: string) =>
    n
      .split(" ")
      .map((p) => p[0])
      .join("");
  return (
    <MotionScene className={frame} cycle="8s">
      <div className="wb-mock-text absolute inset-0">
        <div className="absolute top-[6%] right-[5%] flex -space-x-1.5">
          {names.map((n, i) => (
            <span
              key={n}
              className="wb-step wb-mock-text-sm flex size-[clamp(16px,7cqi,32px)] items-center justify-center rounded-full border-2 border-surface font-semibold text-presence-text"
              style={step(i + 1, { background: `var(--color-presence-${i === 0 ? 5 : 6})` })}
            >
              {initials(n)}
            </span>
          ))}
        </div>
        <Sticky
          color="yellow"
          className="wb-step left-[10%] top-[24%] aspect-square w-[28%]"
          style={step(2)}
        >
          {texts[0]}
        </Sticky>
        <Sticky
          color="green"
          className="wb-step left-[44%] top-[34%] aspect-square w-[28%]"
          style={step(4)}
        >
          {texts[1]}
        </Sticky>
        <Cursor name={names[0]} color={5} className="wb-cursor-a left-[12%] top-[62%]" />
      </div>
    </MotionScene>
  );
}

/** Export: drei Seiten schieben sich zu einem PDF zusammen. */
export function ExportMini({ label }: { label: string }) {
  return (
    <MotionScene className={`${frame} flex items-center justify-center`} cycle="7s">
      <div className="relative h-[60%] w-[30%]">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="wb-stack absolute inset-0 flex flex-col gap-[8%] rounded-[4px] border border-border bg-surface p-[10%] shadow-soft"
            style={{ ["--from" as string]: `${(i - 1) * 115}%`, zIndex: 3 - i } as CSSProperties}
          >
            <span className="h-[8%] w-[60%] rounded bg-surface-muted" />
            <span className="flex flex-1 gap-[8%]">
              <span className="flex-1 rounded-[2px] bg-sticky-yellow" />
              <span className="flex-1 rounded-[2px] bg-sticky-blue" />
            </span>
          </div>
        ))}
        <span className="wb-mock-text-sm absolute -right-[10%] -bottom-[10%] z-10 rounded bg-brand px-1.5 py-0.5 font-semibold text-brand-contrast">
          {label}
        </span>
      </div>
    </MotionScene>
  );
}

/** Mindmap: Wurzel, Äste erscheinen nacheinander. */
export function MindmapMini({
  root,
  branches,
}: {
  root: string;
  branches: [string, string, string];
}) {
  const tops = [14, 42, 70];
  const colors = ["blue", "green", "orange"] as const;
  return (
    <MotionScene className={frame} cycle="8s">
      <div className="wb-mock-text absolute inset-0">
        <svg
          className="absolute inset-0 size-full"
          viewBox="0 0 100 62.5"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {tops.map((top, i) => (
            <path
              key={top}
              className="wb-step"
              style={step(i + 1, { stroke: `var(--color-sticky-${colors[i]})` })}
              d={`M38 31 C48 31 48 ${top * 0.625 + 4} 58 ${top * 0.625 + 4}`}
              fill="none"
              strokeWidth="1.2"
            />
          ))}
        </svg>
        <span className="absolute top-1/2 left-[8%] -translate-y-1/2 rounded-full border-2 border-text bg-surface px-[3%] py-[2%] font-semibold">
          {root}
        </span>
        {branches.map((b, i) => (
          <span
            key={b}
            className="wb-step absolute left-[58%] rounded-full px-[3%] py-[1.5%]"
            style={step(i + 1, {
              top: `${tops[i]}%`,
              background: `var(--color-sticky-${colors[i]})`,
              color: "var(--color-canvas-sticky-text)",
            })}
          >
            {b}
          </span>
        ))}
      </div>
    </MotionScene>
  );
}

/** Kanban: eine Karte wandert in die nächste Spalte. */
export function KanbanMini({ columns, card }: { columns: [string, string, string]; card: string }) {
  return (
    <MotionScene className={`${frame} p-[5%]`} cycle="7s">
      <div className="wb-mock-text-sm grid h-full grid-cols-3 gap-2">
        {columns.map((c, i) => (
          <div
            key={c}
            className="relative flex flex-col gap-[6%] rounded-[4px] border border-border bg-surface p-[6%]"
          >
            <span className="font-semibold">{c}</span>
            {i === 0 && (
              <span
                className="wb-sticky wb-move-column relative z-10 rounded-[2px] p-[8%]"
                style={{ ["--sticky" as string]: "var(--color-sticky-yellow)" }}
              >
                {card}
              </span>
            )}
            {i > 0 && (
              <span
                className="wb-sticky h-[22%] rounded-[2px]"
                style={{ ["--sticky" as string]: "var(--color-sticky-green)" }}
              />
            )}
          </div>
        ))}
      </div>
    </MotionScene>
  );
}

/** Mermaid: Quelltext, daraus entstehen Formen mit Pfeil. */
export function MermaidMini({
  code,
  boxes,
}: {
  code: [string, string, string];
  boxes: [string, string];
}) {
  return (
    <MotionScene className={`${frame} grid grid-cols-2 gap-[4%] p-[5%]`} cycle="8s">
      <div className="wb-mock-text-sm flex flex-col gap-[6%] rounded-[4px] bg-surface p-[6%] font-mono">
        {code.map((line, i) => (
          <span key={line} className="wb-step truncate" style={step(i + 1)}>
            {line}
          </span>
        ))}
      </div>
      <div className="wb-mock-text-sm relative flex flex-col items-center justify-between py-[4%]">
        <span
          className="wb-step rounded-[3px] border-2 border-canvas-shape-stroke bg-surface px-[6%] py-[4%]"
          style={step(5)}
        >
          {boxes[0]}
        </span>
        <span className="wb-step h-[22%] w-[2px] bg-canvas-shape-stroke" style={step(6)} />
        <span
          className="wb-step rotate-45 border-2 border-canvas-shape-stroke bg-sticky-yellow p-[9%]"
          style={step(7)}
        >
          <span className="block -rotate-45">{boxes[1]}</span>
        </span>
      </div>
    </MotionScene>
  );
}

/** Workshop: Timer läuft ab, Stimmen erscheinen. */
export function WorkshopMini({ time, ideas }: { time: string; ideas: [string, string] }) {
  return (
    <MotionScene className={`${frame} flex flex-col gap-[6%] p-[6%]`} cycle="8s">
      <div className="wb-mock-text flex items-center gap-[4%]">
        <span className="font-mono font-semibold tabular-nums">{time}</span>
        <span className="h-[clamp(4px,1.6cqi,8px)] flex-1 overflow-hidden rounded-full bg-surface-muted">
          <span className="wb-shrink block h-full bg-brand" />
        </span>
      </div>
      <div className="wb-mock-text-sm grid flex-1 grid-cols-2 gap-[6%]">
        {ideas.map((idea, i) => (
          <div
            key={idea}
            className="wb-sticky relative flex items-center justify-center rounded-[3px] p-[8%] text-center"
            style={{ ["--sticky" as string]: `var(--color-sticky-${i ? "pink" : "blue"})` }}
          >
            {idea}
            <span className="absolute right-[6%] bottom-[6%] flex gap-[3px]">
              {[0, 1, 2].slice(0, 3 - i).map((v) => (
                <span
                  key={v}
                  className="wb-step size-[clamp(5px,1.8cqi,9px)] rounded-full bg-brand"
                  style={step(v + 2)}
                />
              ))}
            </span>
          </div>
        ))}
      </div>
    </MotionScene>
  );
}

/** Kommentare & Versionen: Pin mit Sprechblase, Versionsliste. */
export function CommentsMini({
  comment,
  versions,
}: {
  comment: string;
  versions: [string, string];
}) {
  return (
    <MotionScene className={frame} cycle="8s">
      <div className="wb-mock-text-sm absolute inset-0">
        <Sticky color="violet" className="left-[8%] top-[18%] aspect-square w-[26%]" />
        <span
          className="wb-step absolute top-[14%] left-[30%] size-[clamp(12px,5cqi,24px)] rounded-full rounded-bl-none border-2 border-surface bg-brand"
          style={step(1)}
        />
        <span
          className="wb-step absolute top-[30%] left-[38%] max-w-[36%] rounded-ui border border-border bg-surface px-[3%] py-[2%] shadow-soft"
          style={step(2)}
        >
          {comment}
        </span>
        <div className="absolute top-[14%] right-[5%] flex w-[24%] flex-col gap-[6px]">
          {versions.map((v, i) => (
            <span
              key={v}
              className="wb-step truncate rounded border border-border bg-surface px-[6%] py-[4%]"
              style={step(i + 3)}
            >
              {v}
            </span>
          ))}
        </div>
      </div>
    </MotionScene>
  );
}

/** wytAI: Anfrage tippt sich ein, Stickies in Gruppen erscheinen. */
export function AiMini({ prompt, items }: { prompt: string; items: [string, string, string] }) {
  const colors = ["yellow", "pink", "blue"] as const;
  return (
    <MotionScene className={frame} cycle="10s">
      <div className="wb-mock-text-sm absolute inset-0">
        <PromptLine text={prompt} className="absolute top-[8%] right-[6%] left-[6%]" />
        {items.map((item, i) => (
          <Sticky
            key={item}
            color={colors[i]}
            className="wb-step top-[42%] aspect-square w-[24%]"
            style={step(5 + i, { left: `${8 + i * 30}%` })}
          >
            {item}
          </Sticky>
        ))}
      </div>
    </MotionScene>
  );
}
