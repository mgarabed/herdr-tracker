// The Map: what has to happen before what. Scroll or drag to move, pinch or cmd/ctrl-scroll to zoom, hover to trace, click to open.
import { div, PathBuilder } from "gpui-kit";
import { hintOf, layoutMap, stateOf, trace } from "./model.js";
import { button, colors, column, line, mono, row, small } from "./ui.js";

const [CELL_W, CELL_H, NODE_W, NODE_H, PAD] = [226, 60, 172, 48, 24];
const SLOP = 5; // a press that moves further than this is a drag, not a click

export function newCamera() {
  return { x: 0, y: 0, zoom: null, drag: null, moved: 0, reveal: null }; // moved: how far the last press dragged
}

export function zoomBy(cam, factor, at = { x: 0, y: 0 }) {
  const z = Math.min(2, Math.max(0.35, cam.zoom * factor));
  cam.x = at.x - ((at.x - cam.x) * z) / cam.zoom;
  cam.y = at.y - ((at.y - cam.y) * z) / cam.zoom;
  cam.zoom = z;
}

const fitted = (m, width, height, least) =>
  Math.min(1, Math.max(least, Math.min(width / (PAD * 2 + m.columns * CELL_W), height / (PAD * 2 + 22 + m.height * CELL_H))));

export function map(board, width, height) {
  const c = colors();
  const cam = board.camera;
  const m = layoutMap(board.items, board.folded);
  if (!m.nodes.length && !m.lanes.length)
    return div().p(16).text_color(c.muted).child("No open items depend on each other yet. Link two with `bd dep add`.");
  cam.zoom ??= fitted(m, width, height, 0.75); // the first look: smaller if that shows more, but still readable
  const z = cam.zoom;
  const X = (x) => cam.x + (PAD + x * CELL_W) * z;
  const Y = (y) => cam.y + (PAD + 22 + y * CELL_H) * z;
  const wanted = cam.reveal && m.nodes.find((n) => n.id === cam.reveal);
  cam.reveal = null;
  if (wanted) {
    // Just far enough to bring the box inside the edges.
    const into = (at, size, room, least) => Math.max(least - at, Math.min(0, room - PAD - size - at));
    cam.x += into(X(wanted.x), NODE_W * z, width, PAD);
    cam.y += into(Y(wanted.y), NODE_H * z, height, PAD + 22);
  }
  const focus = board.hover ?? board.selected;
  const lit = focus ? trace(m.edges, focus) : null;

  const box = new Map(m.nodes.map((n) => [n.id, { l: X(n.x), r: X(n.x) + NODE_W * z, y: Y(n.y) + (NODE_H * z) / 2 }]));
  for (const l of m.lanes) box.set(l.id, { l: X(l.x) - 10 * z, r: X(l.x + l.w - 1) + (NODE_W + 10) * z, y: Y(l.y) + 18 * z });

  const paths = { on: PathBuilder.stroke(2), off: PathBuilder.stroke(1.5) };
  const any = { on: false, off: false };
  for (const e of m.edges) {
    const [a, b] = [box.get(e.from), box.get(e.to)];
    if (!a || !b) continue;
    const key = lit?.has(e.from) && lit.has(e.to) ? "on" : "off";
    const mid = (a.r + b.l) / 2;
    paths[key].move_to(a.r, a.y).cubic_bezier_to(b.l, b.y, mid, a.y, mid, b.y);
    any[key] = true;
  }
  const paint = (key, color) => window.paint_path(paths[key].build(), color).absolute().top(0).left(0).size_full();
  const seen = (l, t, w, h) => l < width && t < height && l + w > 0 && t + h > 0;

  const lanes = m.lanes.map((l) => {
    const epic = board.byId.get(l.id);
    const kids = board.items.filter((i) => i.parent === l.id);
    const b = box.get(l.id);
    return div().absolute().left(b.l).top(Y(l.y) - 6 * z).w(b.r - b.l).h((l.folded ? NODE_H : l.h * CELL_H) * z + 4 * z).rounded(10).border(1).border_color(c.border).bg(c.chrome)
      .child(row().id(`lane-${l.id}`).h(36 * z).px(10 * z).gap(7).items_center().cursor_pointer().on_click((_e, cx) => cam.moved < SLOP && board.fold(l.id, cx))
        .child(div().flex_none().text_size(11 * z).text_color(c.muted).child(l.folded ? "▸" : "▾"))
        .child(div().min_w(0).truncate().text_size(12 * z).font_semibold().text_color(c.foreground).child(epic?.title ?? l.id))
        .child(small(`${kids.filter((k) => k.status === "closed").length}/${kids.length}`, c.muted).text_size(11 * z)));
  });

  const dim = (e) => e.opacity(0.4);
  const nodes = m.nodes.filter((n) => seen(X(n.x), Y(n.y), NODE_W * z, NODE_H * z)).map((n) => {
    const i = board.byId.get(n.id);
    const waits = i.blockers.filter((b) => board.byId.get(b) && board.byId.get(b).status !== "closed").length;
    const active = i.status === "in_progress" || board.work.has(i.id);
    const state = active ? stateOf(board.work.get(i.id)) : null;
    const hint = hintOf(i, board.settings.labels);
    const [word, tone] = state ? [state.text, c[state.kind]] : waits ? [`waits on ${waits}`, c.muted] : hint ? [hint, c[hint]] : ["ready", c.done];
    const chosen = n.id === focus;
    const faded = lit && !lit.has(n.id);
    return column().id(`node-${n.id}`).absolute().left(X(n.x)).top(Y(n.y)).w(NODE_W * z).h(NODE_H * z).px(9 * z).justify_center().rounded(8).cursor_pointer()
      .border(chosen ? 2 : 1).border_color(chosen ? c.accent : faded || (waits && !state) ? c.input : tone).bg(chosen ? c.raised : c.surface)
      .on_hover((on, cx) => board.hovering(n.id, on, cx)).on_click((_e, cx) => cam.moved < SLOP && board.open(n.id, cx))
      .child(row().when(faded, dim).gap(6).items_center().child(mono(n.id, c.foreground, 11 * z)).child(div().flex_1()).child(div().flex_none().text_size(10.5 * z).text_color(tone).child(word)))
      .child(row().when(faded, dim).child(line(i.title, c.terminal_foreground ?? c.foreground, 11.5 * z)));
  });

  const heads = Array.from({ length: m.columns }, (_, n) => div().absolute().left(X(n)).top(6).whitespace_nowrap().text_size(12).text_color(c.muted).child(n === 0 ? "Can start now" : n === 1 ? "After 1 step" : `After ${n}`));
  const move = (dx, dy, cx) => {
    cam.x += dx;
    cam.y += dy;
    cx.notify();
  };
  const fit = (_e, cx) => {
    Object.assign(cam, { x: 0, y: 0, zoom: fitted(m, width, height, 0.35) });
    cx.notify();
  };
  return div().id("map").relative().size_full().overflow_hidden()
    .on_scroll_wheel((e, cx) => {
      if (e.modifiers?.platform || e.modifiers?.control) zoomBy(cam, Math.exp(e.delta.y / 200), e.local_position ?? { x: width / 2, y: height / 2 });
      else return move(e.delta.x, e.delta.y, cx);
      cx.notify();
    })
    .on_pinch((e, cx) => {
      zoomBy(cam, 1 + e.delta, e.local_position ?? { x: width / 2, y: height / 2 });
      cx.notify();
    })
    .on_mouse_down("left", (e) => {
      cam.drag = e.position;
      cam.moved = 0;
    })
    .on_window_mouse_move((e, cx) => {
      if (!cam.drag) return;
      if (e.pressed_button !== "left") return void (cam.drag = null);
      const [dx, dy] = [e.position.x - cam.drag.x, e.position.y - cam.drag.y];
      cam.drag = e.position;
      cam.moved += Math.abs(dx) + Math.abs(dy);
      if (dx || dy) move(dx, dy, cx);
    })
    .on_window_mouse_up("left", () => {
      cam.drag = null;
    })
    .children(lanes).when(any.off, (e) => e.child(paint("off", lit ? c.border : c.dim))).when(any.on, (e) => e.child(paint("on", c.accent)))
    .children(nodes).children(heads)
    .when(m.rest > 0, (e) => e.child(div().absolute().left(14).bottom(14).text_size(12).text_color(c.muted).child(`${m.rest} more open items aren't linked to anything`)))
    .child(row().absolute().right(14).bottom(14).gap(6).items_center()
      .child(button("zoom-out", "−", (_e, cx) => (zoomBy(cam, 0.8, { x: width / 2, y: height / 2 }), cx.notify())))
      .child(button("zoom-in", "+", (_e, cx) => (zoomBy(cam, 1.25, { x: width / 2, y: height / 2 }), cx.notify())))
      .child(button("fit", "Fit", fit)));
}
