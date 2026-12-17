// Herdr Tracker: a project's beads items beside the agents working on them.
// Reads beads only (every bd call passes --readonly) and stores nothing about tabs: it joins live data on each draw.
import { View, div, svg } from "gpui-kit";
import { InputState, ScrollHandle } from "gpui-base";
import { agents, checking, closeOverlay, exec, focused, hc, home, nextCommand, notify, openOverlay, panes, pickFolder, props, run, setShared, settings as appSettings, shared, spaces, window as appWindow } from "herdr";
import { bdProblem, buildPlan, idleAgent, joinWork, itemIn, listEntries, parseIds, parseItems, parseWorktrees, basename, screenLines, sections, settingsFor, withSettings } from "./model.js";
import { button, colors, column, line, mono, row, segments, small } from "./ui.js";
import { detail } from "./detail.js";
import { filterField, list } from "./list.js";
import { map, newCamera } from "./map.js";
import { confirm, draft, handoff, opener, settings, sheet, WAYS } from "./panels.js";
import { Pulls } from "./pulls.js";
import { wall } from "./wall.js";

const MOD = "herdr-tracker";
const SETTINGS = `${MOD}.settings`;
const ITEMS_MS = 10000; // bd's own reads rewrite its files, so watching the folder would never settle
const SCREENS_MS = 3000;
const PAUSE_MS = 250; // a pause in typing
const FOCUS_MS = 1000; // how long Herdr has to give a board the keyboard
const STARTED_MS = 5000; // how long a new tab has to appear
const SENT_MS = 120000; // how long Build stays off after a press, while the agent makes its worktree
const WIDE = 860; // from here an item opens beside the list, and the filter fits in the header
const VIEWS = [["list", "List"], ["map", "Map"], ["wall", "Wall"]];
const SENT = `${MOD}.sent`; // { "<project> <id>": when Build last started it, for SENT_MS }

// The folder the person is in: the focused pane's, else one from the shown tab, else one from the space.
function here() {
  const space = spaces().find((s) => s.active);
  if (space?.machine) return { remote: true, folder: null };
  const f = focused();
  const tabs = [...(space?.tabs ?? [])].sort((a, b) => b.active - a.active);
  const all = panes();
  return { remote: false, folder: f?.cwd ?? tabs.map((t) => all.find((p) => p.tab === t.id && p.cwd)?.cwd).find(Boolean) ?? null };
}

export default class Tracker extends View {
  init(_props, cx) {
    const p = props() ?? {};
    this.opening = Boolean(p.overlay) && !p.folder;
    this.panel = null; // only in a small window of its own: { kind: "confirm" | "handoff" | "settings", … }
    this.handle = cx.focus_handle();
    this.polling = false;
    this.project = null; // { main }: the first worktree
    this.problem = null; // { kind, text }
    this.items = [];
    this.byId = new Map();
    this.ready = new Set();
    this.worktrees = [];
    this.ahead = new Map();
    this.pulls = this.newPulls();
    this.screens = new Map();
    this.details = new Map(); // id -> { data } or { error }
    this.loaded = false;
    this.loading = false;
    this.view = localStorage.getItem("view") ?? p.view ?? "list";
    this.selected = null;
    this.hover = null;
    this.reading = false; // the item page covers the view
    this.expanded = new Set();
    this.folded = new Set();
    this.camera = newCamera();
    this.scroll = ScrollHandle.new(); // the list's position
    this.revealRow = null; // the row the list scrolls to when it's next drawn
    this.size = null;
    this.filter = ""; // what the list's field says
    this.typing = false; // the field has the keyboard
    this.field = null;
    this.wanted = 0; // when the filter command asked for this board's pane
    this.way = 0;
    if (p.panel) {
      this.project = { main: p.folder };
      this.panel = p.panel === "settings" ? { kind: "settings", draft: draft(this.settings) } : { kind: p.panel, plan: p.plan };
    }
    if (this.opening || this.panel) this.handle.focus();
    if (checking() || this.panel) return;
    cx.spawn(async (cx) => {
      const at = p.folder ? { folder: p.folder } : here();
      if (at.remote) this.problem = { kind: "remote", text: "This space is on another machine. The board only reads projects on this one." };
      else if (!at.folder) this.problem = { kind: "folder", text: "Open the board from a terminal in your project." };
      else await this.find(at.folder);
      cx.notify();
      if (this.opening || !this.project) return;
      await this.refresh(cx);
    });
    if (this.opening) return;
    this.field = InputState.new({ placeholder: "Filter by id or title" });
    this.field.on("change", (_e, cx) => this.setFilter(this.field.value(), cx));
    this.field.on("submit", (_e, cx) => {
      this.key({ key: "enter" }, cx);
      if (this.reading) this.handle.focus(); // the item is open: 1, 2 and 3 work again
    });
    this.field.on("focus", (_e, cx) => this.setTyping(true, cx));
    this.field.on("blur", (_e, cx) => this.setTyping(false, cx));
    cx.timer.every(ITEMS_MS, (cx) => this.shown() && this.refresh(cx));
    cx.timer.every(SCREENS_MS, (cx) => this.shown() && this.view === "wall" && this.readScreens(cx));
    cx.spawn(async (cx) => {
      for (;;) {
        this.command(await nextCommand(), cx);
        cx.notify();
      }
    });
  }

