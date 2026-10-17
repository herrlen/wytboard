import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  customType,
  doublePrecision,
  foreignKey,
  integer,
  index,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { BOARD_ROLES, PLANS, SHARE_LINK_ROLES, WORKSPACE_ROLES } from "@wytboard/shared";
import { user } from "./auth.js";
import { createdAt, updatedAt } from "./columns.js";

/*
 * Mandantentrennung (CLAUDE.md, Regel 1): Jede Tabelle trägt workspace_id. Kinder verweisen über
 * zusammengesetzte Fremdschlüssel (id, workspace_id) – eine Zeile kann nie in einen fremden
 * Workspace zeigen, auch wenn die Anwendung einen Fehler macht.
 */

export const planEnum = pgEnum("plan", PLANS);
export const workspaceRoleEnum = pgEnum("workspace_role", WORKSPACE_ROLES);
export const boardRoleEnum = pgEnum("board_role", BOARD_ROLES);
export const shareLinkRoleEnum = pgEnum("share_link_role", SHARE_LINK_ROLES);

export const workspace = pgTable(
  "workspace",
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    slug: text().notNull().unique(),
    plan: planEnum().notNull().default("free"),
    /** KI nur nach Opt-in eines Admins (DSGVO, KONZEPT §7) */
    aiEnabled: boolean().notNull().default(false),
    /** Anthropic-Schlüssel des Workspaces, verschlüsselt (AES-256-GCM); nie im Klartext */
    aiKeyEncrypted: text(),
    /** Letzte vier Zeichen des Schlüssels zur Anzeige („…abcd“) */
    aiKeyHint: text(),
    /** Nachweis des Opt-ins: wann und von wem zuletzt eingeschaltet */
    aiEnabledAt: timestamp({ withTimezone: true }),
    aiEnabledBy: text().references(() => user.id, { onDelete: "set null" }),
    /**
     * Firmen-Domain („firma.de“): Wer mit einer bestätigten Adresse dieser Domain kommt, darf nach
     * Bestätigung beitreten. Nur von Admins aktiviert, nie Freemail, je Domain ein Workspace.
     */
    domain: text().unique(),
    /**
     * Vom Betreiber gesperrt (ADR-003): Mitglieder sehen nur noch „Workspace gesperrt“, APIs,
     * Sync und Share-Links verweigern. Entsperren (null) stellt alles wieder her.
     */
    lockedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("workspace_slug_format", sql`${t.slug} ~ '^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$'`),
    check("workspace_domain_lowercase", sql`${t.domain} = lower(${t.domain})`),
  ],
);

export const workspaceMember = pgTable(
  "workspace_member",
  {
    workspaceId: uuid()
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: workspaceRoleEnum().notNull().default("member"),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.userId] }), index().on(t.userId)],
);

export const invitation = pgTable(
  "invitation",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    email: text().notNull(),
    role: workspaceRoleEnum().notNull().default("member"),
    tokenHash: text().notNull().unique(),
    invitedBy: text().references(() => user.id, { onDelete: "set null" }),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    acceptedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.workspaceId), index().on(t.email)],
);

export const folder = pgTable(
  "folder",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    parentId: uuid(),
    name: text().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("folder_id_workspace").on(t.id, t.workspaceId),
    foreignKey({
      columns: [t.parentId, t.workspaceId],
      foreignColumns: [t.id, t.workspaceId],
      name: "folder_parent_same_workspace",
    }),
    index().on(t.workspaceId),
  ],
);

export const board = pgTable(
  "board",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    folderId: uuid(),
    title: text().notNull(),
    thumbnailUrl: text(),
    createdBy: text().references(() => user.id, { onDelete: "set null" }),
    isTemplate: boolean().notNull().default(false),
    /** Gesperrt: nur der Board-Owner darf ändern (Sprint 5a, gesetzt vom Sync-Server) */
    locked: boolean().notNull().default(false),
    /** Papierkorb: gesetzt = gelöscht, endgültig nach 30 Tagen (KONZEPT §7) */
    deletedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("board_id_workspace").on(t.id, t.workspaceId),
    foreignKey({
      columns: [t.folderId, t.workspaceId],
      foreignColumns: [folder.id, folder.workspaceId],
      name: "board_folder_same_workspace",
    }),
    index().on(t.workspaceId, t.deletedAt),
  ],
);

export const boardMember = pgTable(
  "board_member",
  {
    boardId: uuid().notNull(),
    workspaceId: uuid().notNull(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: boardRoleEnum().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.boardId, t.userId] }),
    foreignKey({
      columns: [t.boardId, t.workspaceId],
      foreignColumns: [board.id, board.workspaceId],
      name: "board_member_same_workspace",
    }).onDelete("cascade"),
  ],
);

export const boardFavorite = pgTable(
  "board_favorite",
  {
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    boardId: uuid().notNull(),
    workspaceId: uuid().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.boardId] }),
    foreignKey({
      columns: [t.boardId, t.workspaceId],
      foreignColumns: [board.id, board.workspaceId],
      name: "board_favorite_same_workspace",
    }).onDelete("cascade"),
  ],
);

