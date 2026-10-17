"use client";

import { useEffect, useState } from "react";
import type { ShareLinkRole } from "@wytboard/shared";
import { ui } from "@/components/ui";
import { LocaleSwitch } from "@/components/locale-switch";
import { useLocale, useT } from "@/i18n/client";
import { BoardScreen } from "./board-screen";

/** Nur im Browser (DSGVO: kein Gastname in der Datenbank) */
const NAME_KEY = "wytboard.guestName";
/** Früher selbst gewählte Gast-Kennung – heute vergibt sie der Server (Cookie), alte Werte weg */
const OLD_ID_KEY = "wytboard.guestId";

interface Props {
  token: string;
  boardId: string;
  title: string;
  role: ShareLinkRole;
  syncUrl: string;
  testHook?: boolean;
}

function storedName(): string {
  try {
    localStorage.removeItem(OLD_ID_KEY);
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

/** Gast über Share-Link: Name abfragen, Share-Cookie setzen, dann das Board öffnen. */
export function GuestBoard({ token, boardId, title, role, syncUrl, testHook }: Props) {
  const t = useT();
  const locale = useLocale();
  const [guest, setGuest] = useState<{ id: string; name: string } | null>(null);
  const [name, setName] = useState("");
  const [guestId, setGuestId] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const ready = guestId !== null;

  useEffect(() => {
    const stored = storedName();
    // Cookies für Bilder und das erste Laden sowie die Gast-Kennung (vom Server signiert); der
    // Link wird dabei serverseitig geprüft
    void fetch("/api/share/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    }).then(async (res) => {
      if (!res.ok) return setInvalid(true);
      const { guestId: id } = (await res.json()) as { guestId: string };
      // Was schon getippt wurde, bleibt stehen (die Antwort kann nach der Eingabe kommen)
      setName((typed) => typed || stored);
      setGuestId(id);
      if (stored) setGuest({ id, name: stored });
    });
  }, [token]);

  if (invalid) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center p-6">
        <p role="alert" className={ui.notice}>
          {t("guest.invalid")}
        </p>
      </main>
    );
  }

  if (guest) {
    return (
      <BoardScreen
        boardId={boardId}
        title={title}
        workspace={null}
        user={{ id: `guest:${guest.id}`, name: guest.name }}
        role={role}
        syncUrl={syncUrl}
        guest={guest}
        testHook={testHook}
      />
    );
  }

  return (
    <main className="relative mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">
      <div className="absolute top-4 right-4">
        <LocaleSwitch locale={locale} label={t("locale.label")} />
      </div>
      <h1 className="text-xl font-semibold">{title}</h1>
      <p className="text-text-muted">{t("guest.intro")}</p>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const trimmed = name.trim().slice(0, 40);
          if (!trimmed || !guestId) return;
          try {
            localStorage.setItem(NAME_KEY, trimmed);
          } catch {
            // Ohne Speicher geht es trotzdem – nur ohne Wiedererkennung
          }
          setGuest({ id: guestId, name: trimmed });
        }}
      >
        <label className={ui.label} htmlFor="guest-name">
          {t("guest.nameLabel")}
        </label>
        <input
          id="guest-name"
          className={ui.input}
          value={name}
          maxLength={40}
          placeholder={t("guest.namePlaceholder")}
          autoComplete="nickname"
          required
          onChange={(e) => setName(e.target.value)}
        />
        <p className="text-xs text-text-muted">{t("guest.privacy")}</p>
        <button type="submit" className={ui.button} disabled={!ready}>
          {t("guest.open")}
        </button>
      </form>
    </main>
  );
}
