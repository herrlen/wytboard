import { expect, test } from "@playwright/test";
import { drag, openNewBoard, selection, shapes, toPage } from "./helpers/board";

test("Done Sprint 2a: Formen zeichnen, auswählen, transformieren, Undo", async ({ page }) => {
  await openNewBoard(page);
  const canvas = page.getByTestId("board-canvas");
  const box = (await canvas.boundingBox())!;
  const at = (x: number, y: number) => ({ x: box.x + x, y: box.y + y });

  // Rechteck aufziehen – danach ist es ausgewählt und das Auswahlwerkzeug wieder aktiv.
  await page.getByRole("button", { name: "Rechteck" }).click();
  await drag(page, at(200, 150), at(360, 250));
  let all = await shapes(page);
  expect(all).toHaveLength(1);
  const rect = all[0]!;
  expect(rect.type).toBe("rect");
  expect(await selection(page)).toEqual([rect.id]);
  await expect(page.getByRole("button", { name: "Auswählen" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  // Klick ins Leere hebt die Auswahl auf, Klick auf die Form wählt sie aus.
  await page.mouse.click(box.x + box.width - 200, box.y + 120);
  expect(await selection(page)).toEqual([]);
  const center = await toPage(page, rect.x + rect.w / 2, rect.y + rect.h / 2);
  await page.mouse.click(center.x, center.y);
  expect(await selection(page)).toEqual([rect.id]);

  // Verschieben
  await drag(page, center, { x: center.x + 120, y: center.y + 60 });
  const zoom = await page.evaluate(() => window.__wytboard!.getCamera().z);
  let moved = (await shapes(page))[0]!;
  expect(moved.x - rect.x).toBeCloseTo(120 / zoom, 0);
  expect(moved.y - rect.y).toBeCloseTo(60 / zoom, 0);

  // Skalieren über den Griff unten rechts
  const se = await toPage(page, moved.x + moved.w, moved.y + moved.h);
  await drag(page, se, { x: se.x + 40, y: se.y + 40 });
  const resized = (await shapes(page))[0]!;
  expect(resized.w).toBeGreaterThan(moved.w + 30 / zoom);

  // Undo nimmt das Skalieren und dann das Verschieben zurück.
  await page.getByRole("button", { name: "Rückgängig" }).click();
  moved = (await shapes(page))[0]!;
  expect(moved.w).toBeCloseTo(rect.w);
  await page.keyboard.press("ControlOrMeta+z");
  expect((await shapes(page))[0]!.x).toBeCloseTo(rect.x);
  await page.keyboard.press("ControlOrMeta+Shift+z");
  expect((await shapes(page))[0]!.x).toBeCloseTo(moved.x);

  // Ellipse per Tastenkürzel, Linie per Klick-Ziehen, Rahmenauswahl über alles
  await page.keyboard.press("o");
  await drag(page, at(450, 300), at(560, 380));
  await page.keyboard.press("l");
  await drag(page, at(150, 400), at(400, 460));
  all = await shapes(page);
  expect(all.map((s) => s.type)).toEqual(["rect", "ellipse", "connector"]);
  await drag(page, at(100, 60), at(box.width - 60, box.height - 60));
  expect(await selection(page)).toHaveLength(3);

  // Duplizieren und Löschen
  await page.keyboard.press("ControlOrMeta+d");
  expect(await shapes(page)).toHaveLength(6);
  await page.keyboard.press("Delete");
  expect(await shapes(page)).toHaveLength(3);
});

test("Ebenen und Kopieren/Einfügen über die Tastatur", async ({ page }) => {
  await openNewBoard(page);
  const box = (await page.getByTestId("board-canvas").boundingBox())!;
  const at = (x: number, y: number) => ({ x: box.x + x, y: box.y + y });

  await page.keyboard.press("r");
  await drag(page, at(200, 200), at(320, 300));
  await page.keyboard.press("r");
  await drag(page, at(260, 240), at(380, 340));
  const [a, b] = await shapes(page);

  // Die untere Form (a) ist nicht ausgewählt; Auswahl liegt auf b → nach hinten
  await page.keyboard.press("ControlOrMeta+[");
  expect((await shapes(page)).map((s) => s.id)).toEqual([b!.id, a!.id]);

  await page.keyboard.press("ControlOrMeta+c");
  await page.keyboard.press("ControlOrMeta+v");
  expect(await shapes(page)).toHaveLength(3);
});
