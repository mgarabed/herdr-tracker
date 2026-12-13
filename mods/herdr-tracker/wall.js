// The Wall: the screen of every item in flight, as text. A terminal shown small would shrink the agent's real one.
import { div } from "gpui-kit";
import { ago } from "./model.js";
import { button, colors, column, glyph, line, mono, MONO, row } from "./ui.js";

const LINES = 12;

function tile(board, i) {
  const c = colors();
  const pane = i.work?.pane;
  const screen = pane ? board.screens.get(pane.terminal) : null;
  const edge = i.state.kind === "you" || i.state.kind === "fail" ? c[i.state.kind] : c.border;
  const text = screen ?? [pane ? "Reading the screen…" : i.work?.tree ? i.work.tree.path : "No worktree or tab for this item."];
  return column().id(`tile-${i.id}`).min_w(0).flex_1().p(12).gap(9).rounded(10).border(1).border_color(edge)
    .child(row().gap(8).items_center().child(glyph(i.state.kind)).child(mono(i.id, c.foreground)).child(line(i.title, c.foreground)))
    .child(column().h(LINES * 15 + 18).p(9).rounded(6).bg(c.canvas).overflow_hidden().justify_end()
      .children(text.slice(-LINES).map((l) => div().h(15).flex_none().truncate().font_family(MONO).text_size(11).line_height("15px").text_color(c.terminal_foreground ?? c.foreground).child(l || " "))))
    .child(row().gap(8).items_center().child(div().text_size(13).font_semibold().text_color(c[i.state.kind]).child(i.state.text))
      .child(div().flex_1().text_size(12).text_color(c.muted).child(ago(i.state.since, Date.now())))
      .when(pane, (e) => e.child(button(`tile-go-${i.id}`, "Go to tab", () => board.goTo(i.id), { primary: i.state.kind === "you" })))
      .child(button(`tile-open-${i.id}`, "Details", (_e, cx) => board.open(i.id, cx))));
}

export function wall(board, width) {
  const c = colors();
  const items = board.sections.progress;
  const across = Math.max(1, Math.min(4, Math.floor(width / 380)));
  const rows = [];
  for (let n = 0; n < items.length; n += across) rows.push(items.slice(n, n + across));
  return column().id("wall").size_full().overflow_y_scrollbar().p(12).gap(12)
    .children(rows.length
      ? rows.map((r) => row().gap(12).items_stretch().flex_none().children(r.map((i) => tile(board, i))).children(Array.from({ length: across - r.length }, () => div().flex_1().min_w(0).p(12).border(1).border_color("#00000000"))))
      : [div().p(4).text_color(c.muted).child("Nothing in progress. Press Build on a ready item and its screen appears here.")]);
}
