"use client";

import { TECH_LIMITS } from "@wytboard/shared";
import { TEMPLATE_CATEGORIES, TEMPLATES, type TemplateCategory } from "@wytboard/templates";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { TemplatePreview } from "@/canvas/template-preview";
import { ui } from "@/components/ui";
import { useLocale, useT } from "@/i18n/client";
import { templateText } from "@/lib/template-text";
import { createBoardAction, deleteTemplateAction } from "./actions";

interface Props {
  workspaceId: string;
  back: string;
  folderId?: string;
  /** Eigene Vorlagen des Workspaces */
  own: { id: string; title: string; thumbnailUrl: string | null }[];
  /** Startvorlage, die beim Öffnen vorausgewählt ist (Picker öffnet dann direkt) */
  initialTemplate?: string | undefined;
}

type Choice = { kind: "empty" } | { kind: "starter"; slug: string } | { kind: "own"; id: string };

const subscribeNoop = () => () => {};

/**
 * „+ Neues Board“: Titel plus Auswahl leer / Startvorlage / eigene Vorlage. Ohne JavaScript
 * bleibt es ein einfaches Formular für ein leeres Board.
 */
export function NewBoard({ workspaceId, back, folderId, own, initialTemplate }: Props) {
  const t = useT();
  const locale = useLocale();
  const templates = TEMPLATES.map(templateText(locale));
  const initial = initialTemplate
    ? templates.find((tpl) => tpl.slug === initialTemplate)
    : undefined;
  // Erst nach der Hydrierung öffnet der Knopf den Dialog – vorher schickt er das Formular ab
  const hydrated = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
  // Mit vorausgewählter Vorlage öffnet der Picker direkt
  const [open, setOpen] = useState(initial !== undefined);
  const [title, setTitle] = useState(initial?.name ?? "");
  const [titleTouched, setTitleTouched] = useState(false);
  const [choice, setChoice] = useState<Choice>(
    initial ? { kind: "starter", slug: initial.slug } : { kind: "empty" },
  );
  const [category, setCategory] = useState<TemplateCategory | "all">("all");
  const [query, setQuery] = useState("");
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const pick = (next: Choice, name?: string) => {
    setChoice(next);
    if (!titleTouched) setTitle(name ?? "");
  };

  const q = query.trim().toLowerCase();
  const starters = templates.filter(
    (tpl) =>
      (category === "all" || tpl.category === category) &&
      (!q || `${tpl.name} ${tpl.description}`.toLowerCase().includes(q)),
  );
  const ownShown = own.filter((o) => !q || o.title.toLowerCase().includes(q));
  const tile = (selected: boolean) =>
    `flex w-full flex-col overflow-hidden rounded-ui border text-left text-sm hover:border-brand ${
      selected ? "border-brand ring-2 ring-brand" : "border-border"
    }`;

  const hidden = (
    <>
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <input type="hidden" name="back" value={back} />
      {folderId ? <input type="hidden" name="folderId" value={folderId} /> : null}
    </>
  );

  return (
    <>
      <form action={createBoardAction} className="flex flex-wrap gap-2">
        {hidden}
        <input
          name="title"
          required
          maxLength={TECH_LIMITS.boardTitleMaxLength}
          placeholder={t("dashboard.newBoardPlaceholder")}
          aria-label={t("dashboard.newBoard")}
          className={`max-w-sm ${ui.input}`}
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            setTitleTouched(true);
          }}
        />
        <button
          type={hydrated ? "button" : "submit"}
          className={ui.button}
          onClick={hydrated ? () => setOpen(true) : undefined}
        >
          + {t("dashboard.newBoard")}
        </button>
      </form>

      <dialog
        ref={dialogRef}
        aria-labelledby="new-board-title"
        className={`${ui.card} m-auto w-[min(64rem,calc(100vw-2rem))] p-0 text-text backdrop:bg-overlay`}
        onClose={() => setOpen(false)}
      >
        {open && (
          <form action={createBoardAction} className="flex max-h-[85vh] flex-col">
            {hidden}
            {choice.kind === "starter" && (
              <input type="hidden" name="template" value={choice.slug} />
            )}
            {choice.kind === "own" && <input type="hidden" name="templateId" value={choice.id} />}
            <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
              <h2 id="new-board-title" className="mr-auto text-lg font-semibold">
                {t("templates.title")}
              </h2>
              <button type="button" className={ui.buttonGhost} onClick={() => setOpen(false)}>
                {t("templates.cancel")}
              </button>
            </div>
            <div className="flex flex-wrap gap-2 border-b border-border px-4 py-3">
              <button
                type="button"
                className={ui.buttonGhost}
                aria-pressed={category === "all"}
                onClick={() => setCategory("all")}
              >
                {t("templates.categories.all")}
              </button>
              {TEMPLATE_CATEGORIES.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`${ui.buttonGhost} aria-pressed:bg-surface-muted aria-pressed:text-text`}
                  aria-pressed={category === c}
                  onClick={() => setCategory(c)}
                >
                  {t(`templates.categories.${c}`)}
                </button>
              ))}
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("templates.search")}
                aria-label={t("templates.search")}
                className={`ml-auto max-w-56 ${ui.input} py-1`}
              />
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                {category === "all" && !q && (
                  <li>
                    <button
                      type="button"
                      className={tile(choice.kind === "empty")}
                      aria-pressed={choice.kind === "empty"}
                      onClick={() => pick({ kind: "empty" })}
                    >
                      <span className="flex aspect-[8/5] items-center justify-center bg-surface text-3xl text-text-muted">
                        +
                      </span>
                      <span className="p-2 font-medium">{t("templates.empty")}</span>
                    </button>
                  </li>
                )}
                {starters.map((tpl) => {
                  const selected = choice.kind === "starter" && choice.slug === tpl.slug;
                  return (
                    <li key={tpl.slug}>
                      <button
                        type="button"
                        className={tile(selected)}
                        aria-pressed={selected}
                        data-template={tpl.slug}
                        onClick={() => pick({ kind: "starter", slug: tpl.slug }, tpl.name)}
                      >
                        <TemplatePreview
                          slug={tpl.slug}
                          width={240}
                          height={150}
                          className="aspect-[8/5] h-auto w-full"
                        />
                        <span className="px-2 pt-2 font-medium">{tpl.name}</span>
                        <span className="px-2 pb-2 text-xs text-text-muted">{tpl.description}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {starters.length === 0 && ownShown.length === 0 && (
                <p className="py-8 text-center text-text-muted">{t("templates.none")}</p>
              )}

              {category === "all" && ownShown.length > 0 && (
                <section className="mt-6">
                  <h3 className="mb-3 font-medium">{t("templates.own")}</h3>
                  <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                    {ownShown.map((o) => {
                      const selected = choice.kind === "own" && choice.id === o.id;
                      return (
                        <li key={o.id} className="relative">
                          <button
                            type="button"
                            className={tile(selected)}
                            aria-pressed={selected}
                            data-own-template={o.title}
                            onClick={() => pick({ kind: "own", id: o.id }, o.title)}
                          >
                            {o.thumbnailUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element -- eigenes, privates Vorschaubild
                              <img
                                src={o.thumbnailUrl}
                                alt=""
                                className="aspect-[8/5] w-full bg-surface object-cover"
                              />
                            ) : (
                              <span className="aspect-[8/5] w-full bg-surface" />
                            )}
                            <span className="p-2 font-medium">{o.title}</span>
                          </button>
                          <button
                            type="submit"
                            form={`delete-template-${o.id}`}
                            className={`${ui.buttonGhost} absolute top-1 right-1 bg-surface-raised`}
                            aria-label={t("templates.delete", { name: o.title })}
                            title={t("templates.delete", { name: o.title })}
                          >
                            ×
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 border-t border-border p-4">
              <input
                name="title"
                required
                maxLength={TECH_LIMITS.boardTitleMaxLength}
                placeholder={t("dashboard.newBoardPlaceholder")}
                aria-label={t("templates.boardTitle")}
                className={`max-w-sm ${ui.input}`}
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setTitleTouched(true);
                }}
              />
              <button type="submit" className={`${ui.button} ml-auto`}>
                {t("templates.create")}
              </button>
            </div>
          </form>
        )}
      </dialog>

      {own.map((o) => (
        <form key={o.id} id={`delete-template-${o.id}`} action={deleteTemplateAction} hidden>
          {hidden}
          <input type="hidden" name="templateId" value={o.id} />
        </form>
      ))}
    </>
  );
}
