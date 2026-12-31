// A stand-in for Owlbear Rodeo, so the real pages can be tested without it.
// The room lives here in Node. Each person is a separate browser profile that
// opens a page standing in for the Owlbear tab, with Tac-Net in iframes from
// another address, talking the SDK's own messages.
import { createServer, Server } from "node:http";
import { AddressInfo } from "node:net";
import {
  Browser,
  BrowserContext,
  chromium,
  Frame,
  Page,
} from "playwright-core";
import { preview } from "vite";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;
type Role = "GM" | "PLAYER";

/** Owlbear's documented limit for metadata, used for messages too to be safe. */
const LIMIT = 16_000;
const size = (x: Any) => JSON.stringify(x ?? null).length;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const HOST_PAGE = `<!DOCTYPE html><meta charset="utf-8"><title>Stand-in Owlbear</title>
<style>body{margin:0;background:#7d8796}iframe{border:0;background:#2b2e3b;margin:4px}</style>
<div id="frames"></div><script>
const frames = new Map();
const EXT = decodeURIComponent(location.hash.slice(1));
function add(name, url, width, height) {
  remove(name);
  const f = document.createElement("iframe");
  const ref = name + "-" + Math.random();
  const u = new URL(url, EXT);
  u.searchParams.set("obrref", btoa(location.origin + " room"));
  f.name = name; f.width = width; f.height = height; f.src = u;
  if (name === "background") f.style.display = "none";
  f.onload = () => f.contentWindow.postMessage({ id: "OBR_READY", data: { ref, userId: window.userId } }, new URL(EXT).origin);
  frames.set(name, { f, ref });
  document.getElementById("frames").append(f);
}
function remove(name) { const x = frames.get(name); if (!x) return false; x.f.remove(); frames.delete(name); return true; }
function emit(id, data) { for (const { f } of frames.values()) f.contentWindow?.postMessage({ id, data }, new URL(EXT).origin); }
addEventListener("message", async (e) => {
  const m = e.data;
  const from = [...frames.values()].find((x) => x.ref === m?.ref);
  if (!from) return;
  const reply = (kind, data) => m.nonce && from.f.contentWindow?.postMessage({ id: m.id + kind + m.nonce, data }, e.origin);
  const d = m.data ?? {};
  try {
    if (m.id === "OBR_POPOVER_OPEN") { add("popover:" + d.id, d.url, d.width, d.height); return reply("_RESPONSE", {}); }
    if (m.id === "OBR_POPOVER_CLOSE") { if (!remove("popover:" + d.id)) throw { name: "NotFound", message: "Popover not open" }; return reply("_RESPONSE", {}); }
    if (/^OBR_POPOVER_SET_(WIDTH|HEIGHT)$/.test(m.id)) {
      const x = frames.get("popover:" + d.id); if (!x) throw { name: "NotFound", message: "Popover not open" };
      if (d.width) x.f.width = d.width; if (d.height) x.f.height = d.height; return reply("_RESPONSE", {});
    }
    const r = await window.obr(m.id, d);
    if (r.error) return reply("_ERROR", { name: "Error", message: r.error });
    reply("_RESPONSE", r.data);
  } catch (error) { reply("_ERROR", error); }
});
</script>`;

const PATIENCE = process.env.CI ? 20_000 : 5000;

export class Person {
  notices: { message: string; variant?: string }[] = [];
  errors: string[] = [];
  selection: string[] = [];
  local = new Map<string, Any>();
  constructor(
    readonly room: Room,
    readonly name: string,
    public role: Role,
    readonly context: BrowserContext,
    readonly page: Page,
  ) {}
  get id() {
    return `user-${this.name}`;
  }
  me() {
    return {
      id: this.id,
      connectionId: `c-${this.name}`,
      name: this.name,
      role: this.role,
      color: "#ffffff",
      selection: this.selection,
      metadata: {},
      syncView: false,
    };
  }
  emit(id: string, data: Any) {
    return this.page
      .evaluate(([i, d]) => (window as Any).emit(i, d), [id, data] as const)
      .catch(() => {});
  }
  /** Open one of Tac-Net's pages the way Owlbear would. */
  async open(name: "panel" | "menu"): Promise<Frame> {
    const path = `${this.room.base}${name}.html`;
    const width = name === "panel" ? 340 : 250;
    await this.page.evaluate(([n, p, w]) => (window as Any).add(n, p, w, 560), [
      name,
      path,
      width,
    ] as const);
    const frame = await this.frame(name);
    // The panel starts over once it hears that a scene is open.
    if (name === "panel" && this.room.ready)
      await frame.getByText("still to act").waitFor();
    return frame;
  }
  async close(name: string) {
    await this.page.evaluate((n) => (window as Any).remove(n), name);
  }
  async frame(name: string): Promise<Frame> {
    for (const end = Date.now() + PATIENCE; Date.now() < end;) {
      const f = this.page.frame({ name });
      if (
        f &&
        (await f
          .locator(".app")
          .count()
          .catch(() => 0))
      )
        return f;
      await wait(50);
    }
    throw new Error(
      `${this.name}: ${name} did not open. ${this.errors.join("\n")}`,
    );
  }
  sheet = () => this.frame("popover:com.tac-net/sheet");
  async select(...ids: string[]) {
    this.selection = ids;
    await this.emit("OBR_PLAYER_EVENT_CHANGE", { player: this.me() });
  }
  /** Select a token and open its Tac-Net menu. */
  async menu(id: string) {
    await this.select(id);
    return this.open("menu");
  }
  /** The words drawn on a token on this person's map. */
  labels = (id: string): string[] =>
    [...this.local.values()]
      .filter((i) => i.attachedTo === id && i.type === "TEXT")
      .map((i) => i.text.plainText);
}

