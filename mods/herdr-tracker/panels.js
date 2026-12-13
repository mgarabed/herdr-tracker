// The small screens: settings, the Build confirmation, the command to copy, and the opener the palette shows.
import { div } from "gpui-kit";
import { Input, InputState } from "gpui-base";
import { basename, DEFAULTS, HINTS } from "./model.js";
import { button, colors, column, fact, line, MONO, row } from "./ui.js";

const title = (text) => div().flex_none().text_size(16).font_semibold().text_color(colors().foreground).child(text);
const code = (text) => div().flex_none().p(11).rounded(7).bg(colors().canvas).font_family(MONO).text_size(12).line_height("18px").text_color(colors().foreground).child(text);
const note = (text) => div().flex_none().text_size(12).line_height("17px").text_color(colors().muted).child(text);

// Fills its window. Herdr moves the window with any press that isn't stopped, so controls go in still().
export function sheet(view, [head, ...rest]) {
  const c = colors();
  return column().id("sheet").w_full().p(18).gap(13).bg(c.popover).text_color(c.foreground).text_size(13)
    .child(row().gap(10).items_center().cursor_grab().child(div().flex_1().min_w(0).child(head)).child(div().flex_none().text_size(11).text_color(c.dim).child("Drag to move")))
    .children(rest);
}
const still = (e) => e.on_mouse_down("left", (_e, cx) => cx.stop_propagation());

export function confirm(board, plan, close) {
  return [
    title(`Build ${plan.item.id}?`), div().text_size(13).text_color(colors().muted).child(plan.item.title),
    note(plan.agent ? "Goes to the idle agent already open in this project:" : "Runs in a new background tab:"),
    code(plan.agent ? plan.prompt : plan.command), fact("Folder", board.tilde(plan.folder)),
    board.starting ? row().h(28).justify_end().items_center().child(note("Starting…"))
      : still(row().gap(8).justify_end()).child(button("cancel", "Cancel", close)).child(button("start", "Build", (_e, cx) => board.start(plan, cx), { primary: true })),
  ];
}

export function handoff(board, plan, close) {
  return [
    title(plan.reason ? "Couldn’t start the build" : `Build ${plan.item.id}`),
    note(plan.reason ? `${plan.reason} Nothing was started. Run this in any terminal:` : "Run this in any terminal:"), code(plan.line),
    still(row().gap(8).justify_end()).child(button("close", "Close", close)).child(button("copy-line", "Copy command", (_e, cx) => (board.copy(plan.line, cx), close()), { primary: true })),
  ];
}

export function draft(settings) {
  const field = (value, placeholder) => InputState.new({ value, placeholder });
  return {
    target: settings.target, confirm: settings.confirm, github: settings.github,
    command: field(settings.command, DEFAULTS.command), prompt: field(settings.prompt, DEFAULTS.prompt),
    labels: Object.fromEntries(HINTS.map((h) => [h, field(settings.labels[h], h)])),
  };
}
export function readDraft(d) {
  return {
    target: d.target, confirm: d.confirm, github: d.github, command: d.command.value(), prompt: d.prompt.value(),
    labels: Object.fromEntries(HINTS.map((h) => [h, d.labels[h].value()])),
  };
}

export function settings(board, d, close) {
  const c = colors();
  const box = (state) => still(row().w_full()).child(Input.new(state).w_full().h(30).px(9).items_center().rounded(6).border(1).border_color(c.input).bg(c.background).text_size(12).text_color(c.foreground));
  const name = (text) => div().flex_none().text_size(12).font_semibold().text_color(c.foreground).child(text);
  const set = (key, value) => (_e, cx) => {
    d[key] = value;
    cx.notify();
  };
  const mark = (on, round) => div().flex_none().w(14).h(14).rounded(round ? 7 : 4).border(1.5).border_color(on ? c.accent : c.input).flex().items_center().justify_center()
    .when(on, (e) => e.child(div().w(6).h(6).rounded(round ? 3 : 1.5).bg(c.accent)));
  const option = (key, value, label, on, round) => still(row()).id(`set-${key}-${value}`).h(26).gap(9).items_center().cursor_pointer().on_click(set(key, value)).child(mark(on, round)).child(line(label, c.foreground));
  return [
    title(`Settings for ${basename(board.project.main)}`),
    column().gap(2).child(name("When I press Build"))
      .child(option("target", "tab", "Open a new tab", d.target === "tab", true))
      .child(option("target", "idle", "Use an idle agent in this project, or a new tab", d.target === "idle", true))
      .child(option("target", "copy", "Show me the command to run", d.target === "copy", true))
      .child(option("confirm", !d.confirm, "Ask before starting", d.confirm, false)),
    column().gap(5).child(name("Agent command")).child(box(d.command)),
    column().gap(5).child(name("What to tell it")).child(box(d.prompt)).child(note("{id} and {title} are filled in.")),
    column().gap(5).child(name("Labels for hints")).child(row().gap(8).children(HINTS.map((h) => column().flex_1().min_w(0).gap(3).child(note(h)).child(box(d.labels[h])))))
      .child(note("Items with one of these beads labels show what they need next.")),
    option("github", !d.github, "Show pull requests and checks (runs gh)", d.github, false),
    still(row().gap(8).justify_end()).child(button("cancel", "Cancel", close)).child(button("save", "Save", () => board.saveSettings(readDraft(d)), { primary: true })),
  ];
}

export const WAYS = [["beside", "Beside this pane"], ["tab", "In a new tab"], ["window", "In a floating window"], ["other", "Choose another folder…"]];
export function opener(view) {
  const c = colors();
  return column().size_full().p(16).gap(10).bg(c.popover).text_color(c.foreground).track_focus(view.handle).on_key_down((e, cx) => view.openerKey(e, cx))
    .child(title("Beads board"))
    .child(view.project ? row().child(line(view.tilde(view.project.main), c.muted, 12).font_family(MONO)) : note(view.problem?.text ?? "Looking for a project…"))
    .child(column().gap(2).children(WAYS.map(([key, label], n) => row().id(`way-${key}`).h(34).px(10).items_center().rounded(7).cursor_pointer().text_size(13)
      .when(n === view.way, (e) => e.bg(c.selected)).when(n !== view.way, (e) => e.hover((s) => s.bg(c.hover)))
      .when(!view.project && key !== "other", (e) => e.opacity(0.45)).on_click((_e, cx) => view.openAs(key, cx)).child(label))));
}
