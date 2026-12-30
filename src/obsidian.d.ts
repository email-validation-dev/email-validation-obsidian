/**
 * The few names of Obsidian's API that main.ts uses, as its public `obsidian.d.ts` gives them (read 2026-12-24). The
 * maker's own package is not installed here.
 */
declare module 'obsidian' {
  export class TAbstractFile {
    path: string;
  }
  export class TFile extends TAbstractFile {
    basename: string;
    extension: string;
  }
  export interface App {
    metadataCache: { getFileCache(file: TFile): { frontmatter?: Record<string, unknown> } | null };
    secretStorage: { getSecret(id: string): string | null };
    fileManager: { generateMarkdownLink(file: TFile, sourcePath: string): string };
    vault: {
      getAbstractFileByPath(path: string): TAbstractFile | null;
      create(path: string, data: string): Promise<TFile>;
      createFolder(path: string): Promise<unknown>;
      process(file: TFile, change: (data: string) => string): Promise<string>;
    };
    workspace: {
      getActiveFile(): TFile | null;
      on(name: 'file-menu', callback: (menu: Menu, file: TAbstractFile) => unknown): EventRef;
      on(name: 'files-menu', callback: (menu: Menu, files: TAbstractFile[]) => unknown): EventRef;
    };
  }
  export interface EventRef {
    readonly brand?: never;
  }
  export interface MenuItem {
    setTitle(title: string): this;
    setIcon(icon: string): this;
    onClick(callback: () => unknown): this;
  }
  export class Menu {
    addItem(callback: (item: MenuItem) => unknown): this;
  }
  export class Plugin {
    app: App;
    onload(): Promise<void> | void;
    onunload(): void;
    addCommand(command: { id: string; name: string; checkCallback: (checking: boolean) => boolean }): unknown;
    addSettingTab(tab: PluginSettingTab): void;
    registerEvent(event: EventRef): void;
    loadData(): Promise<unknown>;
    saveData(data: unknown): Promise<void>;
  }
  export class Modal {
    constructor(app: App);
    contentEl: HTMLElement;
    titleEl: HTMLElement;
    open(): void;
    close(): void;
    onOpen(): void;
    onClose(): void;
  }
  export class Notice {
    constructor(message: string, duration?: number);
  }
  export class PluginSettingTab {
    app: App;
    constructor(app: App, plugin: Plugin);
    containerEl: HTMLElement;
    display(): void;
  }
  export class SecretComponent {
    constructor(app: App, containerEl: HTMLElement);
    setValue(value: string): this;
    onChange(callback: (value: string | null) => unknown): this;
  }
  interface TextLike {
    setValue(value: string): this;
    onChange(callback: (value: string) => unknown): this;
  }
  interface ToggleLike {
    setValue(value: boolean): this;
    onChange(callback: (value: boolean) => unknown): this;
  }
  interface DropdownLike extends TextLike {
    addOption(value: string, display: string): this;
  }
  interface ButtonLike {
    setButtonText(text: string): this;
    setCta(): this;
    onClick(callback: () => unknown): this;
  }
  export class Setting {
    constructor(containerEl: HTMLElement);
    setName(name: string): this;
    setDesc(text: string): this;
    addText(callback: (text: TextLike) => unknown): this;
    addToggle(callback: (toggle: ToggleLike) => unknown): this;
    addDropdown(callback: (dropdown: DropdownLike) => unknown): this;
    addButton(callback: (button: ButtonLike) => unknown): this;
    addComponent<T>(callback: (el: HTMLElement) => T): this;
  }
  export function normalizePath(path: string): string;
  export function requestUrl(request: {
    url: string;
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    throw?: boolean;
  }): Promise<{ status: number; text: string }>;
}
