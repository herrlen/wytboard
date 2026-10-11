const MAX = 48;

/** Workspace-Name → URL-Slug (a-z, 0-9, Bindestrich). Umlaute werden ausgeschrieben. */
export function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .replaceAll("ä", "ae")
    .replaceAll("ö", "oe")
    .replaceAll("ü", "ue")
    .replaceAll("ß", "ss")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX)
    .replace(/-+$/g, "");
  return base.length >= 3 ? base : `${base || "team"}-ws`.slice(0, MAX);
}

/** Hängt ein Suffix an, ohne die Maximallänge zu überschreiten. */
export function withSuffix(slug: string, suffix: string): string {
  return `${slug.slice(0, MAX - suffix.length - 1).replace(/-+$/g, "")}-${suffix}`;
}
