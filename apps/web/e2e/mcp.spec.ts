import { createHash, randomBytes } from "node:crypto";
import {
  expect,
  request as playwrightRequest,
  test,
  type APIRequestContext,
  type Browser,
  type Page,
} from "@playwright/test";
import { APP_URL, MARKETING_URL } from "../playwright.config";
import { INVITE_LINK, linkFromMail, signIn, signInWithPassword, uniqueEmail } from "./helpers/auth";
import { createBoard, shapes, waitForEditor } from "./helpers/board";

/*
 * MCP-Server (ADR-008): API-Token anlegen → Werkzeuge über HTTP → Sticky erscheint live im
 * offenen Board → Widerruf → 401. Dazu der Connector-Weg von claude.ai: Discovery, dynamische
 * Registrierung, Anmeldung, Zustimmung mit Host-Anzeige, PKCE, Token, MCP-Aufruf, Trennen.
 */

const CALLBACK = "https://claude.ai/api/mcp/auth_callback";
const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/**
 * HTTP-Client wie ein MCP-Client außerhalb des Browsers. Node löst *.localhost nicht auf – also
 * an localhost mit dem Host der App-Domain (darauf routet src/proxy.ts).
 */
async function api(): Promise<APIRequestContext> {
  return playwrightRequest.newContext({
    baseURL: MARKETING_URL,
    extraHTTPHeaders: { host: new URL(APP_URL).host },
  });
}

let rpcId = 0;
function rpc(ctx: APIRequestContext, token: string | null, method: string, params: unknown = {}) {
  return ctx.post("/mcp", {
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    data: { jsonrpc: "2.0", id: ++rpcId, method, params },
  });
}

async function call(ctx: APIRequestContext, token: string, name: string, args: unknown = {}) {
  const res = await rpc(ctx, token, "tools/call", { name, arguments: args });
  expect(res.status(), await res.text()).toBe(200);
  const body = (await res.json()) as {
    result: {
      isError?: boolean;
      content: { text: string }[];
      structuredContent: Record<string, unknown>;
    };
  };
  expect(body.result.isError, body.result.content[0]?.text).toBeFalsy();
  return body.result;
}

/** Neues Konto mit Workspace; gibt den Workspace-Pfad zurück. */
async function workspaceOwner(page: Page, label: string): Promise<{ email: string; base: string }> {
  const email = uniqueEmail(label);
  await signIn(page, email);
  await page.getByLabel("Name des Workspaces").fill(`MCP ${label} ${run}`);
  await page.getByRole("button", { name: "Workspace anlegen" }).click();
  await expect(page.getByRole("heading", { name: "Alle Boards" })).toBeVisible();
  return { email, base: new URL(page.url()).pathname };
}

async function newPage(browser: Browser) {
  return (await browser.newContext({ reducedMotion: "reduce" })).newPage();
}

