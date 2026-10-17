import { z } from "zod";

/*
 * Im Browser ohne JIT: Zod prüft sonst per `new Function`, ob eval erlaubt ist – unter der CSP
 * ohne 'unsafe-eval' meldet der Browser das als Verstoß, obwohl Zod den Fehler abfängt. Muss vor
 * allen Schemas laufen (Zod entscheidet beim Anlegen eines Objekt-Schemas), deshalb als erster
 * Import in index.ts. Auf dem Server bleibt der schnellere JIT-Weg.
 */
if ("window" in globalThis) z.config({ jitless: true });
