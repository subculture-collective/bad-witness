import type { JuryRule } from "@bad-witness/game";

/**
 * What a Twitch login brought back, read once from the address and then removed
 * from it, so nobody copies a link with their own pass in it.
 */
const arrived = new URLSearchParams(location.hash.slice(1));
if (arrived.has("login") || arrived.has("pass")) history.replaceState(null, "", location.pathname);

export const loginResult = arrived.get("login");
export const LOGIN_PROBLEMS: Record<string, string> = {
  failed: "Twitch login did not work. Try again.",
  cancelled: "You did not finish logging in to Twitch.",
  expired: "That login took too long. Go back to your room or jury and try again.",
  "no-subscribers": "Your Twitch channel cannot have subscribers yet. Choose followers instead.",
};

const passKey = (juryCode: string) => `bad-witness:pass:${juryCode}`;

/** The pass this browser got for logging in to one jury. */
export function storedPass(juryCode: string): string | null {
  const fresh = arrived.get("pass");
  try {
    if (fresh) localStorage.setItem(passKey(juryCode), fresh);
    return fresh ?? localStorage.getItem(passKey(juryCode));
  } catch {
    return fresh;
  }
}

/** Goes to Twitch. Returns a message if that did not work. */
export async function logIn(request: { jury: string } | { room: string; token: string; who: JuryRule["who"] }): Promise<string> {
  const failed = LOGIN_PROBLEMS.failed!;
  try {
    const res = await fetch("/api/twitch/login", { method: "POST", body: JSON.stringify(request) });
    const body = (await res.json()) as { url?: string; error?: string };
    if (!body.url) return body.error ?? failed;
    location.assign(body.url);
    return "";
  } catch {
    return failed;
  }
}