export class Room {
  items = new Map<string, Any>();
  scene: Any = {};
  meta: Any = {};
  ready = true;
  people: Person[] = [];
  /** Every message sent between people. */
  sent: { from: string; channel: string; data: Any }[] = [];
  base = "/";
  private constructor(
    private browser: Browser,
    private host: Server,
    private site: { close(): Promise<void> },
    readonly url: string,
  ) {}

  /** Uses the built site, so run a build first. These are the exact files that go live. */
  static async start(): Promise<Room> {
    const host = createServer((_, res) => {
      res.setHeader("content-type", "text/html");
      res.end(HOST_PAGE);
    });
    await new Promise<void>((r) => host.listen(0, "127.0.0.1", r));
    const site = await preview({
      preview: { port: 0, host: "127.0.0.1" },
      logLevel: "error",
    });
    const url = site.resolvedUrls!.local[0];
    const browser = await chromium.launch({
      channel: process.env.TACNET_BROWSER ?? "chrome",
    });
    const room = new Room(browser, host, site, url);
    room.base = new URL(url).pathname;
    return room;
  }
  async stop() {
    await this.browser.close();
    await this.site.close();
    this.host.close();
  }
  /** Start again with an empty room. */
  async clear() {
    for (const p of this.people) await p.context.close();
    this.people = [];
    this.items.clear();
    this.scene = {};
    this.meta = {};
    this.sent = [];
    this.ready = true;
  }

  async join(name: string, role: Role): Promise<Person> {
    const context = await this.browser.newContext({
      viewport: { width: 1280, height: 900 },
    });
    // Portraits are on the internet, and tests should not depend on it.
    await context.route(/^https:/, (r) => r.abort());
    // A missing button should fail the test quickly, but not on a slow computer.
    context.setDefaultTimeout(PATIENCE);
    // Loading a page can take longer when several browsers start at once.
    context.setDefaultNavigationTimeout(20000);
    const page = await context.newPage();
    const p = new Person(this, name, role, context, page);
    context.on("page", (x) =>
      x.on("pageerror", (e) => p.errors.push(String(e))),
    );
    page.on("pageerror", (e) => p.errors.push(String(e)));
    page.on("console", (m) => {
      if (m.type() === "error" && !/Failed to load resource/.test(m.text()))
        p.errors.push(m.text());
    });
    await page.exposeFunction("obr", async (id: string, data: Any) => {
      try {
        return { data: (await this.handle(p, id, data)) ?? {} };
      } catch (e) {
        return { error: e instanceof Error ? e.message : String(e) };
      }
    });
    const { port } = this.host.address() as AddressInfo;
    await page.goto(
      `http://localhost:${port}/#${encodeURIComponent(this.url)}`,
    );
    this.people.push(p);
    await this.background(p);
    return p;
  }
  /** Start (or restart, like refreshing the tab) Tac-Net's background page. */
  async background(p: Person) {
    p.local.clear();
    await p.page.evaluate(
      ([u, url]) => {
        (window as Any).userId = u;
        (window as Any).add("background", url, 1, 1);
      },
      [p.id, `${this.base}background.html`] as const,
    );
    await wait(300);
  }

  token(id: string, more: Any = {}) {
    this.items.set(id, {
      id,
      type: "IMAGE",
      layer: "CHARACTER",
      name: id,
      visible: true,
      locked: false,
      position: { x: 0, y: 0 },
      rotation: 0,
      scale: { x: 1, y: 1 },
      metadata: {},
      zIndex: 0,
      createdUserId: "x",
      lastModified: "",
      lastModifiedUserId: "x",
      image: {
        width: 150,
        height: 150,
        mime: "image/png",
        url: "https://example.com/a.png",
      },
      grid: { dpi: 150, offset: { x: 75, y: 75 } },
      ...more,
    });
    return this.tell("OBR_SCENE_ITEMS_EVENT_CHANGE", {
      items: [...this.items.values()],
    });
  }
  unit = (id: string): Any => this.items.get(id)?.metadata["com.tac-net/unit"];
  /** Everyone moves to another scene. */
  async newScene(items: Any[] = []) {
    this.ready = false;
    await this.tell("OBR_SCENE_EVENT_READY_CHANGE", { ready: false });
    this.items = new Map(items.map((i) => [i.id, i]));
    this.scene = {};
    for (const p of this.people) p.local.clear();
    this.ready = true;
    await this.tell("OBR_SCENE_EVENT_READY_CHANGE", { ready: true });
  }
  private async tell(id: string, data: Any) {
    await Promise.all(this.people.map((p) => p.emit(id, data)));
  }

