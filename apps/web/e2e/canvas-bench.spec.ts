import { test } from "@playwright/test";
import { openNewBoard, waitForEditor } from "./helpers/board";

/**
 * Messlatte (ADR-001): 2.000 Objekte bei 60 fps beim Zoomen und Verschieben.
 * Läuft in CI nur als Bericht – CI-Runner sind keine Mittelklasse-Desktops. Freigabe lokal im
 * Browser, siehe docs/CHANGELOG.md (Sprint 2a).
 */
test("Messlatte: 2.000 Formen zoomen und verschieben", async ({ page }) => {
  test.setTimeout(120_000);
  const url = await openNewBoard(page, "Messlatte");
  await page.goto(`${url}?bench=2000`);
  await waitForEditor(page);
  await page.waitForFunction(() => window.__wytboard!.board.store.size === 2000);

  const box = (await page.getByTestId("board-canvas").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);

  await page.evaluate(() => {
    const w = window as unknown as { __bench: { render: number[]; frames: number[] } };
    w.__bench = { render: [], frames: [] };
    window.__wytboard!.onFrame = ({ ms }) => w.__bench.render.push(ms);
    let last = performance.now();
    const tick = (now: number) => {
      w.__bench.frames.push(now - last);
      last = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  const end = Date.now() + 3000;
  let i = 0;
  while (Date.now() < end) {
    const phase = i++ % 40;
    if (phase < 10)
      await page.mouse.wheel(0, -100); // reinzoomen
    else if (phase < 20)
      await page.mouse.wheel(0, 100); // rauszoomen
    else await page.mouse.wheel(phase < 30 ? 37 : -37, phase < 30 ? 23 : -23); // verschieben
    await page.waitForTimeout(16);
  }

  const result = await page.evaluate(() => {
    const w = window as unknown as { __bench: { render: number[]; frames: number[] } };
    const q = (xs: number[], p: number) => {
      const s = [...xs].sort((a, b) => a - b);
      return s[Math.min(s.length - 1, Math.floor(s.length * p))] ?? 0;
    };
    const { render, frames } = w.__bench;
    const median = q(frames.slice(1), 0.5);
    return {
      frames: frames.length,
      fpsMedian: Math.round(1000 / median),
      frameMsP95: Math.round(q(frames.slice(1), 0.95) * 10) / 10,
      renderMsMedian: Math.round(q(render, 0.5) * 100) / 100,
      renderMsP95: Math.round(q(render, 0.95) * 100) / 100,
    };
  });
  const summary = `Messlatte 2.000 Formen: ${JSON.stringify(result)}`;
  console.log(summary);
  test.info().annotations.push({ type: "Messlatte", description: summary });
});
