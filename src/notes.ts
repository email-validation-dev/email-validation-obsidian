// The parts of the Obsidian plugin that need no Obsidian: which addresses the notes name, what is kept, and the text of a
// companion note.
import { type Action, ADVICE, type Answer, addressKey, isAddress, stillCounts } from './core.ts';

/** One value of one named property. `address` is null when the value is not one plain address: it is never sent. */
export interface Found {
  readonly property: string;
  readonly value: string;
  readonly address: string | null;
}

/** The names a person typed in the settings, comma separated. */
export function propertyNames(setting: string): string[] {
  return setting
    .split(',')
    .map((name) => name.trim())
    .filter((name) => name !== '');
}

/** The values of the named properties, and of no other. A list property gives each of its entries. */
export function findIn(frontmatter: Readonly<Record<string, unknown>> | undefined, names: readonly string[]): Found[] {
  const found: Found[] = [];
  for (const [property, held] of Object.entries(frontmatter ?? {})) {
    if (!names.some((name) => name.toLowerCase() === property.toLowerCase())) continue;
    for (const one of Array.isArray(held) ? held : [held]) {
      if (one === null || one === undefined || one === '') continue;
      const value = typeof one === 'string' ? one.trim() : '';
      found.push({ property, value: value || 'not a text', address: isAddress(value) ? value : null });
    }
  }
  return found;
}

/** What the plugin remembers of an answer: no address and no suggestion, only under a hash. */
export interface Kept {
  readonly status: string;
  readonly action: string;
  readonly reason: string;
  readonly checkedAt: string;
  readonly keptAt: number;
}

export const MOST_KEPT = 5000;

/** The name of a kept answer: a SHA-256 of the address and the region, so an answer of the US never stands for the EU. */
export async function keptName(address: string, region: 'us' | 'eu'): Promise<string> {
  const bytes = new TextEncoder().encode(`${region}\n${addressKey(address)}`);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function fromKept(kept: Kept | undefined, now: number): Answer | null {
  if (!kept || !Object.hasOwn(ADVICE, kept.action) || !stillCounts(kept, kept.keptAt, now)) return null;
  const { status, action, reason, checkedAt } = kept;
  return { status: status as Answer['status'], action: action as Action, reason, checkedAt, suggestion: null };
}

/** Adds an answer; past the limit the oldest go. An unclear answer is not kept. */
export function keep(memory: Record<string, Kept>, name: string, answer: Answer, now: number): void {
  delete memory[name];
  if (answer.status === 'unknown') return;
  const { status, action, reason, checkedAt } = answer;
  memory[name] = { status, action, reason, checkedAt, keptAt: now };
  const names = Object.keys(memory);
  for (const old of names.slice(0, Math.max(0, names.length - MOST_KEPT))) delete memory[old];
}

export const START = '%% email-check:start %%';
export const END = '%% email-check:end %%';

export interface Row {
  readonly found: Found;
  /** The answer, or why there is none. */
  readonly result: Answer | string;
}

/** Text that cannot become a link, a tag, a comment or a second column. */
const plain = (text: string): string => text.replace(/[\r\n]+/g, ' ').replace(/[\\`*_{}[\]<>()#|~$%=^!]/g, '\\$&');

/** Our part of a companion note: a link back to the note, and one line for each address. */
export function companionText(link: string, rows: readonly Row[]): string {
  const lines = rows.map(({ found, result }) => {
    const cells =
      typeof result === 'string'
        ? [`Not checked: ${plain(result)}`, '', '', '', '']
        : [
            ADVICE[result.action],
            plain(result.status),
            plain(result.reason),
            plain(result.checkedAt),
            result.suggestion ? plain(result.suggestion) : '',
          ];
    return `| ${[plain(found.property), plain(found.value), ...cells].join(' | ')} |`;
  });
  return [
    START,
    `Email check of ${link}. A full mailbox and a catch-all count for 24 hours. The next check writes this part again.`,
    '',
    '| Property | Address | What to do | Status | Reason | Checked at | Did you mean |',
    '|---|---|---|---|---|---|---|',
    ...lines,
    END,
  ].join('\n');
}

/** The note with our part renewed and everything around it as it was; null when our part is not in it exactly once. */
export function renewed(data: string, part: string): string | null {
  const start = data.indexOf(START);
  const end = data.indexOf(END);
  if (start < 0 || end < start || data.indexOf(START, start + 1) >= 0 || data.indexOf(END, end + 1) >= 0) return null;
  return data.slice(0, start) + part + data.slice(end + END.length);
}
