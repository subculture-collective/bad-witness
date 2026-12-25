# Working on Bad Witness

Read [docs/plan.md](docs/plan.md) for the rules and [README.md](README.md) for
commands. `pnpm verify` must pass before a pull request.

- **Secrets leave the server only through `viewFor`** in
  `packages/game/src/view.ts`. Before the replay, no message to an innocent
  player, the jury or the stage may depend on the truth, the accomplice or who was misled.
  If you add a field to a view, the tests in `view.test.ts` must cover it.
- **Nothing on screen may hint at what matters.** No highlights, and no color or
  movement that appears only on facts people are asked about.
- **The OBS page never shows the room code while a jury is open,** and all viewers
  get the same version of the crime. [docs/plan.md](docs/plan.md) says why.
- **Every fact must be visible** on a phone, in both orientations.
  `e2e/visible.test.ts` measures it. When it fails, make the drawing larger or show
  it for longer; do not lower the numbers.
- **The journal is permanent.** `evolve` has to keep reading every event type
  already stored, because rooms are rebuilt from their events. The same goes for the
  IDs of locations and facts.
- Check drawings by looking at them (`/art.html`), not only with tests.
- fast-check 5's `assert` returns a promise. Await it, or a failing property can
  be reported on the wrong test.
