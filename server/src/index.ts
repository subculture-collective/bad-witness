import { Hub } from "./hub.ts";
import { createGameServer } from "./server.ts";
import { Store } from "./store.ts";

const KEEP_ROOMS_DAYS = 7;

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is not set");
const port = Number(process.env.PORT ?? 3095);
const host = process.env.HOST ?? "127.0.0.1";

const store = new Store(databaseUrl);
await store.migrate();
const hub = new Hub(store);
await hub.resume();

const server = createGameServer({
  hub, store, webDir: process.env.WEB_DIR, clientIpHeader: process.env.CLIENT_IP_HEADER,
});
server.listen(port, host, () => console.log(`Bad Witness is listening on ${host}:${port}`));

const cleanUp = () =>
  store.deleteStaleRooms(KEEP_ROOMS_DAYS).then(
    (codes) => hub.forget(codes),
    (error: unknown) => console.error("could not delete old rooms:", error),
  );
void cleanUp();
setInterval(cleanUp, 60 * 60_000).unref();

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, async () => {
    server.close();
    server.closeAllConnections();
    await hub.close();
    await store.close();
    process.exit(0);
  });
}
