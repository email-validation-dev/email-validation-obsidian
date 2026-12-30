// The Obsidian plugin: checks the email addresses in the properties a person names, in the notes they select, after
// showing the cost. It never writes to a checked note. The key stays in Obsidian's secret storage, outside the vault.
import {
  type App,
  type Menu,
  Modal,
  Notice,
  normalizePath,
  Plugin,
  PluginSettingTab,
  requestUrl,
  SecretComponent,
  Setting,
  type TAbstractFile,
  TFile,
} from 'obsidian';
import {
  ADVICE,
  type Answer,
  addressKey,
  check,
  count,
  evRegion,
  type Failure,
  ORIGINS,
  type Post,
  REGION_HELP,
} from './core.ts';
import {
  companionText,
  type Found,
  findIn,
  fromKept,
  type Kept,
  keep,
  keptName,
  propertyNames,
  type Row,
  renewed,
} from './notes.ts';

const MOST_AT_ONCE = 200;
const WAIT_MS = 30_000;

interface Settings {
  properties: string;
  /** The name of the secret that holds the key, never the key. */
  secretName: string;
  region?: string;
  companion: boolean;
  folder: string;
  kept: Record<string, Kept>;
}
const DEFAULTS: Settings = { properties: 'email', secretName: '', companion: false, folder: 'Email checks', kept: {} };

interface Note {
  readonly file: TFile;
  readonly found: readonly Found[];
}

const post: Post = async (url, headers, body) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), WAIT_MS);
  });
  try {
    const { status, text } = await Promise.race([
      requestUrl({ url, method: 'POST', headers, body, throw: false }),
      late,
    ]);
    return { status, text };
  } finally {
    clearTimeout(timer);
  }
};

export default class EmailValidationPlugin extends Plugin {
  settings: Settings = { ...DEFAULTS, kept: {} };
  private busy = false;
  /** Checked again in a run that stopped: the next "again" goes on with the rest. In memory only. */
  private readonly askedAgain = new Set<string>();
  private gone = false;

