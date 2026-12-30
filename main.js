/*! email-validation.org 1.0.3 | MIT | https://email-validation.org/docs/guides/obsidian/ */
"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

var main_exports = {};
__export(main_exports, {
  default: () => EmailValidationPlugin
});
module.exports = __toCommonJS(main_exports);
var import_obsidian = require("obsidian");

var ORIGINS = {
  us: "https://api.email-validation.org",
  eu: "https://api-eu.email-validation.org"
};
var STATUSES = ["valid", "invalid", "catch_all", "unknown", "disposable"];
var ACTIONS = ["send", "send_with_caution", "remove", "retry_later"];
var ADVICE = {
  send: "Safe to send",
  send_with_caution: "Send with caution",
  remove: "Do not send",
  retry_later: "No clear answer yet: check again later"
};
function evRegion(value) {
  if (value === void 0) return "us";
  const named = typeof value === "string" ? value.trim().toLowerCase() : "";
  return named === "us" || named === "eu" ? named : null;
}
var REGION_HELP = "The region must be us or eu. Nothing was checked.";
function isAddress(text) {
  return text.length <= 254 && /^[^\s@<>()[\]",;:\\]+@[^\s@<>()[\]",;:\\/?#=&]+\.[^\s@<>()[\]",;:\\/?#=&.]{2,}$/.test(text);
}
function sharesKey(text, key) {
  for (let i = 0; i + 12 <= key.length; i++) if (text.includes(key.slice(i, i + 12))) return true;
  return false;
}
function addressKey(value) {
  const text = value.trim();
  const at = text.lastIndexOf("@") + 1;
  const name = text.slice(0, at).replace(/[A-Z]/g, (c) => c.toLowerCase());
  const domain = text.slice(at).replace(/[^\u0530-\u1dff\u1f00-\uffff]+/g, (typed) => typed.toLowerCase());
  const own = domain.includes("ς") || domain !== domain.normalize("NFC");
  return name + (own ? `${text.slice(at)} ` : domain);
}
var DAY_MS = 24 * 60 * 60 * 1e3;
var countsForADay = (answer) => answer.reason === "mailbox_full" || answer.status === "catch_all";
function stillCounts(answer, keptAt, now) {
  if (answer.status === "unknown" || !Number.isFinite(keptAt)) return false;
  return !countsForADay(answer) || now - keptAt < DAY_MS;
}
var oneOf = (list, value) => list.includes(value);
function object(text) {
  try {
    const value = JSON.parse(text);
    return value !== null && typeof value === "object" ? value : {};
  } catch {
    return {};
  }
}
function failure(status, text) {
  const error = object(text)["error"];
  const stop = (failed) => ({ failed, stop: true });
  if (status === 400) return { failed: "Our service could not read this address.", stop: false };
  if (status === 401) return stop("The API key was not accepted.");
  if (status === 402) return stop("Your account has no credits left.");
  if (error?.code === "key_daily_cap") return stop("The API key has reached its daily credit cap.");
  if (error?.code === "forbidden_origin") return stop("The API key does not allow the web address this app runs on.");
  if (status === 403) return stop("The API key may not check addresses.");
  if (status === 429) return stop("Too many checks right now. Try again in a minute.");
  return stop(`Our service gave no result (HTTP ${status}). The check may have used a credit.`);
}
async function check(post2, origin, key, email) {
  let reply;
  try {
    reply = await post2(
      `${origin}/v1/validate`,
      { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Accept: "application/json" },
      JSON.stringify({ email: email.trim() })
    );
  } catch {
    return { failed: "No answer from our service. The check may have used a credit.", stop: true };
  }
  if (reply.status !== 200) return failure(reply.status, reply.text);
  const { status, action, reason, processed_at: at, did_you_mean: other } = object(reply.text);
  const word = typeof reason === "string" && /^[a-z_]{1,64}$/.test(reason);
  const time = typeof at === "string" && /^\d{4}-\d\d-\d\dT[\d:.]{8,18}Z$/.test(at);
  if (!oneOf(STATUSES, status) || !oneOf(ACTIONS, action) || !word || !time) {
    return { failed: "The answer could not be read. The check may have used a credit.", stop: true };
  }
  const suggestion = typeof other === "string" && isAddress(other) && !sharesKey(other, key) ? other : null;
  return { status, action, reason, checkedAt: at, suggestion };
}
var count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function propertyNames(setting) {
  return setting.split(",").map((name) => name.trim()).filter((name) => name !== "");
}
function findIn(frontmatter, names) {
  const found = [];
  for (const [property, held] of Object.entries(frontmatter ?? {})) {
    if (!names.some((name) => name.toLowerCase() === property.toLowerCase())) continue;
    for (const one of Array.isArray(held) ? held : [held]) {
      if (one === null || one === void 0 || one === "") continue;
      const value = typeof one === "string" ? one.trim() : "";
      found.push({ property, value: value || "not a text", address: isAddress(value) ? value : null });
    }
  }
  return found;
}
var MOST_KEPT = 5e3;
async function keptName(address, region) {
  const bytes = new TextEncoder().encode(`${region}
${addressKey(address)}`);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
function fromKept(kept, now) {
  if (!kept || !Object.hasOwn(ADVICE, kept.action) || !stillCounts(kept, kept.keptAt, now)) return null;
  const { status, action, reason, checkedAt } = kept;
  return { status, action, reason, checkedAt, suggestion: null };
}
function keep(memory, name, answer, now) {
  delete memory[name];
  if (answer.status === "unknown") return;
  const { status, action, reason, checkedAt } = answer;
  memory[name] = { status, action, reason, checkedAt, keptAt: now };
  const names = Object.keys(memory);
  for (const old of names.slice(0, Math.max(0, names.length - MOST_KEPT))) delete memory[old];
}
var START = "%% email-check:start %%";
var END = "%% email-check:end %%";
var plain = (text) => text.replace(/[\r\n]+/g, " ").replace(/[\\`*_{}[\]<>()#|~$%=^!]/g, "\\$&");
function companionText(link, rows) {
  const lines = rows.map(({ found, result }) => {
    const cells = typeof result === "string" ? [`Not checked: ${plain(result)}`, "", "", "", ""] : [
      ADVICE[result.action],
      plain(result.status),
      plain(result.reason),
      plain(result.checkedAt),
      result.suggestion ? plain(result.suggestion) : ""
    ];
    return `| ${[plain(found.property), plain(found.value), ...cells].join(" | ")} |`;
  });
  return [
    START,
    `Email check of ${link}. A full mailbox and a catch-all count for 24 hours. The next check writes this part again.`,
    "",
    "| Property | Address | What to do | Status | Reason | Checked at | Did you mean |",
    "|---|---|---|---|---|---|---|",
    ...lines,
    END
  ].join("\n");
}
function renewed(data, part) {
  const start = data.indexOf(START);
  const end = data.indexOf(END);
  if (start < 0 || end < start || data.indexOf(START, start + 1) >= 0 || data.indexOf(END, end + 1) >= 0) return null;
  return data.slice(0, start) + part + data.slice(end + END.length);
}

var MOST_AT_ONCE = 200;
var WAIT_MS = 3e4;
var DEFAULTS = { properties: "email", secretName: "", companion: false, folder: "Email checks", kept: {} };
var post = async (url, headers, body) => {
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("timeout")), WAIT_MS);
  });
  try {
    const { status, text } = await Promise.race([
      (0, import_obsidian.requestUrl)({ url, method: "POST", headers, body, throw: false }),
      late
    ]);
    return { status, text };
  } finally {
    clearTimeout(timer);
  }
};
var EmailValidationPlugin = class extends import_obsidian.Plugin {
  settings = { ...DEFAULTS, kept: {} };
  busy = false;
  /** Checked again in a run that stopped: the next "again" goes on with the rest. In memory only. */
  askedAgain = /* @__PURE__ */ new Set();
  gone = false;
  async onload() {
    const saved = await this.loadData();
    this.settings = { ...DEFAULTS, ...saved, kept: { ...saved?.kept } };
    this.addSettingTab(new SettingsTab(this.app, this));
    this.addCommand({
      id: "check-current-note",
      name: "Check the email properties of this note",
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        if (file?.extension !== "md") return false;
        if (!checking) void this.start([file]);
        return true;
      }
    });
    const offer = (menu, files) => {
      const notes = files.filter((file) => file instanceof import_obsidian.TFile && file.extension === "md");
      if (notes.length === 0) return;
      menu.addItem(
        (item) => item.setTitle("Check email properties").setIcon("mail-check").onClick(() => this.start(notes))
      );
    };
    this.registerEvent(this.app.workspace.on("file-menu", (menu, file) => offer(menu, [file])));
    this.registerEvent(this.app.workspace.on("files-menu", offer));
  }
  onunload() {
    this.gone = true;
  }
  folder() {
    return (0, import_obsidian.normalizePath)(this.settings.folder.trim() || DEFAULTS.folder);
  }
  /** Reads the notes and asks before anything is sent. */
  async start(files) {
    if (this.busy) {
      new import_obsidian.Notice("An email check is running. Wait until it ends.");
      return;
    }
    const names = propertyNames(this.settings.properties);
    const notes = files.filter((file) => !file.path.startsWith(`${this.folder()}/`)).map((file) => ({ file, found: findIn(this.app.metadataCache.getFileCache(file)?.frontmatter, names) })).filter(({ found }) => found.length > 0);
    const addresses = /* @__PURE__ */ new Map();
    for (const { address } of notes.flatMap(({ found }) => found))
      if (address) addresses.set(addressKey(address), address);
    if (addresses.size === 0) {
      new import_obsidian.Notice(`No email address in the properties: ${names.join(", ") || "none named in the settings"}.`);
      return;
    }
    const region = evRegion(this.settings.region);
    if (!region) {
      new import_obsidian.Notice(REGION_HELP);
      return;
    }
    const key = this.settings.secretName ? this.app.secretStorage.getSecret(this.settings.secretName)?.trim() : "";
    if (!key) {
      new import_obsidian.Notice("Choose your API key in the settings of Email Validation first.");
      return;
    }
    const look = async () => {
      const known2 = /* @__PURE__ */ new Map();
      const asked2 = /* @__PURE__ */ new Map();
      for (const [name, address] of addresses) {
        const hash = await keptName(address, region);
        const answer = fromKept(this.settings.kept[hash], Date.now());
        if (!answer) continue;
        known2.set(name, answer);
        if (this.askedAgain.has(hash)) asked2.set(name, answer);
      }
      return { known: known2, asked: asked2 };
    };
    const { known, asked } = await look();
    new CostModal(this.app, notes.length, addresses.size, known.size, asked.size, async (again) => {
      const now = await look();
      if (now.known.size !== known.size || now.asked.size !== asked.size) return this.start(files);
      return this.run(notes, addresses, now.known, again ? now.asked : now.known, again, region, key);
    }).open();
  }
  async run(notes, addresses, known, left, again, region, key) {
    if (this.busy) return;
    this.busy = true;
    const latest = new Map(left);
    const failures = /* @__PURE__ */ new Map();
    let stopped = null;
    try {
      for (const [name, address] of addresses) {
        if (left.has(name)) continue;
        if (this.gone) return;
        const answer = await check(post, ORIGINS[region], key, address);
        if ("failed" in answer) {
          failures.set(name, answer.failed);
          if (!answer.stop) continue;
          stopped = answer.failed;
          break;
        }
        latest.set(name, answer);
        const hash = await keptName(address, region);
        keep(this.settings.kept, hash, answer, Date.now());
        if (again) this.askedAgain.add(hash);
        await this.saveData(this.settings);
      }
      if (again && !stopped) this.askedAgain.clear();
      const rows = notes.map(({ file, found }) => ({
        file,
        rows: found.map((one) => {
          if (!one.address) return { found: one, result: "this is not one plain email address" };
          const name = addressKey(one.address);
          const answer = latest.get(name) ?? known.get(name);
          return { found: one, result: answer ?? failures.get(name) ?? "the check stopped before it" };
        })
      }));
      const problems = this.settings.companion ? await this.writeCompanions(rows) : [];
      new ResultModal(this.app, rows, stopped, problems).open();
    } finally {
      this.busy = false;
    }
  }
  /** One companion note for each note with an answer. Returns what could not be written. */
  async writeCompanions(notes) {
    const problems = [];
    for (const { file, rows } of notes) {
      if (!rows.some(({ result }) => typeof result !== "string")) continue;
      const path = (0, import_obsidian.normalizePath)(`${this.folder()}/${file.path.replace(/\.md$/, "")} (email check).md`);
      const part = companionText(this.app.fileManager.generateMarkdownLink(file, path), rows);
      try {
        const there = this.app.vault.getAbstractFileByPath(path);
        if (there instanceof import_obsidian.TFile) {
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
        await this.app.vault.create(path, `${part}
`);
      } catch {
        problems.push(`${path}: could not be written.`);
      }
    }
    return problems;
  }
  async makeFolders(path) {
    const parts = path.split("/").slice(0, -1);
    for (let n = 1; n <= parts.length; n++) {
      const folder = parts.slice(0, n).join("/");
      if (!this.app.vault.getAbstractFileByPath(folder)) await this.app.vault.createFolder(folder);
    }
  }
};
var paragraph = (parent, text) => {
  const p = parent.ownerDocument.createElement("p");
  p.textContent = text;
  parent.appendChild(p);
  return p;
};
var CostModal = class extends import_obsidian.Modal {
  again = false;
  notes;
  addresses;
  known;
  asked;
  go;
  constructor(app, notes, addresses, known, asked, go) {
    super(app);
    this.notes = notes;
    this.addresses = addresses;
    this.known = known;
    this.asked = asked;
    this.go = go;
  }
  onOpen() {
    this.contentEl.replaceChildren();
    this.titleEl.textContent = "Check email addresses";
    const cost = this.addresses - (this.again ? this.asked : this.known);
    paragraph(this.contentEl, `${count(this.addresses, "address", "addresses")} in ${count(this.notes, "note")}.`);
    if (this.known > 0) {
      paragraph(this.contentEl, `${this.known} already checked. A full mailbox and a catch-all count for 24 hours.`);
      new import_obsidian.Setting(this.contentEl).setName("Check those again too").setDesc("Each one costs a credit again.").addToggle(
        (toggle) => toggle.setValue(this.again).onChange((value) => {
          this.again = value;
          this.onOpen();
        })
      );
      if (this.again && this.asked > 0)
        paragraph(
          this.contentEl,
          `${this.asked} of them were checked again before the last run stopped, and are left out.`
        );
    }
    if (cost > MOST_AT_ONCE) {
      paragraph(this.contentEl, `One run checks ${MOST_AT_ONCE} addresses at most. Select fewer notes.`);
      return;
    }
    paragraph(
      this.contentEl,
      cost === 0 ? "This costs nothing." : `This uses up to ${count(cost, "credit")} of your account. Only the addresses are sent to email-validation.org.`
    );
    new import_obsidian.Setting(this.contentEl).addButton(
      (button) => button.setButtonText(cost === 0 ? "Show the answers" : `Check ${count(cost, "address", "addresses")}`).setCta().onClick(() => {
        this.close();
        return this.go(this.again);
      })
    ).addButton((button) => button.setButtonText("Cancel").onClick(() => this.close()));
  }
  onClose() {
    this.contentEl.replaceChildren();
  }
};
var ResultModal = class extends import_obsidian.Modal {
  notes;
  stopped;
  problems;
  constructor(app, notes, stopped, problems) {
    super(app);
    this.notes = notes;
    this.stopped = stopped;
    this.problems = problems;
  }
  onOpen() {
    this.titleEl.textContent = "Email check";
    if (this.stopped) paragraph(this.contentEl, `The check stopped: ${this.stopped}`);
    for (const { file, rows } of this.notes) {
      const list = this.contentEl.ownerDocument.createElement("ul");
      paragraph(this.contentEl, file.basename);
      this.contentEl.appendChild(list);
      for (const { found, result } of rows) {
        const item = list.ownerDocument.createElement("li");
        item.textContent = typeof result === "string" ? `${found.value}: not checked, ${result}` : `${found.value}: ${ADVICE[result.action]} (${result.status}, ${result.reason}, ${result.checkedAt})` + (result.suggestion ? ` Did you mean ${result.suggestion}?` : "");
        list.appendChild(item);
      }
    }
    for (const problem of this.problems) paragraph(this.contentEl, problem);
  }
  onClose() {
    this.contentEl.replaceChildren();
  }
};
var SettingsTab = class extends import_obsidian.PluginSettingTab {
  plugin;
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  display() {
    const { containerEl, plugin } = this;
    const save = () => plugin.saveData(plugin.settings);
    containerEl.replaceChildren();
    new import_obsidian.Setting(containerEl).setName("API key").setDesc(
      "Kept in the secret storage of Obsidian on this device, not in your vault. Use a key with a daily credit cap."
    ).addComponent(
      (el) => new import_obsidian.SecretComponent(this.app, el).setValue(plugin.settings.secretName).onChange((value) => {
        plugin.settings.secretName = value ?? "";
        return save();
      })
    );
    new import_obsidian.Setting(containerEl).setName("Properties to check").setDesc(
      "The names of the note properties that hold email addresses, separated by commas. No other text is read."
    ).addText(
      (text) => text.setValue(plugin.settings.properties).onChange((value) => {
        plugin.settings.properties = value;
        return save();
      })
    );
    new import_obsidian.Setting(containerEl).setName("Region").setDesc("EU: the addresses are checked and the results stored in the EU.").addDropdown(
      (dropdown) => dropdown.addOption("us", "US").addOption("eu", "EU").setValue(evRegion(plugin.settings.region) ?? "").onChange((value) => {
        plugin.settings.region = value;
        return save();
      })
    );
    new import_obsidian.Setting(containerEl).setName("Write a companion note").setDesc(
      "Records the results in a note of its own that links back. It holds the addresses. The checked note stays as it is."
    ).addToggle(
      (toggle) => toggle.setValue(plugin.settings.companion).onChange((value) => {
        plugin.settings.companion = value;
        return save();
      })
    );
    new import_obsidian.Setting(containerEl).setName("Folder for companion notes").addText(
      (text) => text.setValue(plugin.settings.folder).onChange((value) => {
        plugin.settings.folder = value;
        return save();
      })
    );
    new import_obsidian.Setting(containerEl).setName("Forget earlier answers").setDesc("The plugin keeps each answer without the address, so that it is not paid for again.").addButton(
      (button) => button.setButtonText("Forget").onClick(async () => {
        plugin.settings.kept = {};
        await save();
        new import_obsidian.Notice("Earlier answers are forgotten.");
      })
    );
  }
};