  shown() {
    return this.project && appWindow()?.visible !== false;
  }

  // ---- reading

  async find(folder) {
    try {
      const r = await exec("git", ["worktree", "list", "--porcelain"], { cwd: folder });
      const trees = r.code === 0 ? parseWorktrees(r.stdout) : [];
      this.worktrees = trees.length ? trees : [{ path: folder, branch: null }];
    } catch (_e) {
      this.worktrees = [{ path: folder, branch: null }]; // no git: beads alone still works
    }
    this.project = { main: this.worktrees[0].path };
  }

  async bd(args) {
    let r;
    try {
      r = await exec("bd", ["--readonly", ...args], { cwd: this.project.main });
    } catch (e) {
      throw Object.assign(new Error("bd"), { problem: { kind: "no-bd", text: "Couldn’t run bd. Install beads and make sure bd is on your PATH." } });
    }
    if (r.code !== 0) throw Object.assign(new Error("bd"), { problem: bdProblem(r.stderr || r.stdout) });
    return r.stdout;
  }

  async refresh(cx) {
    if (this.loading) return;
    this.loading = true;
    try {
      // One at a time: bd locks its database, and someone else may be writing.
      const all = await this.bd(["list", "--json", "--all", "-n", "0", "--brief"]);
      const ready = await this.bd(["ready", "--json", "-n", "0"]);
      this.items = parseItems(all);
      this.byId = new Map(this.items.map((i) => [i.id, i]));
      this.ready = parseIds(ready);
      this.problem = null;
      this.loaded = true;
      await this.find(this.project.main);
      await this.countCommits();
    } catch (e) {
      this.problem = e.problem ?? { kind: "error", text: `Couldn’t read the items: ${e.message}` };
    }
    this.loading = false;
    cx.notify();
    if (this.view === "wall") this.readScreens(cx);
    if (this.selected) await this.read(this.selected, cx);
    await this.readPulls(cx);
  }

  async countCommits() {
    const ids = this.items.map((i) => i.id);
    const base = this.worktrees[0].branch;
    const branches = this.worktrees.slice(1).map((w) => w.branch).filter((b) => b && itemIn(b, ids));
    const counts = await Promise.all(branches.map(async (b) => {
      if (!base) return [b, 0];
      const r = await exec("git", ["rev-list", "--count", `refs/heads/${base}..refs/heads/${b}`], { cwd: this.project.main });
      return [b, r.code === 0 ? Number(r.stdout.trim()) || 0 : 0];
    }));
    this.ahead = new Map(counts);
  }

  // No gh, no login or no GitHub remote: no pull requests.
  newPulls() {
    return new Pulls(async (args) => {
      const r = await exec("gh", args, { cwd: this.project.main });
      return r.code === 0 ? r.stdout : null;
    });
  }

  async readPulls(cx) {
    if (!this.settings.github) return void (this.pulls = this.newPulls());
    await this.pulls.read(() => {
      this.join();
      return this.sections.progress;
    }, this.ahead.size > 0);
    cx.notify();
  }