  override async onload(): Promise<void> {
    const saved = (await this.loadData()) as Partial<Settings> | null;
    this.settings = { ...DEFAULTS, ...saved, kept: { ...saved?.kept } };
    this.addSettingTab(new SettingsTab(this.app, this));
    this.addCommand({
      id: 'check-current-note',
      name: 'Check the email properties of this note',
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        if (file?.extension !== 'md') return false;
        if (!checking) void this.start([file]);
        return true;
      },
    });
    const offer = (menu: Menu, files: TAbstractFile[]) => {
      const notes = files.filter((file): file is TFile => file instanceof TFile && file.extension === 'md');
      if (notes.length === 0) return;
      menu.addItem((item) =>
        item
          .setTitle('Check email properties')
          .setIcon('mail-check')
          .onClick(() => this.start(notes)),
      );
    };
    this.registerEvent(this.app.workspace.on('file-menu', (menu, file) => offer(menu, [file])));
    this.registerEvent(this.app.workspace.on('files-menu', offer));
  }

  override onunload(): void {
    this.gone = true;
  }

  private folder(): string {
    return normalizePath(this.settings.folder.trim() || DEFAULTS.folder);
  }

  /** Reads the notes and asks before anything is sent. */
  async start(files: readonly TFile[]): Promise<void> {
    if (this.busy) {
      new Notice('An email check is running. Wait until it ends.');
      return;
    }
    const names = propertyNames(this.settings.properties);
    const notes: Note[] = files
      .filter((file) => !file.path.startsWith(`${this.folder()}/`))
      .map((file) => ({ file, found: findIn(this.app.metadataCache.getFileCache(file)?.frontmatter, names) }))
      .filter(({ found }) => found.length > 0);
    const addresses = new Map<string, string>();
    for (const { address } of notes.flatMap(({ found }) => found))
      if (address) addresses.set(addressKey(address), address);
    if (addresses.size === 0) {
      new Notice(`No email address in the properties: ${names.join(', ') || 'none named in the settings'}.`);
      return;
    }
    const region = evRegion(this.settings.region);
    if (!region) {
      new Notice(REGION_HELP);
      return;
    }
    const key = this.settings.secretName ? this.app.secretStorage.getSecret(this.settings.secretName)?.trim() : '';
    if (!key) {
      new Notice('Choose your API key in the settings of Email Validation first.');
      return;
    }
    const look = async () => {
      const known = new Map<string, Answer>();
      const asked = new Map<string, Answer>();
      for (const [name, address] of addresses) {
        const hash = await keptName(address, region);
        const answer = fromKept(this.settings.kept[hash], Date.now());
        if (!answer) continue;
        known.set(name, answer);
        if (this.askedAgain.has(hash)) asked.set(name, answer);
      }
      return { known, asked };
    };
    const { known, asked } = await look();
    new CostModal(this.app, notes.length, addresses.size, known.size, asked.size, async (again) => {
      const now = await look();
      // a day has passed while the window was open: the cost is another one
      if (now.known.size !== known.size || now.asked.size !== asked.size) return this.start(files);
      return this.run(notes, addresses, now.known, again ? now.asked : now.known, again, region, key);
    }).open();
  }

  private async run(
    notes: readonly Note[],
    addresses: ReadonlyMap<string, string>,
    known: ReadonlyMap<string, Answer>,
    /** The answers that are not asked for again in this run. */
    left: ReadonlyMap<string, Answer>,
    again: boolean,
    region: 'us' | 'eu',
    key: string,
  ): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const latest = new Map(left);
    const failures = new Map<string, string>();
    let stopped: string | null = null;
    try {
      for (const [name, address] of addresses) {
        if (left.has(name)) continue;
        if (this.gone) return;
        const answer: Answer | Failure = await check(post, ORIGINS[region], key, address);
        if ('failed' in answer) {
          failures.set(name, answer.failed);
          if (!answer.stop) continue;
          stopped = answer.failed;
          break;
        }
        latest.set(name, answer);
        // at once: what is paid for is kept even when Obsidian is closed in the middle
        const hash = await keptName(address, region);
        keep(this.settings.kept, hash, answer, Date.now());
        if (again) this.askedAgain.add(hash);
        await this.saveData(this.settings);
      }
      if (again && !stopped) this.askedAgain.clear();
      const rows = notes.map(({ file, found }) => ({
        file,
        rows: found.map((one): Row => {
          if (!one.address) return { found: one, result: 'this is not one plain email address' };
          const name = addressKey(one.address);
          const answer = latest.get(name) ?? known.get(name);
          return { found: one, result: answer ?? failures.get(name) ?? 'the check stopped before it' };
        }),
      }));
      const problems = this.settings.companion ? await this.writeCompanions(rows) : [];
      new ResultModal(this.app, rows, stopped, problems).open();
    } finally {
      this.busy = false;
    }
  }

  /** One companion note for each note with an answer. Returns what could not be written. */
  private async writeCompanions(notes: readonly { file: TFile; rows: readonly Row[] }[]): Promise<string[]> {
    const problems: string[] = [];
    for (const { file, rows } of notes) {
      if (!rows.some(({ result }) => typeof result !== 'string')) continue;
      const path = normalizePath(`${this.folder()}/${file.path.replace(/\.md$/, '')} (email check).md`);
      const part = companionText(this.app.fileManager.generateMarkdownLink(file, path), rows);
      try {
        const there = this.app.vault.getAbstractFileByPath(path);
        if (there instanceof TFile) {
          let ours = true;
          await this.app.vault.process(there, (data) => {
            const next = renewed(data, part);
            ours = next !== null;
            return next ?? data;
          });
          if (!ours) problems.push(`${path}: the marks of our part are gone, so it was left as it is.`);
          continue;
        }
        await this.makeFolders(path);
        await this.app.vault.create(path, `${part}\n`);
      } catch {
        problems.push(`${path}: could not be written.`);
      }
    }
    return problems;
  }

  private async makeFolders(path: string): Promise<void> {
    const parts = path.split('/').slice(0, -1);
    for (let n = 1; n <= parts.length; n++) {
      const folder = parts.slice(0, n).join('/');
      if (!this.app.vault.getAbstractFileByPath(folder)) await this.app.vault.createFolder(folder);
    }
  }
}

const paragraph = (parent: HTMLElement, text: string): HTMLElement => {
  const p = parent.ownerDocument.createElement('p');
  p.textContent = text;
  parent.appendChild(p);
  return p;
};

/** What it costs, before anything is sent. */
class CostModal extends Modal {
  private again = false;
  private readonly notes: number;
  private readonly addresses: number;
  private readonly known: number;
  private readonly asked: number;
  private readonly go: (again: boolean) => unknown;

  constructor(
    app: App,
    notes: number,
    addresses: number,
    known: number,
    asked: number,
    go: (again: boolean) => unknown,
  ) {
    super(app);
    this.notes = notes;
    this.addresses = addresses;
    this.known = known;
    this.asked = asked;
    this.go = go;
  }

