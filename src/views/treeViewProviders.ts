import * as vscode from "vscode";
import { ConfigurationManager } from "../core/configManager";
import { UnifiedModelManager } from "../core/modelManager";

export class ModelsTreeProvider implements vscode.TreeDataProvider<ModelItem> {
  private _onDidChangeTreeData: vscode.EventEmitter<
    ModelItem | undefined | null | void
  > = new vscode.EventEmitter<ModelItem | undefined | null | void>();
  readonly onDidChangeTreeData: vscode.Event<
    ModelItem | undefined | null | void
  > = this._onDidChangeTreeData.event;

  constructor(private modelManager: UnifiedModelManager) {}

  refresh(): void {
    this._onDidChangeTreeData.fire();
  }

  getTreeItem(element: ModelItem): vscode.TreeItem {
    return element;
  }

  getChildren(element?: ModelItem): Thenable<ModelItem[]> {
    if (!element) {
      // Root level - show model categories
      return Promise.resolve([
        new ModelItem(
          "Remote Models",
          vscode.TreeItemCollapsibleState.Expanded,
          "category"
        ),
        new ModelItem(
          "Local Models",
          vscode.TreeItemCollapsibleState.Expanded,
          "category"
        ),
      ]);
    }

    if (element.contextValue === "category") {
      const availableModels = this.modelManager.getAvailableModels();
      const activeModel = this.modelManager.getActiveModelName();

      if (element.label === "Remote Models") {
        const remoteModels = availableModels.filter(
          (model) =>
            model.includes("openai") ||
            model.includes("claude") ||
            model.includes("gemini")
        );
        return Promise.resolve(
          remoteModels.map((model) => {
            const item = new ModelItem(
              model,
              vscode.TreeItemCollapsibleState.None,
              "model"
            );
            item.description = model === activeModel ? "(active)" : "";
            item.iconPath = new vscode.ThemeIcon(
              model === activeModel ? "check" : "circle-outline"
            );
            return item;
          })
        );
      } else {
        const localModels = availableModels.filter(
          (model) =>
            model.includes("local") ||
            model.includes("ollama") ||
            model.includes("llama")
        );
        return Promise.resolve(
          localModels.map((model) => {
            const item = new ModelItem(
              model,
              vscode.TreeItemCollapsibleState.None,
              "model"
            );
            item.description = model === activeModel ? "(active)" : "";
            item.iconPath = new vscode.ThemeIcon(
              model === activeModel ? "check" : "circle-outline"
            );
            return item;
          })
        );
      }
    }

    return Promise.resolve([]);
  }
}

export class HistoryTreeProvider
  implements vscode.TreeDataProvider<HistoryItem>
{
  private _onDidChangeTreeData: vscode.EventEmitter<
    HistoryItem | undefined | null | void
  > = new vscode.EventEmitter<HistoryItem | undefined | null | void>();
  readonly onDidChangeTreeData: vscode.Event<
    HistoryItem | undefined | null | void
  > = this._onDidChangeTreeData.event;

  private history: HistoryItem[] = [];

  refresh(): void {
    this._onDidChangeTreeData.fire();
  }

  addHistoryItem(type: string, description: string, timestamp: Date): void {
    this.history.unshift(
      new HistoryItem(
        `${type}: ${description}`,
        vscode.TreeItemCollapsibleState.None,
        "history-item",
        timestamp
      )
    );

    // Keep only last 50 items
    if (this.history.length > 50) {
      this.history = this.history.slice(0, 50);
    }

    this.refresh();
  }

  clearHistory(): void {
    this.history = [];
    this.refresh();
  }

  getTreeItem(element: HistoryItem): vscode.TreeItem {
    return element;
  }

  getChildren(element?: HistoryItem): Thenable<HistoryItem[]> {
    if (!element) {
      return Promise.resolve(this.history);
    }
    return Promise.resolve([]);
  }
}

