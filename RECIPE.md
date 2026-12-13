# Herdr Tracker

A board for a project that tracks its work in beads (`bd`). It lists the project's items, shows which have an agent on
them and how that agent is doing, draws how items depend on each other, and starts an agent on an item.

![Herdr Tracker](preview.png)

## What you see

- **Header, 46 px.** The project's folder name, open and closed counts from 500 px wide, the List, Map and Wall
  switch, and a settings button.
- **List.** From 440 px wide, a chart of items created and closed over the last 30 days. Then In progress, Finished,
  Ready, Waiting on other items, and Later, 12 rows each until expanded. A row in progress has a state icon, the id in
  JetBrains Mono, the title, the state in words with its age, and four joined dots: worktree, commits, pull request,
  checks. Finished rows look the same and say Complete. Other rows have priority, id, title, and a hint or what they
  wait on. Below 440 px the dots move to the second line. From 860 px the selected item shows beside the list.
- **Map.** Columns are steps until an item can start. An epic is a box around its items. Curves join an item to what it
  unblocks. Zoom and Fit are at the bottom right, and a count of unlinked items at the bottom left.
- **Wall.** A card per item in progress: the last 12 lines of its terminal, its state, Go to tab and Details.
- **Item.** Id, title, buttons, state and dots, dates, branch, tab, links to other items, and its text as selectable
  Markdown. Field names are `ansi3`, headings `ansi4` and `ansi6`, and inline code has an `ansi5` tint.

## How it behaves

- A blocked agent reads "Needs you" and sorts first. Then come failed checks, a working agent (a turning ring), a
  merged pull request, passed checks or a finished agent, and idle. A merged item has all four dots filled.
  A closed item with an open tab reads "Complete" under Finished, whatever its agent is doing, until the tab closes.
  The word "blocked" isn't used, because beads and Herdr mean different things by it.
- Colours are theme roles: `blocked` for needs you, `working`, `ansi2` for done and build, `ansi1` for failed, `accent`
  for shape and the traced path.
- Clicking a row opens the item. On the map it opens beside the map from 860 px, and the map moves just enough to keep the item in view. A press that moves more than 5 px is a drag, not a click. Scrolling or dragging moves
  the map. Pinching or cmd-scrolling zooms. Hovering dims everything not connected to that item.
- Build and Settings open in small windows over the board (`openOverlay`, `kind: "window"`, 480 px wide). They can be
  dragged and reopen where they were left. Esc or Cancel closes them.
- Build shows what will run, then opens a background tab and posts a toast that leads to it. If no tab appears within 5
  seconds, it shows the command to copy.
- When a read fails, the last good items stay with a line saying they're out of date.

## Built from

- One mod with `"place": "none"`, focusable, with one palette entry that runs `mod.open`. Opened that way it asks where
  to put the board, then opens itself with `{ folder }` through `pane.split`, `tab.new` or a kept window.
- `spaces()`, `panes()` and `agents()` for live state, `exec` for `bd --readonly`, `git` and `gh`, `hc` for `read` and
  `send`, `shared` for settings, and `notify`.
- Nothing about tabs is stored. An item is matched to a worktree by id in the branch or folder name, and to a terminal
  by folder, or by tab name before a worktree exists. Its pull request comes from its `pr_url` metadata, else from the id
  in the pull request's branch name.
- Items are polled every 10 seconds. Don't watch the `.beads` folder: reading it with `bd` rewrites files in it.
- Map curves come from `PathBuilder` and `window.paint_path`. The boxes are positioned elements, since paths can't hold
  text. Only boxes in view are drawn.
