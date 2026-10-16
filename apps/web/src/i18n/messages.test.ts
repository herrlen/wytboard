import { describe, expect, it } from "vitest";
import { TEMPLATES } from "@wytboard/templates";
import de from "../../messages/de.json";
import en from "../../messages/en.json";
import { parseLocale, translate, translator } from "./index";

type Tree = { [key: string]: string | Tree };

function leaves(tree: Tree, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    if (typeof value === "string") out.set(`${prefix}${key}`, value);
    else for (const [k, v] of leaves(value, `${prefix}${key}.`)) out.set(k, v);
  }
  return out;
}

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("messages", () => {
  const deLeaves = leaves(de as Tree);
  const enLeaves = leaves(en as Tree);

  it("en.json hat genau die Schlüssel von de.json", () => {
    expect([...enLeaves.keys()].sort()).toEqual([...deLeaves.keys()].sort());
  });

  it("Platzhalter stimmen in beiden Sprachen überein", () => {
    for (const [key, text] of deLeaves) {
      expect({ key, vars: placeholders(enLeaves.get(key) ?? "") }).toEqual({
        key,
        vars: placeholders(text),
      });
    }
  });

  it("kein Text ist leer", () => {
    for (const [key, text] of enLeaves)
      expect({ key, empty: text.trim() === "" }).toEqual({ key, empty: false });
  });

  it("der deutsche Vorlagen-Katalog entspricht @wytboard/templates", () => {
    for (const tpl of TEMPLATES) {
      expect(de.templateCatalog[tpl.slug as keyof typeof de.templateCatalog]).toEqual({
        name: tpl.name,
        description: tpl.description,
      });
    }
    expect(Object.keys(de.templateCatalog).sort()).toEqual(TEMPLATES.map((t) => t.slug).sort());
  });
});

describe("translate", () => {
  it("übersetzt und ersetzt Platzhalter", () => {
    expect(translate("de", "dashboard.boardsUsed", { used: 1, max: 3 })).toBe("1 von 3 Boards");
    expect(translator("en")("dashboard.boardsUsed", { used: 1, max: 3 })).toBe("1 of 3 boards");
  });

  it("fällt bei unbekanntem Cookie-Wert auf Deutsch zurück", () => {
    expect(parseLocale("en")).toBe("en");
    expect(parseLocale("fr")).toBe("de");
    expect(parseLocale(undefined)).toBe("de");
  });
});
