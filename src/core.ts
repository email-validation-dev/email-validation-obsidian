// What the Obsidian plugin and the Miro app share: which text is an address, one paid check, and how long its answer
// counts. No platform here. Nothing is written to a console, and no error text holds the key or an address.

/** Where a check goes, by region. */
export const ORIGINS = {
  us: 'https://api.email-validation.org',
  eu: 'https://api-eu.email-validation.org',
} as const;

export const STATUSES = ['valid', 'invalid', 'catch_all', 'unknown', 'disposable'] as const;
export type Status = (typeof STATUSES)[number];
export const ACTIONS = ['send', 'send_with_caution', 'remove', 'retry_later'] as const;
export type Action = (typeof ACTIONS)[number];

/** Our advice, in words for people. */
export const ADVICE: Readonly<Record<Action, string>> = {
  send: 'Safe to send',
  send_with_caution: 'Send with caution',
  remove: 'Do not send',
  retry_later: 'No clear answer yet: check again later',
};

export interface Answer {
  readonly status: Status;
  readonly action: Action;
  readonly reason: string;
  /** When our service checked the address (ISO 8601, UTC). */
  readonly checkedAt: string;
  /** Another address our service suggests, or null. */
  readonly suggestion: string | null;
}

/** No result: what to tell the person. `stop`: the next address would meet the same. */
export interface Failure {
  readonly failed: string;
  readonly stop: boolean;
}

/** The region a setting names. Not set is `us`; `us` and `eu` count in any case, with spaces around. Null for any other
 * value, a blank one too: then nothing is checked. */
export function evRegion(value: unknown): 'us' | 'eu' | null {
  if (value === undefined) return 'us';
  const named = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return named === 'us' || named === 'eu' ? named : null;
}

export const REGION_HELP = 'The region must be us or eu. Nothing was checked.';

/** One plain address and nothing else: no name around it, no link, no list. */
export function isAddress(text: string): boolean {
  return (
    text.length <= 254 && /^[^\s@<>()[\]",;:\\]+@[^\s@<>()[\]",;:\\/?#=&]+\.[^\s@<>()[\]",;:\\/?#=&.]{2,}$/.test(text)
  );
}

/** True when `text` holds 12 or more characters of the API key in a row: such a value is never handed on. */
function sharesKey(text: string, key: string): boolean {
  for (let i = 0; i + 12 <= key.length; i++) if (text.includes(key.slice(i, i + 12))) return true;
  return false;
}

/** The key of a kept answer. */
export function addressKey(value: string): string {
  const text = value.trim();
  const at = text.lastIndexOf('@') + 1;
  const name = text.slice(0, at).replace(/[A-Z]/g, (c) => c.toLowerCase());
  const domain = text.slice(at).replace(/[^\u0530-\u1dff\u1f00-\uffff]+/g, (typed) => typed.toLowerCase());
  const own = domain.includes('\u03c2') || domain !== domain.normalize('NFC');
  return name + (own ? `${text.slice(at)} ` : domain);
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** A full mailbox and a catch-all can change soon: such an answer counts for a day at most. */
export const countsForADay = (answer: { status: string; reason: string }): boolean =>
  answer.reason === 'mailbox_full' || answer.status === 'catch_all';

/** Whether a kept answer still counts. An unclear answer never does. */
export function stillCounts(answer: { status: string; reason: string }, keptAt: number, now: number): boolean {
  if (answer.status === 'unknown' || !Number.isFinite(keptAt)) return false;
  return !countsForADay(answer) || now - keptAt < DAY_MS;
}

/** Sends one POST and gives the answer's code and text. Must not follow a redirect to another host. */
export type Post = (
  url: string,
  headers: Record<string, string>,
  body: string,
) => Promise<{ status: number; text: string }>;

const oneOf = <T extends string>(list: readonly T[], value: unknown): value is T => list.includes(value as T);

function object(text: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(text);
    return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function failure(status: number, text: string): Failure {
  const error = object(text)['error'] as { code?: unknown } | null | undefined;
  const stop = (failed: string): Failure => ({ failed, stop: true });
  if (status === 400) return { failed: 'Our service could not read this address.', stop: false };
  if (status === 401) return stop('The API key was not accepted.');
  if (status === 402) return stop('Your account has no credits left.');
  if (error?.code === 'key_daily_cap') return stop('The API key has reached its daily credit cap.');
  if (error?.code === 'forbidden_origin') return stop('The API key does not allow the web address this app runs on.');
  if (status === 403) return stop('The API key may not check addresses.');
  if (status === 429) return stop('Too many checks right now. Try again in a minute.');
  return stop(`Our service gave no result (HTTP ${status}). The check may have used a credit.`);
}

/** One check. It is never sent a second time by itself: a lost answer may have been paid for. */
export async function check(post: Post, origin: string, key: string, email: string): Promise<Answer | Failure> {
  let reply: { status: number; text: string };
  try {
    reply = await post(
      `${origin}/v1/validate`,
      { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      JSON.stringify({ email: email.trim() }),
    );
  } catch {
    return { failed: 'No answer from our service. The check may have used a credit.', stop: true };
  }
  if (reply.status !== 200) return failure(reply.status, reply.text);
  const { status, action, reason, processed_at: at, did_you_mean: other } = object(reply.text);
  // words and a time of our own form only: nothing else of an answer is ever shown or written
  const word = typeof reason === 'string' && /^[a-z_]{1,64}$/.test(reason);
  const time = typeof at === 'string' && /^\d{4}-\d\d-\d\dT[\d:.]{8,18}Z$/.test(at);
  if (!oneOf(STATUSES, status) || !oneOf(ACTIONS, action) || !word || !time) {
    return { failed: 'The answer could not be read. The check may have used a credit.', stop: true };
  }
  const suggestion = typeof other === 'string' && isAddress(other) && !sharesKey(other, key) ? other : null;
  return { status, action, reason, checkedAt: at, suggestion };
}

/** "1 address", "3 addresses". */
export const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
