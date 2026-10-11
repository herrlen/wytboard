import { t } from "@/i18n";

export default function AppLogin() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-surface-muted px-6">
      <section className="w-full max-w-sm rounded-ui border border-border bg-surface-raised p-8 shadow-soft">
        <h1 className="text-2xl font-semibold">{t("app.loginTitle")}</h1>
        <p className="mt-2 text-sm text-text-muted">{t("app.loginHint")}</p>
        <form className="mt-6 flex flex-col gap-3">
          <label className="text-sm font-medium" htmlFor="email">
            {t("app.emailLabel")}
          </label>
          <input
            id="email"
            type="email"
            disabled
            className="rounded-ui border border-border bg-surface px-3 py-2"
          />
          <button
            type="submit"
            disabled
            className="rounded-ui bg-brand px-4 py-2 font-medium text-brand-contrast opacity-60"
          >
            {t("app.submit")}
          </button>
        </form>
      </section>
    </main>
  );
}