  private async handle(p: Person, id: string, d: Any): Promise<Any> {
    const merge = (into: Any, update: Any, what: string) => {
      const next = { ...into };
      for (const [k, v] of Object.entries(update)) {
        if (v === undefined) delete next[k];
        else next[k] = v;
      }
      if (what === "Room" && size(next) > LIMIT)
        throw new Error(`${what} metadata is too large`);
      return next;
    };
    const needScene = () => {
      if (!this.ready) throw new Error("No scene found");
    };
    switch (id) {
      case "OBR_PLAYER_GET_ROLE":
        return { role: p.role };
      case "OBR_PLAYER_GET_NAME":
        return { name: p.name };
      case "OBR_PLAYER_GET_ID":
        return { id: p.id };
      case "OBR_PLAYER_GET_CONNECTION_ID":
        return { connectionId: `c-${p.name}` };
      case "OBR_PLAYER_GET_SELECTION":
        return { selection: p.selection };
      case "OBR_PLAYER_SELECT":
        return void (await p.select(...d.items));
      case "OBR_THEME_GET_THEME":
        return { theme: { mode: "DARK" } };
      case "OBR_VIEWPORT_GET_WIDTH":
        return { width: 1280 };
      case "OBR_VIEWPORT_GET_HEIGHT":
        return { height: 900 };
      case "OBR_SCENE_IS_READY":
        return { ready: this.ready };
      case "OBR_SCENE_GRID_GET_DPI":
        needScene();
        return { dpi: 150 };
      case "OBR_ROOM_GET_METADATA":
        return { metadata: this.meta };
      case "OBR_ROOM_SET_METADATA":
        this.meta = merge(this.meta, d.update, "Room");
        return void this.tell("OBR_ROOM_METADATA_EVENT_CHANGE", {
          metadata: this.meta,
        });
      case "OBR_SCENE_GET_METADATA":
        needScene();
        return { metadata: this.scene };
      case "OBR_SCENE_SET_METADATA":
        needScene();
        this.scene = merge(this.scene, d.update, "Scene");
        return void this.tell("OBR_SCENE_METADATA_EVENT_CHANGE", {
          metadata: this.scene,
        });
      case "OBR_SCENE_ITEMS_GET_ALL_ITEMS":
        needScene();
        return { items: [...this.items.values()] };
      case "OBR_SCENE_ITEMS_GET_ITEMS":
        needScene();
        return {
          items: d.ids.map((i: string) => this.items.get(i)).filter(Boolean),
        };
      case "OBR_SCENE_ITEMS_UPDATE_ITEMS":
        needScene();
        for (const u of d.updates) {
          const old = this.items.get(u.id);
          if (old) this.items.set(u.id, { ...old, ...u });
        }
        return void this.tell("OBR_SCENE_ITEMS_EVENT_CHANGE", {
          items: [...this.items.values()],
        });
      case "OBR_SCENE_LOCAL_ADD_ITEMS":
        for (const i of d.items) p.local.set(i.id, i);
        return;
      case "OBR_SCENE_LOCAL_DELETE_ITEMS":
        for (const i of d.ids) p.local.delete(i);
        return;
      case "OBR_NOTIFICATION_SHOW":
        p.notices.push(d);
        return { id: "n" };
      case "OBR_BROADCAST_SEND_MESSAGE": {
        if (size(d.data) > LIMIT) throw new Error("Message is too large");
        this.sent.push({ from: p.name, channel: d.channel, data: d.data });
        const to = d.options?.destination ?? "REMOTE";
        const event = { data: d.data, connectionId: `c-${p.name}` };
        for (const q of this.people)
          if (to === "ALL" || (to === "LOCAL") === (q === p))
            void q.emit(`OBR_BROADCAST_MESSAGE_${d.channel}`, event);
        return;
      }
    }
    if (/SUBSCRIBE$|^OBR_CONTEXT_MENU_/.test(id)) return;
    throw new Error(`The stand-in does not know ${id}`);
  }
}

/** Try until it holds, because saving and drawing take a moment. */
export async function eventually<T>(
  check: () => T | Promise<T>,
  ms = PATIENCE,
): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    try {
      const r = await check();
      if (r) return r;
      if (Date.now() > end) throw new Error(`Never became true: ${check}`);
    } catch (e) {
      if (Date.now() > end) throw e;
    }
    await wait(40);
  }
}