  async read(id, cx) {
    try {
      const [data] = JSON.parse(await this.bd(["show", id, "--json"]));
      this.details.set(id, { data });
    } catch (e) {
      this.details.set(id, { error: e.problem?.text ?? "Couldn’t read this item." });
    }
    cx.notify();
  }

  readScreens(cx) {
    if (this.polling || !this.loaded) return;
    this.polling = true;
    this.join();
    cx.spawn(async (cx) => {
      const terminals = this.sections.progress.map((i) => i.work?.pane?.terminal).filter(Boolean);
      const texts = await Promise.all(terminals.map(async (t) => {
        try {
          const r = await hc(["read", t, "--lines", "0"]);
          return [t, r.code === 0 ? screenLines(r.stdout, 12) : ["This terminal can’t be read."]];
        } catch (_e) {
          return [t, ["This terminal can’t be read."]];
        }
      }));
      this.screens = new Map(texts);
      this.polling = false;
      cx.notify();
    });
  }

  // ---- doing

  tilde(path) {
    const h = home();
    return path === h || path.startsWith(`${h}/`) ? `~${path.slice(h.length)}` : path;
  }

  show(view, cx) {
    this.view = view;
    this.reading = false;
    localStorage.setItem("view", view);
    this.leaveField();
    if (view === "wall") this.readScreens(cx);
    cx.notify();
  }

  open(id, cx) {
    this.selected = id ?? this.selected;
    this.reading = Boolean(id);
    this.camera.reveal = id;
    if (id) cx.spawn((cx) => this.read(id, cx));
    this.leaveField();
    cx.notify();
  }

  // ---- the list's filter

  get wide() {
    return this.size?.width >= WIDE;
  }
  // Whether the list is on screen: in a narrow pane an open item covers it.
  get listed() {
    return this.loaded && this.view === "list" && (this.wide || !this.reading || !this.byId.has(this.selected));
  }

  setTyping(on, cx) {
    this.typing = on;
    cx.notify();
  }

  // Back to the board's own keys once the field isn't drawn. Nothing else would take the keyboard from it.
  leaveField() {
    if (this.typing && !this.listed) this.handle.focus();
  }

  toFilter(cx) {
    if (!this.loaded || this.view !== "list") return;
    this.reading = false;
    this.field.set_selected_range({ start: 0, end: this.field.value().length });
    this.field.focus();
    cx.notify();
  }

  // The filter command can come while a terminal's pane is the focused one, so focus the board's pane too. A board isn't
  // told which pane it's in, so ask for the first on the tab: if Herdr then sends it "focus", it goes back to its field.
  claimFilter(cx) {
    if (!this.loaded || this.view !== "list") return;
    const tab = spaces().find((s) => s.active)?.tabs.find((t) => t.active)?.id;
    const boards = panes().filter((p) => p.mod === MOD && p.tab === tab);
    if (!props()?.overlay && boards.length && !boards.some((p) => p.focused)) {
      this.wanted = Date.now();
      run("pane.focus", { pane: boards[0].pane });
    }
    this.toFilter(cx);
  }

  // Keeps the selection on a row that's showing, so Enter opens what the person sees.
  setFilter(text, cx) {
    if (text === this.filter) return;
    this.filter = text;
    this.join();
    const ids = this.listedIds();
    if (text.trim() && ids.length && !ids.includes(this.selected)) {
      const id = (this.selected = ids[0]);
      // Read it once the typing pauses: bd takes one read at a time.
      if (this.wide) cx.spawn(async (cx) => {
        await cx.sleep(PAUSE_MS);
        if (this.selected === id) await this.read(id, cx);
      });
    }
    this.revealRow = this.selected;
    cx.notify();
  }

  listedIds() {
    return listEntries(this.sections, this.expanded, this.filter).filter((e) => e.kind === "row").map((e) => e.item.id);
  }

  hovering(id, on, cx) {
    if (on) this.hover = id;
    else if (this.hover === id) this.hover = null;
    cx.notify();
  }

  toggle(set, key, cx) {
    if (!set.delete(key)) set.add(key);
    cx.notify();
  }
  expand(key, cx) {
    this.toggle(this.expanded, key, cx);
  }
  fold(id, cx) {
    this.toggle(this.folded, id, cx);
  }

