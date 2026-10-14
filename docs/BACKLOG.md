# Backlog

Neue Ideen landen hier, nicht im laufenden Sprint (CLAUDE.md, Regel 9).
Der Backlog nach dem Launch steht in `SPRINTPLAN.md`.

- WebSocket-Langzeitmonitor (mehrere Stunden, Abbrüche zählen) vor dem Lasttest in Sprint 3
- Gemeinsames Tippen im selben Text (Y.Text statt String; heute gewinnt die letzte Änderung)
- Gewinkelte Pfeile (rechtwinklig um Formen herum), Andockpunkte beim Hover zum Herausziehen (Kurven und Beschriftung: Sprint 4b)
- Frames: Inhalt am Rand abschneiden, Frames als Folien/Navigation
- Farben und Strichstärke für Stift, Text und Linien (Palette über die Sticky-Farben hinaus)
- Speicherverbrauch: verwaiste Bilder (Asset ohne Form im Board) regelmäßig aufräumen
- Board-Versionen (Snapshots) aus `board_document` ableiten
- Mehrere Sync-Instanzen: Räume über Redis verteilen (Pub/Sub für Updates und Awareness); heute ein Container
- Share-Links mit Passwort und Ablaufdatum (Team, `passwordLinks`) – mit Sprint 8
- Awareness härten: Name und Farbe serverseitig aus dem Ticket setzen statt vom Client übernehmen
- Stündliche Versionen aus dem Sync-Server (Snapshot beim Speichern) – mit Sprint 5
- Frame-Reihenfolge per Ziehen in der Frame-Liste (für den Präsentationsmodus) – mit Sprint 5
- Vorlagen-Seiten `/vorlagen/[slug]` auf der Marketing-Site (SEO, KONZEPT §6), Vorschau aus `packages/templates`
- Englische Startvorlagen (Inhalte je Sprache), sobald die App englisch wird
- Eigene Vorlagen bearbeiten (heute: speichern, verwenden, löschen) und Vorlagen workspace-übergreifend teilen
- „+“-Griff am Sticky ziehen: Nachbar an beliebiger Stelle mit Pfeil verbunden (wie Miro)
- Frame-Titel in kleinen Vorschaubildern mitskalieren statt fester Bildschirmgröße
- Mindmap: Knoten per Ziehen umhängen (heute springt ein verschobener Ast ins Layout zurück), Ast einklappen, Astfarbe für den ganzen Teilbaum ändern
- Mindmap: Gegenseitiges Neu-Layout bei gleichzeitigem Bearbeiten durch zwei Personen glätten (heute ordnet jeder Client nach eigenen Änderungen neu an)
- Kanban: Karten innerhalb einer Spalte mit Einfügemarke umsortieren, WIP-Limit je Spalte, Spalten per Ziehen umsortieren
- Mermaid: weitere Diagrammtypen (Klassen, Zustände, Gantt, ER), `classDef`/`style`-Farben übernehmen, Schleifen an einem Knoten, Export als Mermaid
- Pfeil-Beschriftung oberhalb der Linie (Sequenzdiagramme) statt mittig darauf
- Voting-Ergebnisse dauerhaft sichern (heute nur im Speicher des Sync-Servers; Neustart setzt Voting und Timer zurück) – z. B. „Ergebnis als Sticky“
- Voting: Ergebnis als CSV exportieren, mehrere Votings hintereinander vergleichen, Punkte offen statt anonym (Einstellung)
- Präsentation: „Alle folgen mir“ erzwingen (heute freiwillig per „Mitschauen“), Folien-Übergänge, Sprechernotizen
- Timer: Musik/Ton auswählen, Timer je Frame
- Board sperren: einzelne Formen/Frames sperren statt des ganzen Boards
- PDF mit auswählbarem Text (Vektor-PDF statt Bildseiten); Export immer im hellen Farbschema
- Kopfzeile wird eng (Frames, Kommentare, Versionen, Workshop, Exportieren, Importieren, Vorlage): Menü „Mehr“ bzw. Werkzeuge gruppieren
- Kommentare: Benachrichtigungs-Einstellungen (Mails abbestellen), Sammel-Mail statt einzelner Mails, Antworten an alle Beteiligten melden, Pin per Ziehen versetzen
- Versionen: Unterschiede zwischen zwei Versionen anzeigen, Versionen benennen nachträglich, nur einen Frame wiederherstellen
- KI: Antwort beim Erzeugen schrittweise aufs Board legen (Teil-Ergebnisse aus dem Stream) statt am Ende
- KI: Rate-Limits und Tageskontingent nach Redis (mehrere Web-Instanzen); einstellbares Monatslimit je Workspace (Schutz des eigenen Anthropic-Kontos)
- KI: weitere Aktionen (Auswahl übersetzen, in Aufgaben umwandeln, Flowchart aus Text-Auswahl), eigene Prompt-Vorlagen je Workspace
- KI: Schlüssel-Verschlüsselung von AUTH_SECRET lösen (eigenes Secret mit Rotation), sobald es einen Weg gibt, neue Variablen sicher auszurollen
- Barrierefreiheit App: Präsenzfarben 1–4, 7, 8 haben mit weißer Schrift zu wenig Kontrast (< 4,5:1) für Namensschilder und Avatare – Textfarbe je Farbe wählen oder Töne abdunkeln
- Papierkorb: Cronjob für `purgeTrash` (endgültig löschen nach `trashRetentionDays`) – AGB/AVV versprechen 30 Tage, die Funktion läuft noch nirgends (mit den Backups in Sprint 9)
- Konto selbst löschen in der App (heute per E-Mail-Anfrage, AGB §9)
- AV-Vertrag als PDF zum Download und Abschluss per Klick mit Zeitstempel je Workspace (KONZEPT §7)
- OG-Bilder: Hausschrift Inter statt Standardschrift von next/og; Vorlagen-Vorschau ins Bild
- Marketing: Einsatzbereich-Unterseiten (Brainstorming, Retro, Workshops) und Englisch (`/en`)
- Datenschutz: Abschnitt Google-Login ergänzen, sobald der OAuth-Client eingerichtet ist

