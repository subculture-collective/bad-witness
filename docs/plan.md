# Bad Witness: build plan

Status: steps 1 to 6 built, 2026-12-24. The playtest is next. Rules marked *tune* are starting values to
adjust after the playtest.

## Goal

Six friends on a voice call open a link, watch the same cartoon crime, and argue
about what they saw. One of them is the accomplice and is lying. Everyone else
is honest and partly wrong.

## One round

| Phase | Length (*tune*) | What happens |
|---|---|---|
| Lobby | open | 4 to 8 players join by code or QR. Designed around 6. |
| Role | 10 s | Each player holds a button to see their role. |
| Watch | 20 s | The whole crime plays once. Nothing is highlighted and there is no rewatching. |
| Report | 3 min | Six questions appear. Players argue and pick answers. |
| Accuse | 45 s | Everyone votes for the accomplice. |
| Replay | open | The true crime plays beside each player's version. |

### Scenes and variations

- A scene is a list of facts: who is present, what they wear and carry, what
  color each thing is, what happens and in which order. The browser draws and
  animates it from those facts. There is no video.
- Scenes are assembled from a pool of parts with assigned colors. A scene has at
  least 20 facts that could be asked about. Six are asked.
- Players learn the questions only after the crime ends.
- Background objects get as much color and movement as evidence, so neither one
  hints at what will be asked.
- Four of the six questions have a false version in play (*tune*). Players are
  not told which.
- Every innocent player has one or two wrong details and is not told. They know
  from the rules that this happens to everyone.
- Two or more innocent players may share the same false detail.
- A changed fact is changed everywhere in that player's scene.
- **Solvable by rule:** with `i` innocent players, at most `floor((i - 1) / 2)`
  of them see a false version of any one fact. The truth always has more
  innocent witnesses than the false version.

| Players | Innocent | Most who share a false detail | Worst split, with the accomplice lying |
|---|---|---|---|
| 4 | 3 | 1 | 2 to 2 |
| 5 | 4 | 1 | 3 to 2 |
| 6 | 5 | 2 | 3 to 3 |
| 7 | 6 | 2 | 4 to 3 |
| 8 | 7 | 3 | 4 to 4 |

### The accomplice

- Sees the true scene.
- Has a case file during the report: the true answers, and the false versions in
  play without the names of who saw them.
- The case file sits behind a hold-to-view button on the same screen everyone
  uses to pick answers, so looking at the screen is not a tell.

### Report and result

- Picks are public and can change until time runs out. The most popular answer
  is filed. A tie or no picks counts as wrong.
- The accomplice wins only if at least two answers are wrong **and** they are not
  the single most accused player. Otherwise the witnesses win (*tune*).

## Look

Goofy paper-cutout animals in a noir city: rain, window blinds, long shadows,
torn edges and visible paper grain, in full color. Each color in the palette has
a name shown on answer buttons and differs from the others in lightness as well
as hue, so color-blind players can take part.

## Streaming

- `/r/<code>/stage` is a page for an OBS browser source. It shows the timer,
  report, public picks, votes and final replay. It never receives a secret.
- During the watch phase it shows a curtain, not the crime.
- Roles and the case file appear only while a button is held.

## Architecture

- **TypeScript workspace with pnpm:** `packages/game` (rules and scenes, no I/O),
  `server` (Node, `ws`, `pg`, `zod`), `web` (Vite, React, SVG).
- **Rooms are durable.** PostgreSQL holds an append-only journal of events for
  each room. State is rebuilt from it after a restart. This follows Roberts
  Rules ADRs 0004 and 0005.
- **Timers are stored as deadlines,** not running clocks. After a restart the
  server finishes any phase whose deadline has passed.
- **Players reconnect** to the same seat with a random token kept in the browser.
- **The server decides what each client may know.** Every message goes through
  one projection function per audience: innocent player, accomplice or stage. A
  player's scene arrives with no sign that it was altered.
- **Retention:** rooms and player names are deleted after 7 days. Results without
  names are kept for tuning.

A player can still screenshot their own scene. That is accepted for games between
friends and has to be revisited before public matchmaking.

## Build order

1. Scene facts and the variation generator, with property tests for the rules
   above at every player count.
2. Round rules as a pure state machine.
3. Server: journal, WebSocket, reconnecting, restart recovery.
4. Scene renderer and one location. A second one follows if players start to
   learn the first.
5. Player screens for phone and computer, and the stage page.
6. Full-round browser test with six players.
7. Deploy to `badwitness.subcult.tv`.
8. Playtest with six people.

## Ready for the playtest when

- Six browsers finish a full round in an automated test.
- Restarting the server in every phase resumes the round with nothing lost.
- A closed tab rejoins the same seat.
- Tests over every phase show that no message to an innocent player or the stage
  contains a role, the truth or the existence of an alteration before the replay.
- A round has been played on a real iPhone and a real Android phone.

## What the playtest decides

Play at least five rounds with six people. Continue if they argue without being
prompted and ask for another round. Change the rules if the accomplice wins far
from 40% of rounds, if honest players cannot remember enough to disagree, or if
one kind of question is always easy.

## After the test

Planned now, built only once the core game is fun. In order:

1. **Viewer jury.** Viewers join from their own browser and get their own version
   of the crime, with its own wrong details. Together they count as one voter.
   Voting windows allow for stream delay. Needs: the stage page.
2. **Twitch login.** Optional for hosts, to open a jury for their channel and
   limit it to followers or subscribers. For viewers, one vote per account.
   Needs: the jury.
3. **More scenes and a scene editor.** First an internal editor for adding parts
   and locations without code. Opening it to players needs review and reporting
   tools for what they upload.
4. **Built-in voice.** Only if joining a Discord call proves to be an obstacle.
   Compare running our own media server with a hosted one, including cost and
   phone support.
5. **Public matchmaking.** Needs voice or text chat, accounts, reporting, bans,
   an answer to screenshots, and enough players to fill rooms.
6. **Payments.** Decide what to sell once people return to play: scene packs and
   cosmetics are candidates. Nothing sold may affect who wins.
