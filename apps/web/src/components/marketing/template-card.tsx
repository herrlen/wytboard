import Link from "next/link";
import type { TemplateMeta } from "@wytboard/templates";
import { templateSvg } from "@/lib/template-svg";

/** Vorlagen-Kachel mit serverseitig gezeichneter Vorschau (SVG, folgt hell/dunkel). */
export function TemplateCard({ template }: { template: TemplateMeta }) {
  const svg = templateSvg(template.slug);
  return (
    <Link
      href={`/vorlagen/${template.slug}`}
      className="flex h-full flex-col overflow-hidden rounded-ui border border-border bg-surface hover:border-brand"
    >
      <span
        className="wb-mock block aspect-[16/10] p-3 [&_svg]:size-full"
        dangerouslySetInnerHTML={svg ? { __html: svg } : undefined}
      />
      <span className="flex flex-col gap-1 border-t border-border p-4">
        <span className="font-semibold">{template.name}</span>
        <span className="text-sm text-text-muted">{template.description}</span>
      </span>
    </Link>
  );
}
