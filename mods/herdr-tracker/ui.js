// Small pieces every view uses. Colours come from the app's theme by role, so the board follows any theme.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme } from "herdr";

export function colors() {
  const t = theme();
  return { ...t, you: t.blocked, run: t.working, done: t.ansi2, fail: t.ansi1, shape: t.accent, build: t.ansi2, idle: t.muted, none: t.dim };
}
// The same colour, see-through, to go behind text.
export const tint = (color) => (/^#[0-9a-f]{6}/i.test(color ?? "") ? `${color.slice(0, 7)}33` : color);
export const MONO = "JetBrains Mono";

export const mono = (text, c, size = 12) => div().flex_none().font_family(MONO).text_size(size).text_color(c).child(text);
export const line = (text, c, size = 13) => div().flex_1().min_w(0).truncate().text_size(size).text_color(c).child(text);
export const small = (text, c) => div().flex_none().text_size(12).text_color(c).child(text);

export function glyph(kind, size = 13) {
  const c = colors();
  const icon = svg(`mods/herdr-tracker/icons/${kind}.svg`).w(size).h(size).flex_none().text_color(c[kind] ?? c.muted);
  return kind === "run" ? icon.spin(1100) : icon;
}

export function button(id, label, onClick, { primary = false, grow = false } = {}) {
  const c = colors();
  return h_flex().id(id).h(28).px(11).flex_none().items_center().justify_center().rounded(7).border(1).cursor_pointer()
    .text_size(12).border_color(primary ? c.solid : c.input).text_color(primary ? c.solid_foreground : c.foreground)
    .when(primary, (e) => e.bg(c.solid).font_semibold())
    .when(!primary, (e) => e.hover((s) => s.bg(c.hover)))
    .when(grow, (e) => e.flex_1())
    .on_click(onClick).child(label);
}

export function chip(text, color) {
  return div().flex_none().px(7).rounded(9).border(1).border_color(color).text_size(11).text_color(color).child(text);
}

export function segments(id, names, active, pick) {
  const c = colors();
  return h_flex().flex_none().gap(2).p(2).rounded(8).bg(c.chrome).children(names.map(([key, label]) =>
    h_flex().id(`${id}-${key}`).h(24).px(10).items_center().rounded(6).cursor_pointer().text_size(12)
      .text_color(key === active ? c.foreground : c.muted).when(key === active, (e) => e.bg(c.selected))
      .on_click((_e, cx) => pick(key, cx)).child(label)));
}

const STAGE = { done: "done", run: "run", fail: "fail" };
// A dot per stage, joined by a line. Filled: done or failed. Outlined: running or not started.
export function strip(stages, names, width = 76) {
  const c = colors();
  const gap = (width - 9) / (stages.length - 1);
  const words = { done: "done", run: "running", fail: "failed", none: "not yet" };
  return div().id(`strip-${stages.join("")}-${width}`).relative().flex_none().w(width).h(12)
    .tooltip(names.map((n, i) => `${n}: ${words[stages[i]]}`).join(", "))
    .children(stages.slice(1).map((s, i) => div().absolute().top(5).left(i * gap + 9).w(gap - 9).h(2).bg(s === "none" ? c.border : c.done)))
    .children(stages.map((s, i) => {
      const color = STAGE[s] ? c[STAGE[s]] : c.dim;
      return div().absolute().top(1.5).left(i * gap).w(9).h(9).rounded(5).border(1.5).border_color(color).when(s === "done" || s === "fail", (e) => e.bg(color));
    }));
}

export function heading(id, title, count, color, right = "") {
  const c = colors();
  return h_flex().id(id).h(30).px(10).gap(8).items_center().flex_none()
    .child(div().flex_none().text_size(12).font_semibold().text_color(color).child(title))
    .child(mono(String(count), c.muted)).child(div().flex_1()).child(small(right, c.muted));
}

export const fact = (name, value) => h_flex().gap(8).items_center().child(div().w(76).flex_none().text_size(12).text_color(colors().muted).child(name)).child(line(value, colors().foreground));
export const column = v_flex;
export const row = h_flex;
