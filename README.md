<img src="assets/icon.svg" width="64" height="64" alt="">

# Bad Witness

A browser party game for 4 to 8 people on a voice call. Everyone watches the same
cartoon crime once, then the group files a police report from memory. One player
is the accomplice and is lying. Everyone else is honest, but each of them
remembers one or two things that did not happen.

People watching a stream can join as the jury and vote together as one more witness.

Playable at <https://badwitness.subcult.tv>, not yet playtested. [docs/plan.md](docs/plan.md) has the
rules, the architecture and what comes after the test.

## Run it

You need Node.js 26, pnpm and Docker.

```sh
pnpm install
docker run -d --name bad-witness-dev-pg -e POSTGRES_PASSWORD=dev \
  -p 127.0.0.1:55439:5432 postgres:18-alpine
DATABASE_URL=postgres://postgres:dev@127.0.0.1:55439/postgres pnpm start
pnpm dev:web   # in a second terminal, then open http://127.0.0.1:5195
```

`http://127.0.0.1:5195/art.html` shows every drawing. Add
`?at=platform&seed=anything&t=7400` to see one moment of a crime, in milliseconds,
and `&set={"clock":"3 o'clock"}` to choose what happened.

## Check it

```sh
pnpm exec playwright install --only-shell chromium   # once
pnpm verify   # types, unit and server tests, then browsers play whole rounds
              # and measure whether every fact can be seen
```

The server and browser tests need the database above. `SHOTS=/some/folder pnpm
test:e2e` keeps a picture of every screen.

## Where things are

| Folder | What it holds |
|---|---|
| `packages/game` | Locations and their facts, who sees what, the round rules. No input or output. |
| `server` | WebSocket server and the PostgreSQL journal for each room |
| `web` | Player screens, the OBS page, the jury page and the drawings |
| `e2e` | Whole rounds in real browsers, with and without a jury |
| `deploy` | How the public site runs on Almaz |

A crime happens at a location. The street is code: its facts are in
`packages/game/src/facts.ts` and its drawings in `web/src/art/Street.tsx`. Every
other location is one file in `packages/game/src/locations`, described by the types in
`packages/game/src/locations.ts` and listed there. `pnpm verify` says what is
missing from it and which answers people could not tell apart.

## Twitch login

Lets a streamer limit the jury to followers or subscribers. It is off until these
three are set:

| Variable | Value |
|---|---|
| `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET` | From an application registered at <https://dev.twitch.tv/console/apps> |
| `PUBLIC_URL` | Where the site is, such as `https://badwitness.subcult.tv` |

Give the application the redirect address `<PUBLIC_URL>/api/twitch/callback`. On
Almaz the ID and secret go in `/srv/apps/bad-witness/.env`, and
`deploy/compose.yml` sets the address. Tests use a fake Twitch and need none of this.

## Deploy

`deploy/deploy.sh` builds the current commit on Almaz, starts it and checks the
public page. `deploy/deploy.sh <tag>` goes back to an earlier one. The route is
`deploy/bad-witness.Caddyfile`, copied to Almaz's Caddy by hand. Rounds in
progress survive a restart. The database is not backed up: it holds rooms for a
week, and results without names.