  copy(text, cx) {
    cx.write_to_clipboard(text);
    notify({ title: "Copied", body: text, timeout: 2000 });
  }

  goTo(id) {
    const pane = this.work.get(id)?.pane;
    if (pane) run("pane.focus", { pane: pane.pane });
  }

  build(id, cx) {
    const item = this.byId.get(id);
    if (!item || this.justSent(id)) return;
    const plan = { item: { id, title: item.title }, space: spaces().find((s) => s.active)?.id, ...buildPlan(item, this.settings, this.project.main) };
    if (this.settings.target === "copy") return this.openPanel("handoff", plan);
    if (this.settings.target === "idle") plan.agent = idleAgent({ agents: agents(), panes: panes(), work: this.work, main: this.project.main });
    if (this.settings.confirm) this.openPanel("confirm", plan);
    else this.start(plan, cx);
  }

  // A small window over the board. It can be dragged, and opens next time where it was left.
  openPanel(panel, plan) {
    const kind = panel === "settings" ? "settings" : "build";
    openOverlay({ kind: "window", key: `${MOD}:${kind}`, mod: MOD, width: 480, props: { folder: this.project.main, panel, ...(plan && { plan }) } });
  }

  // Shared, so every board of this project knows, whichever window started it.
  justSent(id) {
    return Date.now() - (shared(SENT)?.[`${this.project.main} ${id}`] ?? 0) < SENT_MS;
  }
  markSent(id, at) {
    const recent = Object.entries(shared(SENT) ?? {}).filter(([, t]) => Date.now() - t < SENT_MS);
    setShared(SENT, { ...Object.fromEntries(recent), [`${this.project.main} ${id}`]: at });
  }

  start(plan, cx) {
    if (this.starting) return;
    this.starting = true;
    this.markSent(plan.item.id, Date.now());
    cx.notify();
    cx.spawn(async (cx) => {
      const reason = plan.agent ? await this.send(plan) : await this.newTab(plan, cx);
      this.starting = false;
      if (reason || !plan.agent) this.markSent(plan.item.id, 0); // a new tab shows on the board by itself
      if (reason && this.panel) this.panel = { kind: "handoff", plan: { ...plan, reason } };
      else if (reason) this.openPanel("handoff", { ...plan, reason });
      else if (this.panel) this.dismiss();
      cx.notify();
    });
  }

  // hc types only if the agent is still idle.
  async send(plan) {
    try {
      const r = await hc(["send", "--if", "idle", "--", plan.agent.address, plan.prompt]);
      if (r.code !== 0) return "That agent is busy now.";
    } catch (_e) {
      return "That agent couldn’t be reached.";
    }
    notify({ title: `${plan.item.id} sent`, body: "To the idle agent in this project.", action: { name: "agent.focus", args: { terminal: plan.agent.address } } });
    return null;
  }

  async newTab(plan, cx) {
    const space = spaces().find((s) => s.id === plan.space);
    if (!space) return "The space this was for is closed.";
    const before = new Set(space.tabs.map((t) => t.id));
    run("tab.new", { name: plan.name, space: space.id, folder: plan.folder, argv: plan.argv, focus: false });
    for (let waited = 0; waited < STARTED_MS; waited += 250) {
      await cx.sleep(250);
      const tab = spaces().find((s) => s.id === space.id)?.tabs.find((t) => !before.has(t.id) && t.name === plan.name);
      if (!tab) continue;
      notify({ title: `${plan.item.id} opened in a new tab`, body: "It runs in the background. Click to go there.", action: { name: "tab.select", args: { id: tab.id } } });
      return null;
    }
    return "Herdr didn’t open a tab.";
  }

  saveSettings(raw) {
    setShared(SETTINGS, withSettings(shared(SETTINGS), this.project.main, raw));
    this.dismiss();
  }

  dismiss() {
    closeOverlay(props().overlay);
  }

  // ---- the opener

  openerKey(e, cx) {
    if (e.key === "down" || e.key === "up") this.way = (this.way + (e.key === "down" ? 1 : WAYS.length - 1)) % WAYS.length;
    else if (e.key === "enter") return this.openAs(WAYS[this.way][0], cx);
    cx.notify();
  }

