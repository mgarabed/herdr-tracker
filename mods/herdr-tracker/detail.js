// One item: what it is, how far along it is, what it waits on, and what you can do with it.
import { div } from "gpui-kit";
import { TextView } from "gpui-base";
import { blocks, fields, hintOf, plain, STAGES, stagesOf, stateOf } from "./model.js";
import { button, chip, colors, column, fact, glyph, line, mono, row, small, strip, tint } from "./ui.js";

// The item's text, with colour for what bd show colours: its fields, headings and inline code.
function brief(item, parts) {
  const c = colors();
  const view = (key, text) => TextView.markdown(`brief-${item.id}-${key}`, text).raw_html(false).selectable(true);
  return column().gap(22).min_w(0).children(parts.map((f) => column().gap(8).min_w(0)
    .child(row().gap(10).items_center().child(div().flex_none().text_size(11).font_semibold().text_color(c.ansi3).child(f.title.toUpperCase())).child(div().flex_1().h(1).bg(c.border)))
    .children(blocks(f.text).map((b, n) => {
      const key = `${f.title}-${n}`;
      // TextView has one colour for all its text, so headings are drawn here.
      if (b.level) return div().min_w(0).pt(n ? 10 : 0).text_size(Math.max(13, 19 - b.level * 2)).line_height("22px").font_semibold().text_color(b.level > 2 ? c.ansi6 : c.ansi4).child(plain(b.text));
      return div().min_w(0).text_color(c.foreground).child(b.code.reduce((v, [from, to]) => v.highlight_range(from, to, tint(c.ansi5)), view(key, b.text)));
    }))));
}

function actions(board, item) {
  const w = board.work.get(item.id);
  const out = [];
  if (w?.pane) out.push(button("go", "Go to tab", () => board.goTo(item.id), { primary: true }));
  const hint = hintOf(item, board.settings.labels);
  if (!w?.pane && board.justSent(item.id)) out.push(div().h(28).px(4).flex().items_center().text_size(12).text_color(colors().muted).child("Started"));
  else if (!w?.pane && item.status !== "closed") out.push(button("build", "Build", (_e, cx) => board.build(item.id, cx), { primary: !hint || hint === "build" }));
  if (w?.pull?.url) out.push(button("pull", `Open #${w.pull.number}`, (_e, cx) => cx.open_url(w.pull.url)));
  out.push(button("copy", "Copy id", (_e, cx) => board.copy(item.id, cx)));
  return row().flex_wrap().gap(8).children(out);
}

function links(board, title, ids) {
  const c = colors();
  if (!ids.length) return null;
  return column().gap(2).child(div().text_size(12).font_semibold().text_color(c.foreground).child(title)).children(ids.map((id) => {
    const i = board.byId.get(id);
    return row().id(`link-${title}-${id}`).h(24).gap(8).items_center().cursor_pointer().hover((s) => s.bg(c.hover)).rounded(5)
      .on_click((_e, cx) => board.open(id, cx)).child(glyph(i?.status === "closed" ? "done" : "idle", 11)).child(mono(id, c.foreground)).child(line(i?.title ?? "", c.muted, 12));
  }));
}

export function facts(board, item) {
  const w = board.work.get(item.id);
  const c = colors();
  const state = stateOf(w, item.status === "closed");
  const started = item.status === "in_progress" || w;
  const unblocks = board.items.filter((i) => i.status !== "closed" && i.blockers.includes(item.id)).map((i) => i.id);
  return column().gap(14).child(actions(board, item))
    .when(started, (e) => e.child(column().gap(6)
      .child(row().gap(7).items_center().child(glyph(state.kind)).child(div().text_size(13).text_color(c[state.kind]).child(state.text)))
      .when(item.status !== "closed", (e) => e.child(strip(stagesOf(w), STAGES, 220))
        .child(row().w(250).justify_between().children(STAGES.map((s) => small(s, c.dim).text_size(11)))))))
    .child(column().gap(4).child(fact("Created", String(item.created ?? "").slice(0, 10)))
      .when(item.labels.length, (e) => e.child(fact("Labels", item.labels.join(", "))))
      .when(w?.tree, (e) => e.child(fact("Branch", w.tree.branch ?? "detached")))
      .when(w?.pane, (e) => e.child(fact("Tab", w.pane.name))))
    .children([links(board, "Waits on", item.blockers), links(board, "Unblocks", unblocks)].filter(Boolean));
}

export function detail(board, item, width, { back = "‹ Board" } = {}) {
  const c = colors();
  const wide = width >= 760;
  const d = board.details.get(item.id);
  const hint = hintOf(item, board.settings.labels);
  const parts = fields(d?.data);
  const body = column().gap(10).min_w(0)
    .child(row().gap(10).items_center().child(mono(item.id, c.ansi4, 13)).child(mono(`P${item.priority}`, item.priority <= 1 ? c.ansi1 : item.priority === 2 ? c.ansi3 : c.muted))
      .child(small(item.type, c.muted)).child(small(item.status.replace("_", " "), { in_progress: c.run, closed: c.done }[item.status] ?? c.muted))
      .when(hint, (e) => e.child(chip(hint, c[hint]))))
    .child(div().text_size(19).line_height("26px").font_semibold().text_color(c.foreground).child(item.title));
  const words = d?.error ? div().text_color(c.fail).child(d.error)
    : parts.length ? brief(item, parts)
    : div().text_color(c.muted).child(d ? "No description." : "Loading…");
  const pad = (e) => e.px(wide ? 28 : 16).py(18);
  return column().size_full().min_h(0)
    .when(back, (e) => e.child(row().flex_none().h(40).px(10).items_center().border_b(1).border_color(c.border)
      .child(row().id("back").h(28).px(8).items_center().rounded(6).cursor_pointer().text_size(12).text_color(c.muted).hover((s) => s.bg(c.hover)).on_click((_e, cx) => board.open(null, cx)).child(back))))
    .child(wide
      ? row().flex_1().min_h(0).items_start()
        .child(pad(column().id("brief").flex_1().min_w(0).h_full().overflow_y_scrollbar()).child(body.max_w(720).child(words)))
        .child(column().id("facts").w(300).flex_none().h_full().overflow_y_scrollbar().p(18).border_l(1).border_color(c.border).child(facts(board, item)))
      : pad(column().id("brief").flex_1().min_h(0).overflow_y_scrollbar()).gap(16).child(body).child(facts(board, item)).child(words));
}