test("API-Token: Werkzeuge über HTTP, Sticky erscheint live, Widerruf → 401", async ({
  browser,
}) => {
  const page = await newPage(browser);
  const { base } = await workspaceOwner(page, "token");
  await createBoard(page, "MCP Retro");
  await waitForEditor(page);
  const boardId = new URL(page.url()).pathname.split("/").pop()!;
  await expect(page.locator("[data-connection]")).toHaveAttribute("data-connection", "connected", {
    timeout: 15_000,
  });

  // Token in den Einstellungen „Claude“ anlegen (zweiter Tab, das Board bleibt offen)
  const settings = await page.context().newPage();
  await settings.goto(`${APP_URL}${base}/claude`);
  await expect(settings.getByRole("heading", { name: "Claude (MCP)" })).toBeVisible();
  await settings.getByLabel("Name", { exact: true }).fill("Claude Code E2E");
  await settings.getByRole("button", { name: "Token anlegen" }).click();
  await expect(settings.getByText("Kopiere es jetzt")).toBeVisible();
  const token = await settings.getByLabel("Token", { exact: true }).inputValue();
  expect(token).toMatch(/^wyt_[A-Za-z0-9_-]{43}$/);
  await expect(settings.getByLabel("Befehl für Claude Code")).toHaveValue(
    `claude mcp add --transport http wytboard ${APP_URL}/mcp --header "Authorization: Bearer ${token}"`,
  );

  const ctx = await api();
  // Ohne Token: 401 mit Verweis auf die Metadaten (RFC 9728), kein Index
  const anonymous = await rpc(ctx, null, "tools/list");
  expect(anonymous.status()).toBe(401);
  expect(anonymous.headers()["www-authenticate"]).toContain(
    `resource_metadata="${APP_URL}/.well-known/oauth-protected-resource/mcp"`,
  );
  expect(anonymous.headers()["x-robots-tag"]).toContain("noindex");

  const init = await rpc(ctx, token, "initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "e2e", version: "1" },
  });
  expect(init.status()).toBe(200);
  expect((await init.json()).result.serverInfo.name).toBe("wytboard");
  const list = await rpc(ctx, token, "tools/list");
  const names = ((await list.json()).result.tools as { name: string }[]).map((t) => t.name).sort();
  expect(names).toEqual(
    [
      "add_mindmap",
      "create_board",
      "create_frame",
      "create_sticky",
      "get_board",
      "list_boards",
      "search_boards",
      "summarize_board",
    ].sort(),
  );

  const boards = await call(ctx, token, "list_boards");
  expect(boards.structuredContent.boards).toEqual([
    expect.objectContaining({ id: boardId, title: "MCP Retro", role: "owner" }),
  ]);

  // Schreiben über den Sync-Server: erscheint im offenen Editor ohne Neuladen
  const created = await call(ctx, token, "create_sticky", {
    board_id: boardId,
    stickies: [{ text: "Von Claude", color: "green" }],
  });
  const [stickyId] = created.structuredContent.created_ids as string[];
  await expect
    .poll(async () => (await shapes(page)).find((s) => s.id === stickyId), { timeout: 10_000 })
    .toMatchObject({ type: "sticky", text: "Von Claude", color: "green" });

  await call(ctx, token, "create_frame", {
    board_id: boardId,
    name: "Ideen",
    stickies: [{ text: "Idee A" }],
  });
  await call(ctx, token, "add_mindmap", {
    board_id: boardId,
    root: "Launch",
    branches: [{ text: "Marketing" }],
  });
  const board = await call(ctx, token, "get_board", { board_id: boardId });
  expect(board.structuredContent).toMatchObject({ live: true });
  const summary = await call(ctx, token, "summarize_board", { board_id: boardId });
  expect(summary.content[0]!.text).toContain("## Frame: Ideen");
  expect(summary.content[0]!.text).toContain("Von Claude");
  await expect.poll(async () => (await shapes(page)).length, { timeout: 10_000 }).toBe(5);

  // Suche: Inhalte sind gespeichert, sobald der Sync-Server gespeichert hat (≤ 5 s)
  await expect
    .poll(
      async () =>
        (
          (await call(ctx, token, "search_boards", { query: "Idee A" })).structuredContent
            .results as unknown[]
        ).length,
      { timeout: 15_000 },
    )
    .toBe(1);

  // Neues Board aus der Kanban-Vorlage: gehört dem Workspace, Link öffnet den Editor mit Inhalt
  const newBoard = await call(ctx, token, "create_board", {
    title: "Von Claude",
    template: "kanban",
  });
  const created2 = newBoard.structuredContent as Record<string, string>;
  expect(created2).toMatchObject({ title: "Von Claude", role: "owner", template: "kanban" });
  expect(created2.url).toBe(`${APP_URL}/b/${created2.board_id}`);
  const listed = await call(ctx, token, "list_boards", { query: "Von Claude" });
  expect(listed.structuredContent.boards).toEqual([
    expect.objectContaining({ id: created2.board_id, role: "owner" }),
  ]);
  const opened = await page.context().newPage();
  await opened.goto(created2.url!);
  await waitForEditor(opened);
  await expect.poll(async () => (await shapes(opened)).length).toBeGreaterThan(0);
  await opened.close();
  // Leerer Titel: sauberer Werkzeug-Fehler, kein Board
  const empty = await rpc(ctx, token, "tools/call", {
    name: "create_board",
    arguments: { title: "  " },
  });
  expect(empty.status()).toBe(200);
  expect((await empty.json()).result).toMatchObject({ isError: true });

  // Fremdes Board (anderer Workspace) ist nicht erreichbar
  const foreign = await rpc(ctx, token, "tools/call", {
    name: "get_board",
    arguments: { board_id: "00000000-0000-4000-8000-000000000000" },
  });
  expect((await foreign.json()).result).toMatchObject({ isError: true });

  // Widerrufen → sofort 401
  await settings.reload();
  const revoke = settings.getByRole("button", { name: "Token „Claude Code E2E“ widerrufen" });
  await revoke.click();
  await expect(revoke).toHaveCount(0);
  expect((await rpc(ctx, token, "tools/list")).status()).toBe(401);
  await ctx.dispose();
});