  openAs(way, cx) {
    if (way === "other") {
      cx.spawn(async (cx) => {
        const folder = await pickFolder({ prompt: "Open board" });
        if (folder) await this.find(folder), (this.problem = null);
        cx.notify();
      });
      return;
    }
    if (!this.project) return;
    const folder = this.project.main;
    const own = { folder };
    closeOverlay(props().overlay);
    if (way === "beside") run("pane.split", { direction: "right", mod: MOD, props: own });
    if (way === "tab") run("tab.new", { name: `Beads: ${basename(folder)}`, mod: MOD, props: own });
    if (way === "window") openOverlay({ kind: "window", key: `${MOD}:${folder}`, keep: true, mod: MOD, props: own, width: 560, height: 680 });
  }

  // `herdr-tracker.<command>` from keys.json or `herdr-app do`. It reaches every board on screen, so none of them starts
  // or sends anything.
  command(name, cx) {
    if (name === "focus") {
      this.handle.focus();
      if (Date.now() - this.wanted < FOCUS_MS) this.toFilter(cx);
      this.wanted = 0;
    }
    else if (VIEWS.some(([v]) => v === name)) this.show(name, cx);
    else if (name === "settings" && this.project) this.openPanel("settings");
    else if (name === "filter") this.claimFilter(cx);
    else if (name === "refresh") this.refresh(cx);
    else if (name === "back") this.key({ key: "escape" }, cx);
    else if (name === "next" || name === "previous") this.key({ key: name === "next" ? "down" : "up" }, cx);
    else if (name === "open") this.key({ key: "enter" }, cx);
  }

  // A key pressed on the board. Keys typed in the field come here too, before the field gets them: leave it all but
  // these three. Enter comes back as the field's "submit".
  pressed(e, cx) {
    if (this.typing) {
      if (!["up", "down", "escape"].includes(e.key)) return;
      cx.stop_propagation(); // or up and down would move the field's cursor too
    }
    const slash = (e.key === "/" || e.key_char === "/") && !e.modifiers?.platform && !e.modifiers?.control;
    if (slash && this.loaded && this.view === "list") {
      cx.stop_propagation(); // or the field would get the slash
      return this.toFilter(cx);
    }
    this.key(e, cx);
  }

  key(e, cx) {
    const at = { 1: "list", 2: "map", 3: "wall" }[e.key];
    if (at) return this.show(at, cx);
    // Beside the list an item can't be closed, so there Esc goes straight to the filter.
    if (e.key === "escape" && this.reading && !this.listed) return this.open(null, cx);
    if (e.key === "escape" && this.listed) {
      this.reading = false;
      this.field.set_value("");
      this.setFilter("", cx);
      if (this.typing) this.handle.focus();
      return cx.notify();
    }
    this.join();
    const s = this.sections;
    const ids = this.view === "list" ? this.listedIds()
      : (this.view === "wall" ? s.progress : [...s.progress, ...s.finished, ...s.ready, ...s.waiting, ...s.later]).map((i) => i.id);
    if (!ids.length) return;
    if (e.key === "down" || e.key === "up") {
      const n = ids.indexOf(this.selected);
      this.selected = ids[e.key === "down" ? Math.min(ids.length - 1, n + 1) : Math.max(0, n - 1)];
      this.camera.reveal = this.selected;
      if (this.view === "list") this.revealRow = this.selected;
      if (this.reading || this.wide) cx.spawn((cx) => this.read(this.selected, cx));
    } else if (e.key === "enter" && this.selected) {
      if (this.view === "list" && this.filter.trim() && !ids.includes(this.selected)) return; // a refresh took it out of the matches
      return this.open(this.selected, cx);
    }
    cx.notify();
  }

  // ---- drawing

  get settings() {
    return settingsFor(shared(SETTINGS), this.project?.main);
  }

  // Items with what Herdr says right now.
  join() {
    this.work = joinWork({ items: this.items, worktrees: this.worktrees, panes: panes(), agents: agents(), spaces: spaces(), pulls: this.settings.github ? this.pulls.all : [], ahead: this.ahead });
    this.sections = sections(this.items, this.ready, this.work);
  }

