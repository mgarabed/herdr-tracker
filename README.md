# Beads Tracker

A [beads](https://github.com/gastownhall/beads) board for the [Herdr](https://herdr.dev) desktop app. It shows what is
being worked on, what is ready and what is waiting, next to the agents doing the work.

![The board's list, with an item open beside it](preview.png)

- **List.** Items in progress with their agent's live state, then finished items whose tab is still open, then ready,
  waiting and later items. Type in its field to filter them by id or title.
- **Map.** What has to happen before what. Epics are boxes that fold. Hover an item to trace what it waits on and what
  it unblocks, and click it for its details.
- **Wall.** The current screen of every item in progress, with the ones that need you first.
- **Build.** Starts an agent on an item in a new background tab.

| Map | Wall |
|---|---|
| ![Dependency map](images/map.png) | ![Wall of agent screens](images/wall.png) |

It follows your Herdr theme, [light](images/light.png) or dark.

## Install

You need the Herdr desktop app and `bd` on your PATH. `git` adds worktrees, and `gh` adds pull requests and checks; both
are optional.

Tell the agent in your Herdr window:

```
Read ~/.config/herdr-app/AGENTS.md, then add this mod: herdr.dev/mods/mgarabed/herdr-tracker
```

It reads the recipe and the files first, tells you what the mod runs, and leaves your layout as it is. To do it by hand,
copy the folder. The next time you open the command palette, the board is in it:

```sh
git clone https://github.com/mgarabed/herdr-tracker
cp -R herdr-tracker/mods/herdr-tracker ~/.config/herdr-app/mods/
```

## Open a board

From a terminal in your project, open the command palette, choose **Beads board**, and pick where it should go: beside
the pane, in a new tab, or in a floating window.

The layout follows the width of its pane. From 860 px an item opens beside the list or map; below that it takes the whole
pane.

## How it finds an item's agent

The board keeps no record of tabs. It compares what Herdr, git and beads report:

- A worktree belongs to an item when its branch or folder name contains the item's id, such as `app-12-login`.
- A terminal belongs to an item when it is inside that worktree.
- Before there is a worktree, a tab in the project belongs to the item its name mentions. Build names its tabs this way.
- A tab left in a removed worktree still belongs to a closed item when its folder's path contains the item's id.

The four dots on each item in progress are worktree, commits, pull request and checks.

## How it finds an item's pull request

1. The link in the item's `pr_url` metadata, when there is one. It must be an `https` link to a pull request; anything
   else is ignored.
2. Otherwise, a pull request from the branch the item's worktree is on. One from another branch is earlier work and is
   ignored.
3. Without a worktree, or when it isn't on a branch, a pull request whose branch name contains the item's id.

An open pull request wins over a merged one, even one `pr_url` names. Then the newest wins. One closed without merging
doesn't count.

```sh
bd update app-12 --set-metadata pr_url=https://github.com/you/app/pull/34
```

After the merge, an item still in progress says "Merged", keeps its link and has all four dots filled. It doesn't say the
item is complete, because only you or your agent know that. Close it with `bd close`.

A closed item whose tab is still open moves to Finished and says "Complete", so you can go to the tab and close it. It
leaves the list when the tab closes. A leftover worktree alone doesn't keep it there.

## Hints

Give an item one of these beads labels to show what it needs next:

| Label | Meaning |
|---|---|
| `build` | Ready for an agent |
| `shape` | Needs more thought first |
| `you` | Needs a person |

```sh
bd label add app-12 build
```

## Settings

Open them with the button at the top right of the board.

| Setting | Default |
|---|---|
| What Build does | Open a new tab. It can also use an idle agent already open in the project, or show the command to copy. |
| Ask before starting | On |
| Agent command | `claude` |
| What to tell it | Read the item with `bd show`, then work in a git worktree on a branch that starts with its id. `{id}` and `{title}` are filled in. |
| Labels for hints | `build`, `shape`, `you` |
| Show pull requests and checks | On |

Each project has its own settings, shared by all its worktrees.

## Keys

With the board focused: up and down move, Enter opens, Esc goes back, and 1, 2 and 3 switch views.

In the list, `/` moves to the filter field. While you type, up and down move through the matches and Enter opens the
selected one. Esc clears the filter. Closed items are left out, except those under Finished.

You can bind these in Herdr's `keys.json`: `herdr-tracker.list`, `.map`, `.wall`, `.filter`, `.open`, `.back`, `.next`,
`.previous`, `.refresh` and `.settings`. They act on every board on screen. `.filter` moves to the field too, and does
nothing in the Map and the Wall.

## What it runs

Mods are trusted code, so here is everything this one does:

- `bd list`, `bd ready` and `bd show`, always with `--readonly`. It never changes your items.
- `git worktree list` and `git rev-list`.
- `gh`, only when an item has a worktree or is in progress. This is the only network access, and you can turn all of it off
  in the settings:
  - `gh pr list` for open pull requests and their checks, at most once a minute.
  - `gh pr list --state merged` for the latest 100 merged ones, when an item in progress has no pull request, at most
    every five minutes, and straight away when an item's pull request leaves the open list.
  - `gh pr view <link>` for a `pr_url` that is in neither list, at most once a minute while that pull request is open,
    every five minutes if it is closed or can't be read, and never again once merged. Only for links to github.com or the
    site your project's own pull requests are on.
- `hc read` for the wall, and `hc send` when Build uses an idle agent.
- Your agent command, when you press Build. It is started directly, not through a shell.

It reads items every 10 seconds while the Herdr window is visible.

## Watch out

Build tells an agent to read an item and act on it, so an item's text is an instruction. If other people can add items to
your backlog, read an item before you build it, and keep **Ask before starting** on. That window shows the command but not
the item's text.

## Limits

- This is an early version.
- Projects on other machines aren't supported yet.
- Images in an item's text aren't loaded or shown.
- The wall shows plain text. Showing the real terminal at a small size would resize it for the agent.
- Tested on macOS with Herdr 0.1.21 and bd 1.3.4.

## Development

```sh
npm run dev    # links the mod into Herdr and reloads it on every save
npm test
herdr-app check mods/herdr-tracker
```

`model.js` holds the logic and `pulls.js` decides when to ask GitHub; both run in Node. The other files draw it.
`herdr-app check` doesn't lay anything out, so also look at your change in the app. A separate home and session keeps that
away from your own window:

```sh
HERDR_APP_HOME=/tmp/herdr-dev HC_SESSION=dev /Applications/Herdr.app/Contents/MacOS/Herdr
```

## Contributing

Use [GitHub issues](https://github.com/mgarabed/herdr-tracker/issues) to find work and report problems, and send changes
as a pull request that links its issue. `npm test` must pass.

This project's own beads backlog is the maintainer's and isn't in the repo, so a fresh clone has no items. Please don't
run `bd init` or create beads items here.

## License

[MIT](LICENSE)
