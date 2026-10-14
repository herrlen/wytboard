import { tokenValue } from "@/lib/design-tokens";

/** Größe der Open-Graph-Bilder (Empfehlung der Plattformen). */
export const OG_SIZE = { width: 1200, height: 630 };

const STICKIES = [
  { token: "--color-sticky-yellow", text: "Ideen", x: 40, y: 30, rotate: -6 },
  { token: "--color-sticky-pink", text: "Planen", x: 230, y: 70, rotate: 4 },
  { token: "--color-sticky-blue", text: "Machen", x: 90, y: 220, rotate: 3 },
  { token: "--color-sticky-green", text: "Teilen", x: 280, y: 270, rotate: -4 },
] as const;

/**
 * Motiv für Open-Graph-Bilder (gerendert mit next/og, daher Inline-Stile und Flexbox).
 * Farben kommen beim Build aus den Design-Tokens – keine festen Werte (Regel 3).
 */
export function OgCard({
  eyebrow,
  title,
  footer,
}: {
  eyebrow: string;
  title: string;
  footer: string;
}) {
  const text = tokenValue("--color-text");
  const muted = tokenValue("--color-text-muted");
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        background: tokenValue("--color-surface-muted"),
        padding: 72,
        fontFamily: "sans-serif",
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          flex: 1,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div style={{ display: "flex", position: "relative", width: 44, height: 44 }}>
            {(["--color-sticky-yellow", "--color-sticky-pink", "--color-sticky-blue"] as const).map(
              (token, i) => (
                <div
                  key={token}
                  style={{
                    position: "absolute",
                    left: [0, 18, 8][i],
                    top: [0, 8, 18][i],
                    width: 26,
                    height: 26,
                    borderRadius: 4,
                    background: tokenValue(token),
                    transform: `rotate(${[-6, 3, -2][i]}deg)`,
                  }}
                />
              ),
            )}
          </div>
          <div style={{ fontSize: 40, fontWeight: 700, color: text }}>wytboard</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20, maxWidth: 640 }}>
          <div style={{ fontSize: 28, color: tokenValue("--color-brand") }}>{eyebrow}</div>
          <div style={{ fontSize: 60, fontWeight: 700, lineHeight: 1.1, color: text }}>{title}</div>
        </div>
        <div style={{ fontSize: 26, color: muted }}>{footer}</div>
      </div>
      <div style={{ display: "flex", position: "relative", width: 440 }}>
        {STICKIES.map((s) => (
          <div
            key={s.text}
            style={{
              position: "absolute",
              left: s.x,
              top: s.y,
              width: 170,
              height: 170,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: tokenValue(s.token),
              color: tokenValue("--color-canvas-sticky-text"),
              fontSize: 30,
              borderRadius: 6,
              boxShadow: `0 6px 18px ${tokenValue("--color-canvas-sticky-shadow")}`,
              transform: `rotate(${s.rotate}deg)`,
            }}
          >
            {s.text}
          </div>
        ))}
      </div>
    </div>
  );
}
