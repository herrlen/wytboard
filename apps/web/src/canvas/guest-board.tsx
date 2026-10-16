"use client";

import { useEffect, useState } from "react";
import type { ShareLinkRole } from "@wytboard/shared";
import { ui } from "@/components/ui";
import { LocaleSwitch } from "@/components/locale-switch";
import { useLocale, useT } from "@/i18n/client";
import { BoardScreen } from "./board-screen";

/** Nur im Browser (DSGVO: kein Gastname in der Datenbank) */
const NAME_KEY = "wytboard.guestName";
const ID_KEY = "wytboard.guestId";

interface Props {
  token: string;
  boardId: string;
  title: string;
  role: ShareLinkRole;
  syncUrl: string;
  testHook?: boolean;
}

function storedGuest(): { id: string; name: string } {
  try {
    let id = localStorage.getItem(ID_KEY);
    if (!id || !/^[a-z0-9]{8,32}$/.test(id)) {
      id = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
      localStorage.setItem(ID_KEY, id);
    }
    return { id, name: localStorage.getItem(NAME_KEY) ?? "" };
  } catch {
    return { id: crypto.randomUUID().replace(/-/g, "").slice(0, 16), name: "" };
  }
}

/** Gast über Share-Link: Name abfragen, Share-Cookie setzen, dann das Board öffnen. */
export function GuestBoard({ token, boardId, title, role, syncUrl, testHook }: Props) {
  const t = useT();
  const locale = useLocale();
  const [guest, setGuest] = useState<{ id: string; name: string } | null>(null);
  const [name, setName] = useState("");
  const [ready, setReady] = useState(false);
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    const stored = storedGuest();
    // Cookie für Bilder und das erste Laden; der Link wird dabei serverseitig geprüft
    void fetch("/api/share/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    }).then((res) => {
      if (!res.ok) return setInvalid(true);
      setName(stored.name);
      setReady(true);
      if (stored.name) setGuest(stored);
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
          if (!trimmed || !ready) return;
          const { id } = storedGuest();
          try {
            localStorage.setItem(NAME_KEY, trimmed);
          } catch {
            // Ohne Speicher geht es trotzdem – nur ohne Wiedererkennung
          }
          setGuest({ id, name: trimmed });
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
