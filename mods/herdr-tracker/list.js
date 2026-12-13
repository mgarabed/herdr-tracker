// The List view: in progress, finished, ready, waiting, later. Narrow panes get two-line rows; wide ones a preview
// beside the list.
import { div, PathBuilder } from "gpui-kit";
import { ago, burnup, dayName, hintOf, STAGES, stagesOf } from "./model.js";
import { chip, colors, column, glyph, heading, line, mono, row, small, strip } from "./ui.js";

const FIRST = 12; // rows a section shows before "Show more"

function shell(board, id) {
  const c = colors();
  return row().id(`row-${id}`).w_full().px(10).gap(8).items_center().rounded(7).cursor_pointer()
    .when(board.selected === id, (e) => e.bg(c.selected)).when(board.selected !== id, (e) => e.hover((s) => s.bg(c.hover)))
    .on_click((_e, cx) => board.open(id, cx));
}

function progressRow(board, i, narrow) {
  const c = colors();
  const tone = c[i.state.kind];
  const when = ago(i.state.since, Date.now());
  const state = row().gap(6).items_center().text_size(12).child(div().flex_none().text_color(tone).child(i.state.text))
    .when(when, (e) => e.child(div().flex_none().text_color(c.muted).child(`· ${when}`)));
  // GitHub isn't asked about closed items, so their dots could be wrong.
  const dots = i.status === "closed" ? null : strip(stagesOf(i.work), STAGES, narrow ? 62 : 76);
  return shell(board, i.id).py(5).child(glyph(i.state.kind))
    .child(column().flex_1().min_w(0).gap(2)
      .child(row().gap(8).items_center().child(mono(i.id, c.foreground)).child(line(i.title, c.foreground)))
      .child(row().items_center().child(state).child(div().flex_1()).when(narrow && dots, (e) => e.child(dots))))
    .when(!narrow && dots, (e) => e.child(dots));
}

function itemRow(board, i, right) {
  const c = colors();
  return shell(board, i.id).h(29).child(mono(`P${i.priority}`, i.priority <= 1 ? c.foreground : c.dim)).child(mono(i.id, c.foreground))
    .child(line(i.title, c.terminal_foreground ?? c.foreground)).child(right);
}

function section(board, key, title, color, rows, draw, note) {
  if (!rows.length) return [];
  const all = board.expanded.has(key);
  const shown = all ? rows : rows.slice(0, FIRST);
  const out = [heading(`head-${key}`, title, rows.length, color, note), ...shown.map(draw)];
  if (rows.length > FIRST)
    out.push(row().id(`more-${key}`).h(28).px(10).items_center().cursor_pointer().text_size(12).text_color(colors().muted)
      .hover((s) => s.text_color(colors().foreground)).on_click((_e, cx) => board.expand(key, cx)).child(all ? "Show fewer" : `Show ${rows.length - FIRST} more`));
  return out;
}

export function chart(items, width) {
  const c = colors();
  const days = burnup(items, Date.now());
  if (days.length < 2 || width < 200) return null;
  const [w, h, top] = [width - 96, 46, Math.max(1, days[days.length - 1].created)];
  const at = (key) => days.map((d, i) => [(i * w) / (days.length - 1), h - 2 - (d[key] * (h - 6)) / top]);
  const trend = (points, stroke) => {
    const p = PathBuilder.stroke(stroke).move_to(...points[0]);
    for (const q of points.slice(1)) p.line_to(...q);
    return p.build();
  };
  const closed = at("closed");
  const paint = (path, color) => window.paint_path(path, color).absolute().top(0).left(0).size_full();
  const end = days[days.length - 1];
  const endY = closed[closed.length - 1][1];
  const label = (text, color, y) => div().absolute().left(w + 8).top(Math.max(0, y - 8)).text_size(11).text_color(color).child(text);
  return column().flex_none().px(14).pt(10).pb(6).gap(2).border_b(1).border_color(c.border)
    .child(div().relative().w_full().h(h)
      .child(paint(PathBuilder.fill().add_polygon([...closed, [w, h - 2], [0, h - 2]], true).build(), c.hover))
      .child(paint(trend(at("created"), 1.5), c.muted)).child(paint(trend(closed, 2), c.done))
      .child(label(`${end.created} created`, c.muted, 4)).child(label(`${end.closed} closed`, c.done, Math.max(22, endY))))
    .child(row().w(w).justify_between().child(small(dayName(days[0].day), c.dim)).child(small("today", c.dim)));
}

export function list(board, width) {
  const c = colors();
  const s = board.sections;
  const narrow = width < 440;
  const labels = board.settings.labels;
  const waits = (i) => small(`${narrow ? "" : "waiting on "}${i.waits.length === 1 ? i.waits[0] : i.waits.length ? `${i.waits.length} items` : "something else"}`, c.muted);
  const hint = (i) => {
    const h = hintOf(i, labels);
    return h ? chip(h, c[h]) : small(i.type === "task" ? "" : i.type, c.muted);
  };
  const rows = [
    ...section(board, "progress", "In progress", c.run, s.progress, (i) => progressRow(board, i, narrow), narrow ? "" : STAGES.join(" · ")),
    ...section(board, "finished", "Finished", c.done, s.finished, (i) => progressRow(board, i, narrow), narrow ? "" : "tab still open"),
    ...section(board, "ready", "Ready", c.done, s.ready, (i) => itemRow(board, i, hint(i)), narrow ? "" : "priority, then age"),
    ...section(board, "waiting", "Waiting on other items", c.muted, s.waiting, (i) => itemRow(board, i, waits(i)), ""),
    ...section(board, "later", "Later", c.muted, s.later, (i) => itemRow(board, i, small(i.status === "open" ? "" : i.status, c.muted)), ""),
  ];
  return column().size_full().min_h(0).when(width >= 440, (e) => {
    const trend = chart(board.items, width - 28);
    return trend ? e.child(trend) : e;
  }).child(column().id("list").flex_1().min_h(0).overflow_y_scrollbar().p(6)
    .children(rows.length ? rows : [div().p(14).text_color(c.muted).child("Nothing open. Add an item with `bd create`.")]));
}
