import { describe, expect, it } from "vitest";
import { SvgContext } from "./svg-context.js";

const measure = {
  font: "",
  measureText: (t: string) => ({ width: t.length * 5 }) as TextMetrics,
} as unknown as CanvasRenderingContext2D;

describe("SVG-Kontext", () => {
  it("rechnet Pfade in Ausgabekoordinaten um und schreibt wohlgeformtes SVG", () => {
    const ctx = new SvgContext({ measure, imageHref: () => "data:image/png;base64,AA==" });
    ctx.setTransform(2, 0, 0, 2, -10, -20);
    ctx.fillStyle = "#fff";
    ctx.fillRect(5, 10, 10, 5);
    ctx.strokeStyle = "red";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([2, 1]);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(10, 0);
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "16px Inter";
    ctx.fillText("A & <B>", 1, 2);
    ctx.drawImage({} as CanvasImageSource, 0, 0, 4, 4);
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.arc(0, 0, 5, 0, Math.PI * 2);
    ctx.fill();
    expect(ctx.measureText("abc").width).toBe(15);

    const svg = ctx.toSvg(100, 50);
    expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50"');
    // Rechteck (5,10)-(15,15) → Ausgabe (0,0)-(20,10)
    expect(svg).toContain('d="M0 0L20 0L20 10L0 10Z" fill="#fff"');
    // Linienbreite und Strichmuster folgen dem Zoom
    expect(svg).toContain('stroke-width="3"');
    expect(svg).toContain('stroke-dasharray="4 2"');
    expect(svg).toContain('text-anchor="middle" dominant-baseline="central"');
    expect(svg).toContain(">A &amp; &lt;B&gt;</text>");
    expect(svg).toContain('<image href="data:image/png;base64,AA=="');
    expect(svg).toContain('opacity="0.5"');
    // Kein ungeschütztes & außerhalb von Entitäten
    expect(/&(?!amp;|lt;|gt;|quot;|apos;)/.test(svg)).toBe(false);
  });
});
