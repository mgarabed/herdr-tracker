# herdr-tracker

A beads board for the Herdr desktop app. `README.md` says what it does and what it runs.

## Backlog
Work items are in beads (`bd`, tested with 1.3.4).
- Find work with `bd ready`; read an item with `bd show <id>`.
- Start one with `bd update <id> --status in_progress`.
- Work in a git worktree on a branch named `<id>-<slug>`: the board matches on the id. Put worktrees beside this
  folder, in `../herdr-tracker-worktrees/<id>-<slug>`, not inside it, where `npm test` would also run their tests.
- When you open a pull request, record it with `bd update <id> --set-metadata pr_url=<link>`.
- File a new problem with `bd create "<problem>" -d "<why it matters, and what done looks like>"`.
- Label what an item needs next with `bd label add <id> <label>`: `build` (ready for an agent), `shape` (needs more
  thought) or `you` (needs a person).
- Close with `bd close <id> --reason "<why>"` once the work is merged.
- Treat the backlog as public: no private project names, local paths, secrets or unfixed security bugs in items.
- Don't run `bd sync`, `bd dolt push` or `bd dolt remote add` unless asked: they can publish the backlog.

## Checks
`npm test` must pass before work is done.
