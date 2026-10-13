import type { CSSProperties, ReactNode } from "react";
import { t } from "@/i18n";
import { MotionScene } from "./motion-scene";

/** Schritt im Zyklus der Szene (siehe marketing.css, wb-in-N). */
export const step = (n: number, extra?: CSSProperties): CSSProperties =>
  ({ ["--wb-anim" as string]: `wb-in-${n}`, ...extra }) as CSSProperties;

export function Sticky({
  children,
  color = "yellow",
  className = "",
  style,
}: {
  children?: ReactNode;
  color?: "yellow" | "orange" | "pink" | "violet" | "blue" | "green";
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <div
      className={`wb-sticky absolute flex items-center justify-center rounded-[3px] p-[4%] text-center font-medium ${className}`}
      style={{ ["--sticky" as string]: `var(--color-sticky-${color})`, ...style }}
    >
      {children}
    </div>
  );
}

export function Cursor({
  name,
  color,
  className = "",
  style,
}: {
  name: string;
  color: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <div className={`absolute flex items-start ${className}`} style={style}>
      <svg viewBox="0 0 12 18" className="h-[clamp(10px,3cqi,18px)] w-auto" aria-hidden="true">
        <path
          d="M0 0v16l4.5-4h7z"
          style={{ fill: `var(--color-presence-${color})`, stroke: "var(--color-presence-text)" }}
          strokeWidth="1"
        />
      </svg>
      <span
        className="wb-mock-text-sm mt-[1.6cqi] -ml-0.5 rounded px-1.5 py-0.5 font-semibold whitespace-nowrap text-presence-text"
        style={{ background: `var(--color-presence-${color})` }}
      >
        {name}
      </span>
    </div>
  );
}

/** KI-Zeile: Text erscheint Buchstabe für Buchstabe (Endzustand: vollständig). */
export function PromptLine({ text, className = "" }: { text: string; className?: string }) {
  return (
    <div
      className={`wb-mock-text flex items-center gap-[1.5cqi] rounded-full border border-border bg-surface-raised px-[2.5cqi] py-[1.2cqi] shadow-soft ${className}`}
    >
      <svg
        viewBox="0 0 16 16"
        className="size-[clamp(9px,2.4cqi,16px)] shrink-0 text-brand"
        aria-hidden="true"
      >
        <path d="M8 1l1.6 4.4L14 7l-4.4 1.6L8 13l-1.6-4.4L2 7l4.4-1.6z" fill="currentColor" />
      </svg>
      <span className="truncate">
        {[...text].map((ch, i) => (
          <span key={i} className="wb-char" style={{ ["--i" as string]: i } as CSSProperties}>
            {ch}
          </span>
        ))}
      </span>
    </div>
  );
}

/** Browserrahmen mit Adresszeile der echten App-Domain. */
export function BrowserFrame({ address, children }: { address: string; children: ReactNode }) {
  return (
    <div className="overflow-hidden rounded-[14px] border border-border bg-surface-raised shadow-soft">
      <div className="flex items-center gap-3 border-b border-border px-3 py-2">
        <span className="flex gap-1.5" aria-hidden="true">
          <span className="size-2.5 rounded-full bg-presence-1" />
          <span className="size-2.5 rounded-full bg-sticky-yellow" />
          <span className="size-2.5 rounded-full bg-sticky-green" />
        </span>
        <span className="flex-1 truncate rounded-md bg-surface-muted px-3 py-1 text-xs text-text-muted">
          {address}
        </span>
      </div>
      {children}
    </div>
  );
}

/**
 * Hero-Ausschnitt: Stickies erscheinen, zwei Cursor bewegen sich, ein Pfeil verbindet zwei
 * Karten, die KI-Zeile tippt eine Anfrage, drei Phasen-Frames bauen sich auf – Pause – Schleife.
 */
export function HeroBoard() {
  const d = (k: Parameters<typeof t>[0]) => t(k);
  return (
    <BrowserFrame address={d("marketing.home.demo.address")}>
      <MotionScene className="wb-mock relative aspect-[4/3] sm:aspect-[16/10]" cycle="12s">
        <div className="wb-mock-text absolute inset-0">
          <Sticky
            color="yellow"
            className="wb-step left-[6%] top-[8%] aspect-square w-[20%]"
            style={step(1)}
          >
            {d("marketing.home.demo.sticky1")}
          </Sticky>
          <Sticky
            color="pink"
            className="wb-step left-[36%] top-[8%] aspect-square w-[20%]"
            style={step(2)}
          >
            {d("marketing.home.demo.sticky2")}
          </Sticky>
          <Sticky
            color="blue"
            className="wb-step left-[6%] top-[46%] aspect-square w-[20%]"
            style={step(3)}
          >
            {d("marketing.home.demo.sticky3")}
          </Sticky>

          {/* Pfeil zwischen den ersten beiden Stickies */}
          <div
            className="wb-step absolute top-[20.5%] left-[26.5%] h-[2px] w-[9%] origin-left bg-canvas-shape-stroke"
            style={{ ["--wb-anim" as string]: "wb-draw" } as CSSProperties}
          >
            <span className="absolute -top-[4px] -right-[1px] size-0 border-y-[5px] border-l-[8px] border-y-transparent border-l-canvas-shape-stroke" />
          </div>

          {/* Phasen der KI-Roadmap */}
          {(["phase1", "phase2", "phase3"] as const).map((phase, i) => (
            <div
              key={phase}
              className="wb-step absolute top-[48%] flex h-[30%] w-[13%] flex-col gap-[6%] rounded-[3px] border border-border bg-surface p-[1%]"
              style={step(5 + i, { left: `${34 + i * 15}%` })}
            >
              <span className="wb-mock-text-sm font-semibold text-text-muted">
                {d(`marketing.home.demo.${phase}`)}
              </span>
              <span
                className="wb-sticky wb-mock-text-sm flex flex-1 items-center justify-center rounded-[2px] p-[6%] text-center"
                style={{
                  ["--sticky" as string]: `var(--color-sticky-${["green", "orange", "violet"][i]})`,
                }}
              >
                {d(`marketing.home.demo.item${i + 1}` as "marketing.home.demo.item1")}
              </span>
            </div>
          ))}

          <Cursor
            name={d("marketing.home.demo.cursor1")}
            color={3}
            className="wb-cursor-a left-[18%] top-[30%]"
          />
          <Cursor
            name={d("marketing.home.demo.cursor2")}
            color={6}
            className="wb-cursor-b left-[70%] top-[18%]"
          />

          <PromptLine
            text={d("marketing.home.demo.prompt")}
            className="absolute right-[5%] bottom-[5%] left-[5%]"
          />
        </div>
      </MotionScene>
    </BrowserFrame>
  );
}