  render(_cx) {
    const c = colors();
    if (this.opening) return opener(this);
    if (this.panel) return this.drawPanel();
    this.join();
    const root = column().id("root").relative().size_full().bg(c.surface).text_color(c.foreground).text_size(13)
      .on_size_change((size, cx) => {
        const zoom = appSettings().zoom || 1;
        this.size = { width: size.width / zoom, height: size.height / zoom };
        this.leaveField();
        cx.notify();
      })
      .track_focus(this.handle).on_key_down((e, cx) => this.pressed(e, cx));
    if (!this.size) return root;
    const { width, height } = this.size;
    return root.child(this.header(width)).when(this.problem && this.loaded, (e) => e.child(this.band()))
      .when(this.listed && !this.wide, (e) => e.child(div().flex_none().px(14).pt(8).pb(2).child(filterField(this))))
      .child(div().id("body").flex_1().min_h(0).w_full().on_mouse_down("left", (_e, cx) => this.press(cx)).child(this.body(width, height - 46)));
  }

  // A floating window moves with any press that isn't stopped. Only the header should move it.
  press(cx) {
    if (!props()?.overlay) return;
    cx.stop_propagation();
    this.handle.focus();
  }

  header(width) {
    const c = colors();
    const open = this.items.filter((i) => i.status !== "closed").length;
    const overlay = props()?.overlay;
    return row().flex_none().h(46).pl(14).pr(8).gap(10).items_center().border_b(1).border_color(c.border)
      .child(div().min_w(0).truncate().font_semibold().child(basename(this.project?.main) || "Beads board"))
      .when(this.loaded && width >= 500, (e) => e.child(small(`${open} open · ${this.items.length - open} closed`, c.muted)))
      .child(div().flex_1()).when(this.listed && this.wide, (e) => e.child(div().w(220).flex_none().child(filterField(this))))
      .child(row().id("controls").gap(10).items_center().on_mouse_down("left", (_e, cx) => this.press(cx)).child(segments("view", VIEWS, this.view, (v, cx) => this.show(v, cx)))
      .child(row().id("settings").flex_none().w(26).h(26).items_center().justify_center().rounded(6).cursor_pointer().tooltip("Settings").hover((s) => s.bg(c.hover))
        .on_click((_e, cx) => {
          this.command("settings", cx);
          cx.notify();
        }).child(svg(`mods/${MOD}/icons/settings.svg`).w(15).h(15).text_color(c.muted)))
      .when(overlay, (e) => e.child(button("close-window", "Close", () => closeOverlay(overlay)))));
  }

  // The last good items stay on screen when a later read fails.
  band() {
    const c = colors();
    return row().flex_none().px(14).py(6).gap(8).bg(c.raised).child(line(`Not up to date. ${this.problem.text}`, c.fail, 12));
  }

  body(width, height) {
    const c = colors();
    if (!this.loaded) return column().p(16).gap(10).text_color(c.muted).child(this.problem?.text ?? "Reading items…")
      .when(this.project && this.problem, (e) => e.child(mono(this.tilde(this.project.main), c.dim)));
    const item = this.byId.get(this.selected);
    if (this.reading && item && (this.view === "wall" || width < WIDE)) return detail(this, item, width);
    if (this.view === "map" && this.reading && item) {
      const side = Math.min(560, Math.round(width * 0.42));
      return row().size_full().items_stretch().child(div().w(width - side).h_full().flex_none().child(map(this, width - side, height)))
        .child(div().w(side).flex_none().h_full().border_l(1).border_color(c.border).child(detail(this, item, side, { back: "✕ Close" })));
    }
    if (this.view === "map") return map(this, width, height);
    if (this.view === "wall") return wall(this, width);
    if (width < WIDE || !item) return list(this, width);
    const left = Math.min(560, Math.round(width * 0.52));
    return row().size_full().items_stretch().child(div().w(left).h_full().flex_none().child(list(this, left)))
      .child(div().flex_1().min_w(0).h_full().border_l(1).border_color(c.border).child(detail(this, item, width - left, { back: null })));
  }

  drawPanel() {
    const close = () => this.dismiss();
    const { kind, plan, draft: d } = this.panel;
    return sheet(this, kind === "settings" ? settings(this, d, close) : (kind === "confirm" ? confirm : handoff)(this, plan, close))
      .track_focus(this.handle).on_key_down((e) => e.key === "escape" && close());
  }
}
