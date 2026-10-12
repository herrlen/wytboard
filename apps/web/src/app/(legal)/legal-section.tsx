/** Abschnitt eines Rechtstexts; Zeilenumbrüche aus messages/de.json bleiben erhalten. */
export function LegalSection({ title, children }: { title: string; children: string }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="whitespace-pre-line text-text-muted">{children}</p>
    </section>
  );
}