test("Mitglieder ohne Admin-Rechte legen keine Tokens an", async ({ browser }) => {
  const owner = await newPage(browser);
  const { base } = await workspaceOwner(owner, "nichtadmin");
  const member = uniqueEmail("mcp-mitglied");
  const since = new Date(Date.now() - 1000);
  await owner.getByRole("link", { name: "Mitglieder" }).click();
  await owner.getByLabel("E-Mail-Adressen").fill(member);
  await owner.getByRole("button", { name: "Einladen" }).click();
  const invitePath = new URL(await linkFromMail(member, INVITE_LINK, since)).pathname;
  const page = await newPage(browser);
  await signIn(page, member, invitePath);
  await page.getByRole("button", { name: "Workspace beitreten" }).click();
  await expect(page.getByRole("heading", { name: "Alle Boards" })).toBeVisible();
  await page.getByRole("link", { name: "Claude", exact: true }).click();
  await expect(page).toHaveURL(`${APP_URL}${base}/claude`);
  await expect(page.getByText("Tokens legen Owner und Admins des Workspaces an.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Token anlegen" })).toHaveCount(0);
  await expect(page.getByLabel("Adresse des MCP-Servers")).toHaveValue(`${APP_URL}/mcp`);
});

const b64url = (b: Buffer) => b.toString("base64url");

async function discover(ctx: APIRequestContext) {
  const probe = await rpc(ctx, null, "initialize");
  expect(probe.status()).toBe(401);
  const metaUrl = /resource_metadata="([^"]+)"/.exec(
    probe.headers()["www-authenticate"] ?? "",
  )?.[1];
  const resourceMeta = await (await ctx.get(new URL(metaUrl!).pathname)).json();
  expect(resourceMeta.resource).toBe(`${APP_URL}/mcp`);
  const issuer = new URL(resourceMeta.authorization_servers[0]);
  const asMeta = await (
    await ctx.get(`/.well-known/oauth-authorization-server${issuer.pathname}`)
  ).json();
  expect(asMeta.issuer).toBe(resourceMeta.authorization_servers[0]);
  expect(asMeta.code_challenge_methods_supported).toContain("S256");
  return {
    resource: resourceMeta.resource as string,
    as: asMeta as {
      authorization_endpoint: string;
      token_endpoint: string;
      registration_endpoint: string;
    },
  };
}

