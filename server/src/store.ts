import { createHash } from "node:crypto";
import pg from "pg";
import { emptyRoom, evolve, type Room, type RoomEvent } from "@bad-witness/game";

export type Loaded = { room: Room; version: number };
export type NewSeat = { playerId: string; token: string };

export class VersionConflict extends Error {}

const MIGRATIONS = [
  `create table rooms (
     code text primary key,
     version integer not null default 0,
     deadline bigint,
     touched_at timestamptz not null default now()
   );
   create table room_events (
     room_code text not null references rooms on delete cascade,
     seq integer not null,
     event jsonb not null,
     primary key (room_code, seq)
   );
   create table seats (
     room_code text not null references rooms on delete cascade,
     player_id text not null,
     token_hash bytea not null,
     primary key (room_code, player_id)
   );
   create table round_results (
     id bigint generated always as identity primary key,
     finished_at timestamptz not null default now(),
     players integer not null,
     wrong integer not null,
     caught boolean not null,
     winner text not null,
     questions jsonb not null
   );`,
];

const hash = (token: string): Buffer => createHash("sha256").update(token).digest();

export class Store {
  #pool: pg.Pool;

  constructor(connectionString: string) {
    this.#pool = new pg.Pool({ connectionString, max: 10, connectionTimeoutMillis: 5_000 });
    // An idle connection dropping (a database restart) must not take the process down.
    this.#pool.on("error", (error) => console.error("database connection lost:", error.message));
  }

  async migrate(): Promise<void> {
    await this.#transaction(async (db) => {
      await db.query("select pg_advisory_xact_lock(7203114)");
      await db.query("create table if not exists schema_version (version integer not null)");
      const { rows } = await db.query<{ version: number }>("select version from schema_version");
      const current = rows[0]?.version ?? 0;
      for (const sql of MIGRATIONS.slice(current)) await db.query(sql);
      if (rows.length === 0) await db.query("insert into schema_version values ($1)", [MIGRATIONS.length]);
      else await db.query("update schema_version set version = $1", [Math.max(current, MIGRATIONS.length)]);
    });
  }

  async ping(): Promise<void> {
    await this.#pool.query("select 1");
  }

  /** Returns false when the code is already in use. */
  async createRoom(code: string): Promise<boolean> {
    const { rowCount } = await this.#pool.query("insert into rooms (code) values ($1) on conflict do nothing", [code]);
    return rowCount === 1;
  }

  async roomExists(code: string): Promise<boolean> {
    const { rowCount } = await this.#pool.query("select 1 from rooms where code = $1", [code]);
    return rowCount === 1;
  }

  async load(code: string): Promise<Loaded | null> {
    // One statement, so the version and the events come from the same moment.
    const { rows } = await this.#pool.query<{ version: number; events: RoomEvent[] }>(
      `select r.version, coalesce(jsonb_agg(e.event order by e.seq) filter (where e.seq is not null), '[]') as events
         from rooms r left join room_events e on e.room_code = r.code
        where r.code = $1 group by r.code`,
      [code],
    );
    const row = rows[0];
    return row ? { version: row.version, room: row.events.reduce(evolve, emptyRoom()) } : null;
  }

  /** Records events, and any seat they create, in one transaction. */
  async append(code: string, expected: number, events: readonly RoomEvent[], after: Room, seat?: NewSeat): Promise<number> {
    return this.#transaction(async (db) => {
      const version = expected + events.length;
      const { rowCount } = await db.query(
        "update rooms set version = $3, deadline = $4, touched_at = now() where code = $1 and version = $2",
        [code, expected, version, after.deadline],
      );
      if (rowCount !== 1) throw new VersionConflict(code);
      for (const [index, event] of events.entries()) {
        await db.query("insert into room_events values ($1, $2, $3)", [code, expected + index + 1, JSON.stringify(event)]);
        if (event.type === "player.left") {
          await db.query("delete from seats where room_code = $1 and player_id = $2", [code, event.id]);
        }
        if (event.type === "round.finished") await this.#recordResult(db, after);
      }
      if (seat) await db.query("insert into seats values ($1, $2, $3)", [code, seat.playerId, hash(seat.token)]);
      return version;
    });
  }

  async playerForToken(code: string, token: string): Promise<string | null> {
    const { rows } = await this.#pool.query<{ player_id: string }>(
      "select player_id from seats where room_code = $1 and token_hash = $2",
      [code, hash(token)],
    );
    return rows[0]?.player_id ?? null;
  }

  async roomsOnTheClock(): Promise<string[]> {
    const { rows } = await this.#pool.query<{ code: string }>("select code from rooms where deadline is not null");
    return rows.map((row) => row.code);
  }

  /** Deletes old rooms with their names and seats. Results carry no names and stay. */
  async deleteStaleRooms(days: number): Promise<string[]> {
    const { rows } = await this.#pool.query<{ code: string }>(
      "delete from rooms where touched_at < now() - make_interval(days => $1) returning code",
      [days],
    );
    return rows.map((row) => row.code);
  }

  async close(): Promise<void> {
    await this.#pool.end();
  }

  async #recordResult(db: pg.PoolClient, room: Room): Promise<void> {
    const { dealt, result } = room;
    if (!dealt || !result) return;
    const questions = dealt.questions.map(({ fact }) => ({
      fact,
      contested: fact in dealt.falseVersions,
      right: result.filed[fact] === dealt.truth[fact],
    }));
    await db.query("insert into round_results (players, wrong, caught, winner, questions) values ($1, $2, $3, $4, $5)", [
      room.roundPlayers.length, result.wrong, result.mostAccused === dealt.accomplice, result.winner, JSON.stringify(questions),
    ]);
  }

  async #transaction<T>(work: (db: pg.PoolClient) => Promise<T>): Promise<T> {
    const db = await this.#pool.connect();
    try {
      await db.query("begin");
      const value = await work(db);
      await db.query("commit");
      return value;
    } catch (error) {
      await db.query("rollback").catch(() => {});
      throw error;
    } finally {
      db.release();
    }
  }
}
