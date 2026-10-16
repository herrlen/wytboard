import { getLocale, getT } from "@/i18n/server";
import { LocaleSwitch } from "./locale-switch";

/** Sprachumschalter oben rechts für Seiten ohne Kopfzeile (Anmelden, Einladung, Onboarding). */
export async function LocaleCorner() {
  const t = await getT();
  return (
    <div className="absolute top-4 right-4">
      <LocaleSwitch locale={await getLocale()} label={t("locale.label")} />
    </div>
  );
}