async function registerClient(
  ctx: APIRequestContext,
  endpoint: string,
  name: string,
  callback: string,
) {
  const res = await ctx.post(new URL(endpoint).pathname, {
    data: {
      client_name: name,
      redirect_uris: [callback],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
  });
  expect(res.status(), await res.text()).toBe(201);
  return (await res.json()).client_id as string;
}

function authorizeUrl(endpoint: string, clientId: string, resource: string, callback: string) {
  const verifier = b64url(randomBytes(32));
  const challenge = b64url(createHash("sha256").update(verifier).digest());
  const url = new URL(endpoint);
  const query = {
    response_type: "code",
    client_id: clientId,
    redirect_uri: callback,
    code_challenge: challenge,
    code_challenge_method: "S256",
    state: "st4te",
    scope: "openid profile email offline_access",
    resource,
  };
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  return { path: url.pathname + url.search, verifier };
}

test("claude.ai-Connector: Anmeldung, Zustimmung, PKCE, MCP-Aufruf, Trennen", async ({
  browser,
}) => {
  const setup = await newPage(browser);
  const { email, base } = await workspaceOwner(setup, "oauth");
  await setup.context().close();

  const page = await newPage(browser);
  const ctx = await api();
  const { resource, as } = await discover(ctx);
  const clientId = await registerClient(ctx, as.registration_endpoint, "Claude", CALLBACK);
  const first = authorizeUrl(as.authorization_endpoint, clientId, resource, CALLBACK);
  const path = first.path;

  // Nicht angemeldet → Anmeldeseite mit Hinweis, danach zurück zur Zustimmung
  await page.goto(`${APP_URL}${path}`);
  await expect(page).toHaveURL(/\/login\?/);
  await expect(page.getByText("Melde dich an, um Claude mit wytboard zu verbinden.")).toBeVisible();
  await page.getByLabel("E-Mail-Adresse").fill(email);
  await page.getByLabel("Passwort", { exact: true }).fill("e2e-Passwort-lang-genug");
  await page.getByRole("button", { name: "Anmelden", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Zugriff erlauben?" })).toBeVisible();
  await expect(
    page.getByText("Claude möchte in deinem Namen auf wytboard zugreifen."),
  ).toBeVisible();
  await expect(page.getByText("claude.ai", { exact: true })).toBeVisible();
  await expect(page.getByText("Das ist eine Adresse von Anthropic (Claude).")).toBeVisible();
  await expect(page.getByText("Nicht verifizierte Anwendung")).toHaveCount(0);

  const redirected = new Promise<URL>((resolve) => {
    void page.route("https://claude.ai/**", async (route) => {
      resolve(new URL(route.request().url()));
      await route.fulfill({ status: 200, body: "ok" });
    });
  });
  await page.getByRole("button", { name: "Erlauben" }).click();
  const back = await redirected;
  expect(back.searchParams.get("state")).toBe("st4te");
  const code = back.searchParams.get("code")!;

  const exchange = (authCode: string, codeVerifier: string) =>
    ctx.post(new URL(as.token_endpoint).pathname, {
      form: {
        grant_type: "authorization_code",
        code: authCode,
        redirect_uri: CALLBACK,
        client_id: clientId,
        code_verifier: codeVerifier,
        resource,
      },
    });
  const tokenRes = await exchange(code, first.verifier);
  expect(tokenRes.status(), await tokenRes.text()).toBe(200);
  const { access_token: accessToken } = (await tokenRes.json()) as { access_token: string };

  // PKCE: Ein neuer Code ohne den passenden Verifier bringt kein Token
  const second = authorizeUrl(as.authorization_endpoint, clientId, resource, CALLBACK);
  const again = new Promise<URL>((resolve) => {
    void page.route("https://claude.ai/**", async (route) => {
      resolve(new URL(route.request().url()));
      await route.fulfill({ status: 200, body: "ok" });
    });
  });
  await page.goto(`${APP_URL}${second.path}`).catch(() => {});
  // Schon zugestimmt: Der Provider leitet direkt weiter – oder fragt erneut
  if (await page.getByRole("button", { name: "Erlauben" }).isVisible()) {
    await page.getByRole("button", { name: "Erlauben" }).click();
  }
  const code2 = (await again).searchParams.get("code")!;
  expect((await exchange(code2, b64url(randomBytes(32)))).status()).toBeGreaterThanOrEqual(400);

  const boards = await call(ctx, accessToken, "list_boards");
  expect(boards.structuredContent).toMatchObject({ total: 0 });

  // Unter „Claude“ sichtbar; Trennen nimmt den Zugang sofort
  await page.goto(`${APP_URL}${base}/claude`);
  const apps = page.getByRole("region", { name: "Deine verbundenen Apps" });
  await expect(apps).toContainText("Claude");
  await apps.getByRole("button", { name: "Claude trennen" }).click();
  await expect(apps).toContainText("Keine App verbunden.");
  expect((await rpc(ctx, accessToken, "tools/list")).status()).toBe(401);
  await ctx.dispose();
});

test("App mit fremder Weiterleitung: Warnung, Erlauben erst nach Bestätigung", async ({
  browser,
}) => {
  const page = await newPage(browser);
  const { email } = await workspaceOwner(page, "phish");
  const ctx = await api();
  const { resource, as } = await discover(ctx);
  const evil = "https://claude.ai.evil.example/callback";
  const clientId = await registerClient(ctx, as.registration_endpoint, "Claude", evil);
  const { path } = authorizeUrl(as.authorization_endpoint, clientId, resource, evil);
  await page.goto(`${APP_URL}${path}`);
  if (new URL(page.url()).pathname === "/login") await signInWithPassword(page, email);
  await expect(page.getByRole("heading", { name: "Zugriff erlauben?" })).toBeVisible();
  await expect(page.getByText("Nicht verifizierte Anwendung")).toBeVisible();
  await expect(page.getByText("claude.ai.evil.example", { exact: true })).toBeVisible();
  const allow = page.getByRole("button", { name: "Trotzdem erlauben" });
  await expect(allow).toBeDisabled();
  await page.getByLabel(/selbst eingerichtet und vertraue ihr/).check();
  await expect(allow).toBeEnabled();
  await ctx.dispose();
});