  override onOpen(): void {
    this.contentEl.replaceChildren();
    this.titleEl.textContent = 'Check email addresses';
    const cost = this.addresses - (this.again ? this.asked : this.known);
    paragraph(this.contentEl, `${count(this.addresses, 'address', 'addresses')} in ${count(this.notes, 'note')}.`);
    if (this.known > 0) {
      paragraph(this.contentEl, `${this.known} already checked. A full mailbox and a catch-all count for 24 hours.`);
      new Setting(this.contentEl)
        .setName('Check those again too')
        .setDesc('Each one costs a credit again.')
        .addToggle((toggle) =>
          toggle.setValue(this.again).onChange((value) => {
            this.again = value;
            this.onOpen();
          }),
        );
      if (this.again && this.asked > 0)
        paragraph(
          this.contentEl,
          `${this.asked} of them were checked again before the last run stopped, and are left out.`,
        );
    }
    if (cost > MOST_AT_ONCE) {
      paragraph(this.contentEl, `One run checks ${MOST_AT_ONCE} addresses at most. Select fewer notes.`);
      return;
    }
    paragraph(
      this.contentEl,
      cost === 0
        ? 'This costs nothing.'
        : `This uses up to ${count(cost, 'credit')} of your account. Only the addresses are sent to email-validation.org.`,
    );
    new Setting(this.contentEl)
      .addButton((button) =>
        button
          .setButtonText(cost === 0 ? 'Show the answers' : `Check ${count(cost, 'address', 'addresses')}`)
          .setCta()
          .onClick(() => {
            this.close();
            return this.go(this.again);
          }),
      )
      .addButton((button) => button.setButtonText('Cancel').onClick(() => this.close()));
  }

  override onClose(): void {
    this.contentEl.replaceChildren();
  }
}

class ResultModal extends Modal {
  private readonly notes: readonly { file: TFile; rows: readonly Row[] }[];
  private readonly stopped: string | null;
  private readonly problems: readonly string[];

  constructor(
    app: App,
    notes: readonly { file: TFile; rows: readonly Row[] }[],
    stopped: string | null,
    problems: readonly string[],
  ) {
    super(app);
    this.notes = notes;
    this.stopped = stopped;
    this.problems = problems;
  }

  override onOpen(): void {
    this.titleEl.textContent = 'Email check';
    if (this.stopped) paragraph(this.contentEl, `The check stopped: ${this.stopped}`);
    for (const { file, rows } of this.notes) {
      const list = this.contentEl.ownerDocument.createElement('ul');
      paragraph(this.contentEl, file.basename);
      this.contentEl.appendChild(list);
      for (const { found, result } of rows) {
        const item = list.ownerDocument.createElement('li');
        item.textContent =
          typeof result === 'string'
            ? `${found.value}: not checked, ${result}`
            : `${found.value}: ${ADVICE[result.action]} (${result.status}, ${result.reason}, ${result.checkedAt})` +
              (result.suggestion ? ` Did you mean ${result.suggestion}?` : '');
        list.appendChild(item);
      }
    }
    for (const problem of this.problems) paragraph(this.contentEl, problem);
  }

  override onClose(): void {
    this.contentEl.replaceChildren();
  }
}

class SettingsTab extends PluginSettingTab {
  private readonly plugin: EmailValidationPlugin;

  constructor(app: App, plugin: EmailValidationPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  override display(): void {
    const { containerEl, plugin } = this;
    const save = () => plugin.saveData(plugin.settings);
    containerEl.replaceChildren();
    new Setting(containerEl)
      .setName('API key')
      .setDesc(
        'Kept in the secret storage of Obsidian on this device, not in your vault. Use a key with a daily credit cap.',
      )
      .addComponent((el) =>
        new SecretComponent(this.app, el).setValue(plugin.settings.secretName).onChange((value) => {
          plugin.settings.secretName = value ?? '';
          return save();
        }),
      );
    new Setting(containerEl)
      .setName('Properties to check')
      .setDesc(
        'The names of the note properties that hold email addresses, separated by commas. No other text is read.',
      )
      .addText((text) =>
        text.setValue(plugin.settings.properties).onChange((value) => {
          plugin.settings.properties = value;
          return save();
        }),
      );
    new Setting(containerEl)
      .setName('Region')
      .setDesc('EU: the addresses are checked and the results stored in the EU.')
      .addDropdown((dropdown) =>
        dropdown
          .addOption('us', 'US')
          .addOption('eu', 'EU')
          .setValue(evRegion(plugin.settings.region) ?? '')
          .onChange((value) => {
            plugin.settings.region = value;
            return save();
          }),
      );
    new Setting(containerEl)
      .setName('Write a companion note')
      .setDesc(
        'Records the results in a note of its own that links back. It holds the addresses. The checked note stays as it is.',
      )
      .addToggle((toggle) =>
        toggle.setValue(plugin.settings.companion).onChange((value) => {
          plugin.settings.companion = value;
          return save();
        }),
      );
    new Setting(containerEl).setName('Folder for companion notes').addText((text) =>
      text.setValue(plugin.settings.folder).onChange((value) => {
        plugin.settings.folder = value;
        return save();
      }),
    );
    new Setting(containerEl)
      .setName('Forget earlier answers')
      .setDesc('The plugin keeps each answer without the address, so that it is not paid for again.')
      .addButton((button) =>
        button.setButtonText('Forget').onClick(async () => {
          plugin.settings.kept = {};
          await save();
          new Notice('Earlier answers are forgotten.');
        }),
      );
  }
}
