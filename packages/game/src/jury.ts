import type { FactId } from "./facts.ts";
import { hasJury, plurality, RuleError, type Room } from "./room.ts";

/** What the jury votes on besides the questions in the report. */
export const WHO = "accomplice";

/** Who may vote on a jury that asks for a Twitch login. */
export type JuryRule = {
  who: "twitch" | "followers" | "subscribers";
  channel: { id: string; login: string; name: string };
};

/** How the jury voted as one voter. Tied or unanswered questions are missing. */
export type JuryBallot = { picks: Partial<Record<FactId, string>>; accused: string | null };
export type VoteCount = { question: string; option: string; count: number };

/**
 * Throws unless a viewer may cast this vote now. Every vote stays open until the
 * jury phase ends, because viewers hear the players some seconds late.
 */
export function checkVote(room: Room, question: string, option: string, now: number): void {
  if (!hasJury(room)) throw new RuleError("NO_JURY", "The jury joins the next round.");
  const { phase, deadline } = room;
  const naming = phase === "accuse" || phase === "jury";
  const open = question === WHO ? naming : naming || phase === "report";
  if (!open || (phase === "jury" && deadline !== null && now >= deadline)) {
    throw new RuleError("WRONG_PHASE", "The jury is not voting on that now.");
  }
  const options = question === WHO ? room.roundPlayers : room.dealt?.questions.find((q) => q.fact === question)?.options;
  if (!options?.includes(option)) throw new RuleError("BAD_PICK", "That is not one of the answers.");
}

/** Turns counted votes into one ballot. Votes were checked when they were cast. */
export function ballotFrom(counts: readonly VoteCount[]): JuryBallot {
  const byQuestion = new Map<string, Map<string, number>>();
  for (const { question, option, count } of counts) {
    byQuestion.set(question, (byQuestion.get(question) ?? new Map<string, number>()).set(option, count));
  }
  const ballot: JuryBallot = { picks: {}, accused: null };
  for (const [question, options] of byQuestion) {
    const answer = plurality(options);
    if (answer === null) continue;
    if (question === WHO) ballot.accused = answer;
    else ballot.picks[question as FactId] = answer;
  }
  return ballot;
}
