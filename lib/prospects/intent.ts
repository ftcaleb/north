/**
 * Sorts a prospect's reply by plain keyword rules (no AI key), the same way the Desk's suggested replies work.
 * Order matters: "not interested" must be read as a no before "interested" is read as a yes. A reply that fits
 * nothing is treated as hot, so a real lead is never missed.
 */
export type Intent = "stop" | "away" | "later" | "report" | "hot";

const STOP = /\b(stop|unsubscribe|remove (me|us)|take (me|us) off|not interested|no thanks|no thank you|don'?t (contact|email)|do not (contact|email)|leave us alone)\b/i;
const AWAY = /(out of (the )?office|on (annual )?leave|automatic reply|auto-?reply|away until|currently away|delivery (status|failure)|undeliverable|mailbox (is )?full)/i;
const LATER = /\b(not (right )?now|maybe later|next year|in the new year|after the holidays|(in|after) (january|february|march)|not at the moment|busy right now|get back to you)\b/i;
const REPORT = /\b(send (it|the report|that|over)|yes,? please|please send|sure,? send|go ahead|i'?d like (the|to see)|happy to (see|have) (it|the report)|report)\b/i;

export function replyIntent(text: string): Intent {
  const t = (text || "").replace(/\s+/g, " ").trim().slice(0, 2000);
  if (AWAY.test(t)) return "away";
  if (STOP.test(t)) return "stop";
  if (LATER.test(t)) return "later";
  if (REPORT.test(t)) return "report";
  return "hot";
}
