# Herdr Tracker

A [beads](https://github.com/gastownhall/beads) board for the [Herdr](https://herdr.dev) desktop app. It shows what is
being worked on, what is ready and what is waiting, next to the agents doing the work.

![The board's list, with an item open beside it](preview.png)

- **List.** Items in progress with their agent's live state, then ready, waiting and later items.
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

```sh
git clone <this repository> herdr-tracker
cp -R herdr-tracker/mods/herdr-tracker ~/.config/herdr-app/mods/
```

From a terminal in your project, open the command palette, choose **Beads board**, and pick where it should go: beside
the pane, in a new tab, or in a floating window.

The layout follows the width of its pane. From 860 px an item opens beside the list or map; below that it takes the whole
pane.

## How it finds an item's agent

The board keeps no record of tabs. It compares what Herdr, git and beads report:

- A worktree belongs to an item when its branch or folder name contains the item's id, such as `app-12-login`.
- A terminal belongs to an item when it is inside that worktree.
- Before there is a worktree, a tab in the project belongs to the item its name mentions. Build names its tabs this way.

The four dots on each item in progress are worktree, commits, pull request and checks.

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

You can bind these in Herdr's `keys.json`: `herdr-tracker.list`, `.map`, `.wall`, `.open`, `.back`, `.next`,
`.previous`, `.refresh` and `.settings`. They act on every board on screen.

## What it runs

Mods are trusted code, so here is everything this one does:

- `bd list`, `bd ready` and `bd show`, always with `--readonly`. It never changes your items.
- `git worktree list` and `git rev-list`.
- `gh pr list`, at most once a minute, only when an item has a worktree. This is the only network access, and you can
  turn it off in the settings.
- `hc read` for the wall, and `hc send` when Build uses an idle agent.
- Your agent command, when you press Build. It is started directly, not through a shell.

It reads items every 10 seconds while the Herdr window is visible.

## Limits

- This is an early version.
- Projects on other machines aren't supported yet.
- The wall shows plain text. Showing the real terminal at a small size would resize it for the agent.
- Tested on macOS with Herdr 0.1.21 and bd 1.3.4.

## Development

```sh
npm run dev    # links the mod into Herdr and reloads it on every save
npm test
herdr-app check mods/herdr-tracker
```

`model.js` holds the logic and runs in Node. The other files draw it. `herdr-app check` doesn't lay anything out, so also
look at your change in the app. A separate home and session keeps that away from your own window:

```sh
HERDR_APP_HOME=/tmp/herdr-dev HC_SESSION=dev /Applications/Herdr.app/Contents/MacOS/Herdr
```

## License

[MIT](LICENSE)
