import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  customType,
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
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [check("workspace_slug_format", sql`${t.slug} ~ '^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$'`)],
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
