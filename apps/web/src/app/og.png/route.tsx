import { ImageResponse } from "next/og";
import { OG_IMAGE } from "@/lib/seo";
import { OG_PALETTE as c } from "@/lib/og-palette";

/*
 * Vorschaubild für Links in sozialen Netzwerken und Messengern (og:image, twitter:image), 1200 × 630.
 * Beim Build einmal erzeugt; Texte deutsch wie die Website-Vorgabe. Liegt unter /og.png auf jedem
 * Host (der Proxy lässt .png durch).
 */
export const dynamic = "force-static";

function Sticky(props: { color: string; text: string; x: number; y: number; rotate: number }) {
  return (
    <div
      style={{
        position: "absolute",
        left: props.x,
        top: props.y,
        width: 150,
        height: 150,
        padding: 16,
        display: "flex",
        background: props.color,
        borderRadius: 6,
        transform: `rotate(${props.rotate}deg)`,
        boxShadow: "0 4px 10px rgba(0,0,0,0.08)",
        fontSize: 24,
        lineHeight: 1.25,
        color: c.text,
      }}
    >
      {props.text}
    </div>
  );
}

function Cursor(props: { color: string; name: string; x: number; y: number }) {
  return (
    <div
      style={{
        position: "absolute",
        left: props.x,
        top: props.y,
        display: "flex",
        alignItems: "flex-start",
      }}
    >
      <svg width="30" height="30" viewBox="0 0 24 24">
        <path
          d="M4 2 L20 11 L12.5 13 L9 21 Z"
          fill={props.color}
          stroke={c["presence-text"]}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      </svg>
      <div
        style={{
          display: "flex",
          marginTop: 22,
          marginLeft: -4,
          padding: "4px 12px",
          borderRadius: 999,
          background: props.color,
          color: c["presence-text"],
          fontSize: 20,
        }}
      >
        {props.name}
      </div>
    </div>
  );
}

export function GET() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        background: c["surface-muted"],
        padding: 64,
        fontFamily: "sans-serif",
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", width: 520, height: "100%" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div style={{ display: "flex", position: "relative", width: 48, height: 48 }}>
            {(
              [
                ["sticky-yellow", 0, 0, -6],
                ["sticky-pink", 18, 8, 4],
                ["sticky-blue", 8, 18, -2],
              ] as const
            ).map(([color, x, y, r]) => (
              <div
                key={color}
                style={{
                  position: "absolute",
                  left: x,
                  top: y,
                  width: 28,
                  height: 28,
                  borderRadius: 4,
                  background: c[color],
                  transform: `rotate(${r}deg)`,
                }}
              />
            ))}
          </div>
          <div style={{ fontSize: 40, color: c.text, letterSpacing: -1 }}>wytboard</div>
        </div>
        <div
          style={{
            marginTop: 48,
            fontSize: 64,
            lineHeight: 1.08,
            letterSpacing: -2,
            color: c.text,
          }}
        >
          Das Online-Whiteboard für Teams
        </div>
        <div style={{ marginTop: 28, fontSize: 28, lineHeight: 1.35, color: c["text-muted"] }}>
          Gemeinsam und live an Boards arbeiten. Kostenlos starten.
        </div>
        <div
          style={{
            marginTop: "auto",
            display: "flex",
            alignSelf: "flex-start",
            padding: "10px 20px",
            borderRadius: 999,
            border: `2px solid ${c.brand}`,
            color: c.brand,
            fontSize: 24,
          }}
        >
          Made &amp; hosted in Germany
        </div>
      </div>
      <div
        style={{
          position: "relative",
          display: "flex",
          marginLeft: 40,
          flex: 1,
          borderRadius: 16,
          border: `2px solid ${c.border}`,
          background: c["canvas-bg"],
          overflow: "hidden",
        }}
      >
        <Sticky color={c["sticky-yellow"]} text="Ideen sammeln" x={48} y={56} rotate={-4} />
        <Sticky color={c["sticky-pink"]} text="Retro am Freitag" x={236} y={36} rotate={3} />
        <Sticky color={c["sticky-blue"]} text="Roadmap Q1" x={84} y={250} rotate={2} />
        <Sticky color={c["sticky-green"]} text="Kanban: Erledigt" x={290} y={236} rotate={-3} />
        <Cursor color={c["presence-5"]} name="Lena" x={330} y={400} />
        <Cursor color={c["presence-1"]} name="Jonas" x={196} y={196} />
      </div>
    </div>,
    {
      width: OG_IMAGE.width,
      height: OG_IMAGE.height,
      headers: { "Cache-Control": "public, max-age=86400" },
    },
  );
}