/** Binärdaten (Yjs-Stände). postgres.js liefert Buffer, die Anwendung arbeitet mit Uint8Array. */
const bytea = customType<{ data: Uint8Array; driverData: Buffer }>({
  dataType: () => "bytea",
  toDriver: (value) => Buffer.from(value.buffer, value.byteOffset, value.byteLength),
  fromDriver: (value) => new Uint8Array(value),
});

/** Aktueller Stand eines Boards als Yjs-Update (KONZEPT §4). Versionen folgen später. */
export const boardDocument = pgTable(
  "board_document",
  {
    boardId: uuid().primaryKey(),
    workspaceId: uuid().notNull(),
    state: bytea().notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.boardId, t.workspaceId],
      foreignColumns: [board.id, board.workspaceId],
      name: "board_document_same_workspace",
    }).onDelete("cascade"),
    index().on(t.workspaceId),
  ],
);

/** Hochgeladene Dateien (Bilder). `path` ist relativ zu ASSETS_DIR. */
export const asset = pgTable(
  "asset",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid().notNull(),
    boardId: uuid().notNull(),
    path: text().notNull(),
    mime: text().notNull(),
    size: integer().notNull(),
    uploadedBy: text().references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.boardId, t.workspaceId],
      foreignColumns: [board.id, board.workspaceId],
      name: "asset_same_workspace",
    }).onDelete("cascade"),
    index().on(t.workspaceId, t.boardId),
  ],
);

/** Share-Link zu einem Board (Gäste ohne Account). Gespeichert wird nur der Hash des Tokens. */
export const shareLink = pgTable(
  "share_link",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid().notNull(),
    boardId: uuid().notNull(),
    tokenHash: text().notNull().unique(),
    role: shareLinkRoleEnum().notNull(),
    createdBy: text().references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    revokedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    foreignKey({
      columns: [t.boardId, t.workspaceId],
      foreignColumns: [board.id, board.workspaceId],
      name: "share_link_same_workspace",
    }).onDelete("cascade"),
    index().on(t.workspaceId, t.boardId),
  ],
);

/**
 * Kommentar an einer Stelle oder Form (Sprint 5b). `threadId` null = Beginn eines Threads,
 * sonst Antwort. Mit `shapeId` sind x/y relativ zur linken oberen Ecke der Form, sonst Weltkoordinaten.
 * Autor ist ein Mitglied (`authorId`) oder ein Gast über Share-Link (`guestId` + `guestName`).
 */
export const comment = pgTable(
  "comment",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid().notNull(),
    boardId: uuid().notNull(),
    threadId: uuid(),
    shapeId: text(),
    x: doublePrecision().notNull().default(0),
    y: doublePrecision().notNull().default(0),
    body: text().notNull(),
    authorId: text().references(() => user.id, { onDelete: "set null" }),
    guestId: text(),
    guestName: text(),
    /** Erwähnte Mitglieder (Nutzer-IDs) – für Benachrichtigungen, nie E-Mail-Adressen */
    mentions: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    resolvedAt: timestamp({ withTimezone: true }),
    resolvedBy: text(),
    createdAt: createdAt(),
    editedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    foreignKey({
      columns: [t.boardId, t.workspaceId],
      foreignColumns: [board.id, board.workspaceId],
      name: "comment_same_workspace",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.threadId],
      foreignColumns: [t.id],
      name: "comment_thread",
    }).onDelete("cascade"),
    index().on(t.workspaceId, t.boardId, t.createdAt),
  ],
);

export const BOARD_VERSION_KINDS = ["auto", "manual", "before_restore"] as const;
export type BoardVersionKind = (typeof BOARD_VERSION_KINDS)[number];
export const boardVersionKindEnum = pgEnum("board_version_kind", BOARD_VERSION_KINDS);

/** Gespeicherter Stand eines Boards (Sprint 5b): stündlich automatisch, manuell, vor dem Wiederherstellen. */
export const boardVersion = pgTable(
  "board_version",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid().notNull(),
    boardId: uuid().notNull(),
    state: bytea().notNull(),
    kind: boardVersionKindEnum().notNull(),
    label: text(),
    createdBy: text().references(() => user.id, { onDelete: "set null" }),
    shapeCount: integer().notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.boardId, t.workspaceId],
      foreignColumns: [board.id, board.workspaceId],
      name: "board_version_same_workspace",
    }).onDelete("cascade"),
    index().on(t.workspaceId, t.boardId, t.createdAt),
  ],
);

/** KI-Verbrauch je Workspace und Monat (Sprint 6): Aktionen und Tokens, zur Anzeige. */
export const aiUsage = pgTable(
  "ai_usage",
  {
    workspaceId: uuid()
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    /** "YYYY-MM" (UTC) */
    month: text().notNull(),
    credits: integer().notNull().default(0),
    inputTokens: integer().notNull().default(0),
    outputTokens: integer().notNull().default(0),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.month] }),
    check("ai_usage_month_format", sql`${t.month} ~ '^[0-9]{4}-[0-9]{2}$'`),
  ],
);