export class SettingsTreeProvider
  implements vscode.TreeDataProvider<SettingItem>
{
  private _onDidChangeTreeData: vscode.EventEmitter<
    SettingItem | undefined | null | void
  > = new vscode.EventEmitter<SettingItem | undefined | null | void>();
  readonly onDidChangeTreeData: vscode.Event<
    SettingItem | undefined | null | void
  > = this._onDidChangeTreeData.event;

  constructor(private configManager: ConfigurationManager) {}

  refresh(): void {
    this._onDidChangeTreeData.fire();
  }

  getTreeItem(element: SettingItem): vscode.TreeItem {
    return element;
  }

  getChildren(element?: SettingItem): Thenable<SettingItem[]> {
    if (!element) {
      return Promise.resolve([
        new SettingItem(
          "General Settings",
          vscode.TreeItemCollapsibleState.Expanded,
          "category"
        ),
        new SettingItem(
          "Model Configuration",
          vscode.TreeItemCollapsibleState.Expanded,
          "category"
        ),
        new SettingItem(
          "Performance",
          vscode.TreeItemCollapsibleState.Expanded,
          "category"
        ),
        new SettingItem(
          "Actions",
          vscode.TreeItemCollapsibleState.Expanded,
          "category"
        ),
      ]);
    }

    const config = this.configManager.getConfiguration();

    if (element.label === "General Settings") {
      return Promise.resolve([
        new SettingItem(
          `Active Model: ${config.activeModel}`,
          vscode.TreeItemCollapsibleState.None,
          "setting"
        ),
        new SettingItem(
          `Inline Completions: ${
            config.enableInlineCompletions ? "Enabled" : "Disabled"
          }`,
          vscode.TreeItemCollapsibleState.None,
          "setting"
        ),
        new SettingItem(
          `Max Tokens: ${config.maxTokens}`,
          vscode.TreeItemCollapsibleState.None,
          "setting"
        ),
        new SettingItem(
          `Temperature: ${config.temperature}`,
          vscode.TreeItemCollapsibleState.None,
          "setting"
        ),
      ]);
    }

    if (element.label === "Model Configuration") {
      const modelCount = Object.keys(config.models).length;
      return Promise.resolve([
        new SettingItem(
          `Available Models: ${modelCount}`,
          vscode.TreeItemCollapsibleState.None,
          "setting"
        ),
        new SettingItem(
          "Configure API Keys",
          vscode.TreeItemCollapsibleState.None,
          "action",
          "workbench.action.openSettings"
        ),
      ]);
    }

    if (element.label === "Performance") {
      return Promise.resolve([
        new SettingItem(
          `Cache: ${config.enableCache ? "Enabled" : "Disabled"}`,
          vscode.TreeItemCollapsibleState.None,
          "setting"
        ),
        new SettingItem(
          `Cache Size: ${config.cacheSize}`,
          vscode.TreeItemCollapsibleState.None,
          "setting"
        ),
        new SettingItem(
          `Completion Delay: ${config.completionDelay}ms`,
          vscode.TreeItemCollapsibleState.None,
          "setting"
        ),
      ]);
    }

    if (element.label === "Actions") {
      return Promise.resolve([
        new SettingItem(
          "Export Settings",
          vscode.TreeItemCollapsibleState.None,
          "action",
          "aiAssistant.exportSettings"
        ),
        new SettingItem(
          "Import Settings",
          vscode.TreeItemCollapsibleState.None,
          "action",
          "aiAssistant.importSettings"
        ),
        new SettingItem(
          "Reset to Defaults",
          vscode.TreeItemCollapsibleState.None,
          "action",
          "aiAssistant.resetSettings"
        ),
        new SettingItem(
          "Open Settings",
          vscode.TreeItemCollapsibleState.None,
          "action",
          "workbench.action.openSettings"
        ),
      ]);
    }

    return Promise.resolve([]);
  }
}

class ModelItem extends vscode.TreeItem {
  constructor(
    public readonly label: string,
    public readonly collapsibleState: vscode.TreeItemCollapsibleState,
    public readonly contextValue: string
  ) {
    super(label, collapsibleState);
    this.tooltip = `${this.label}`;
  }
}

class HistoryItem extends vscode.TreeItem {
  constructor(
    public readonly label: string,
    public readonly collapsibleState: vscode.TreeItemCollapsibleState,
    public readonly contextValue: string,
    public readonly timestamp: Date
  ) {
    super(label, collapsibleState);
    this.tooltip = `${this.label} - ${this.timestamp.toLocaleString()}`;
    this.description = this.timestamp.toLocaleTimeString();
    this.iconPath = new vscode.ThemeIcon("history");
  }
}

class SettingItem extends vscode.TreeItem {
  constructor(
    public readonly label: string,
    public readonly collapsibleState: vscode.TreeItemCollapsibleState,
    public readonly contextValue: string,
    public readonly commandId?: string
  ) {
    super(label, collapsibleState);
    this.tooltip = `${this.label}`;

    if (commandId && contextValue === "action") {
      this.command = {
        command: commandId,
        title: this.label,
        arguments: [],
      };
      this.iconPath = new vscode.ThemeIcon("gear");
    }
  }
}
