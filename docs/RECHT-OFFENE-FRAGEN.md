# Rechtstexte – offene Fragen für die anwaltliche Prüfung

Stand 14.10.2026 (Sprint 7b). Zu prüfen sind `/impressum`, `/datenschutz`, `/agb` und `/avv` auf
wytboard.com. AGB und AVV sind Entwürfe von Claude Code, die Datenschutzerklärung beschreibt den
technischen Stand der Anwendung. Betreiber: Studio Luy UG (haftungsbeschränkt), wie bei
inhouseticket.

## Statistik ohne Einwilligung
- wytboard.com misst Seitenaufrufe mit Matomo (selbst betrieben, mittwald) **ohne Cookies und ohne
  Banner**. Ein Skript läuft im Browser und liest u. a. Bildschirmgröße und Sprache; die IP wird
  im eigenen Proxy gekürzt, bevor sie Matomo erreicht. „Do Not Track“/„Global Privacy Control“
  werden respektiert, Widerspruch per Schalter auf `/datenschutz` (Eintrag im Browser-Speicher).
- **Frage:** Reicht Art. 6 Abs. 1 lit. f DSGVO, oder ist wegen § 25 Abs. 1 TDDDG (Zugriff auf
  Informationen im Endgerät durch das Skript) eine Einwilligung nötig? Falls ja, bauen wir ein
  Einwilligungs-Banner (Statistik lädt erst nach Zustimmung).
- Die Matomo-Instanz teilt sich wytboard mit inhouseticket (gleicher Betreiber). Braucht es dazu
  einen Hinweis?

## KI / Anthropic
- Jeder Workspace hinterlegt seinen **eigenen** Anthropic-API-Schlüssel; wytboard sendet die
  Anfrage in dessen Namen. Im AVV steht Anthropic deshalb nicht als Unterauftragsverarbeiter,
  sondern als Dienst, den der Kunde selbst beauftragt. **Frage:** Trägt diese Einordnung, oder
  muss Anthropic (USA, Drittlandtransfer) doch als Unterauftragsverarbeiter in Anlage 2?

## AGB
- Ein Text für Unternehmer und Verbraucher. Sinnvoll, oder B2B-only (dann entfallen Widerruf und
  Verbraucher-Kündigungsregeln)?
- § 8: Kündigung verlängerter Verträge für Verbraucher monatlich (§ 309 Nr. 9 BGB) – Formulierung
  ok? Kündigungsbutton (§ 312k BGB) kommt mit dem Billing (Sprint 8).
- § 10: Widerrufsbelehrung und Muster-Formular fehlen noch als eigener Text; Wertersatz bei
  vorzeitigem Beginn – Formulierung ok?
- § 11: Haftungsbegrenzung, insbesondere die Beschränkung auf Vorsatz und grobe Fahrlässigkeit
  im kostenlosen Tarif (Schenkungs-/Leihe-Gedanke) – haltbar?
- § 13: Änderungen per Zustimmungsfiktion – nach BGH-Rechtsprechung (Banken-AGB 2021) noch
  vertretbar, wenn Hauptleistungen und Preise ausgenommen sind?
- Mindestalter 16 Jahre – nötig, sinnvoll?

## AVV
- Abschluss: Der AVV gilt laut Text „sobald der Kunde einen Workspace anlegt“ (über die AGB
  einbezogen). Reicht das, oder braucht es einen Abschluss per Klick mit Zeitstempel (geplant,
  `docs/BACKLOG.md`)?
- Meldefrist bei Datenpannen 48 Stunden – angemessen?
- Anlage 1 (TOMs): Angaben zu mittwald (ISO 27001) bitte mit dem mittwald-AVV abgleichen.
- Backups: Bis Sprint 9 gibt es nur die mittwald-Projektsicherung; zusätzliche
  Datenbanksicherungen sind „vorbereitet“, nicht aktiv.

## Bekannte Lücken zwischen Text und Technik
- Papierkorb: AGB/AVV nennen 30 Tage bis zur endgültigen Löschung; der automatische Löschlauf ist
  programmiert, aber noch nicht eingeplant (kommt mit Sprint 9).
- Konto-Löschung geht derzeit nur per E-Mail-Anfrage.
- Preise und Zahlung (Stripe) kommen mit Sprint 8; AGB § 7 ist dafür vorformuliert.
