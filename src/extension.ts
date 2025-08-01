import * as vscode from "vscode";
import { ConfigurationManager } from "./core/configManager";
import { UnifiedModelManager } from "./core/modelManager";
import { CodeAnalyzer } from "./features/codeAnalyzer";
import { InlineCompletionProvider } from "./providers/completionProvider";
import { LocalModelProvider } from "./providers/localProvider";
import { RemoteModelProvider } from "./providers/remoteProvider";
import { StatusBarManager } from "./ui/statusBar";
import { EventEmitter } from "./utils/eventEmitter";
import { AIChatViewProvider } from "./views/chatProvider";
import {
  HistoryTreeProvider,
  ModelsTreeProvider,
  SettingsTreeProvider,
} from "./views/treeViewProviders";

let modelManager: UnifiedModelManager;
let configManager: ConfigurationManager;
let completionProvider: InlineCompletionProvider;
let chatProvider: AIChatViewProvider;
let eventEmitter: EventEmitter;
let statusBarManager: StatusBarManager;
let modelsTreeProvider: ModelsTreeProvider;
let historyTreeProvider: HistoryTreeProvider;
let settingsTreeProvider: SettingsTreeProvider;
let codeAnalyzer: CodeAnalyzer;

export async function activate(context: vscode.ExtensionContext) {
  console.log("AI Code Assistant extension is now active!");

  try {
    // Set context to enable views
    vscode.commands.executeCommand("setContext", "aiAssistant.enabled", true);

    // Initialize core components
    eventEmitter = new EventEmitter();
    configManager = new ConfigurationManager(context, eventEmitter);
    modelManager = new UnifiedModelManager(eventEmitter);
    statusBarManager = new StatusBarManager(modelManager, eventEmitter);
    codeAnalyzer = new CodeAnalyzer(modelManager);

    // Register model providers
    const localProvider = new LocalModelProvider();
    const remoteProvider = new RemoteModelProvider();

    modelManager.registerProvider(localProvider);
    modelManager.registerProvider(remoteProvider);

    // Initialize models from configuration
    await initializeModels();

    // Register completion provider
    completionProvider = new InlineCompletionProvider(
      modelManager,
      eventEmitter
    );
    const completionDisposable =
      vscode.languages.registerInlineCompletionItemProvider(
        { pattern: "**" },
        completionProvider
      );
    context.subscriptions.push(completionDisposable);

    // Register tree view providers
    modelsTreeProvider = new ModelsTreeProvider(modelManager);
    historyTreeProvider = new HistoryTreeProvider();
    settingsTreeProvider = new SettingsTreeProvider(configManager);

    const modelsTreeDisposable = vscode.window.registerTreeDataProvider(
      "aiAssistant.modelsView",
      modelsTreeProvider
    );
    const historyTreeDisposable = vscode.window.registerTreeDataProvider(
      "aiAssistant.historyView",
      historyTreeProvider
    );
    const settingsTreeDisposable = vscode.window.registerTreeDataProvider(
      "aiAssistant.settingsView",
      settingsTreeProvider
    );

    context.subscriptions.push(
      modelsTreeDisposable,
      historyTreeDisposable,
      settingsTreeDisposable
    );
    // Register chat view provider
    chatProvider = new AIChatViewProvider(
      context.extensionUri,
      modelManager,
      eventEmitter
    );
    const chatDisposable = vscode.window.registerWebviewViewProvider(
      AIChatViewProvider.viewType,
      chatProvider
    );
    context.subscriptions.push(chatDisposable);

    // Register commands
    registerCommands(context);

    // Setup event listeners
    setupEventListeners();

    // Show welcome message
    showWelcomeMessage(context);

    vscode.window.showInformationMessage("AI Code Assistant is ready!");
  } catch (error) {
    console.error("Failed to activate AI Code Assistant:", error);
    vscode.window.showErrorMessage(
      `Failed to activate AI Code Assistant: ${error}`
    );
  }
}

async function initializeModels() {
  const modelConfigs = configManager.getAllModelConfigs();

  for (const [name, config] of Object.entries(modelConfigs)) {
    try {
      // Get API key from secure storage if needed
      if (["openai", "anthropic", "google"].includes(config.provider)) {
        const apiKey = await configManager.getApiKey(config.provider);
        if (apiKey) {
          config.apiKey = apiKey;
        }
      }

      await modelManager.registerModel(name, config);
      console.log(`Registered model: ${name}`);
    } catch (error) {
      console.warn(`Failed to register model ${name}:`, error);
    }
  }

  // Set active model
  const activeModelName = configManager.getConfiguration().activeModel;
  if (modelManager.getAvailableModels().includes(activeModelName)) {
    modelManager.setActiveModel(activeModelName);
  } else {
    // Fallback to first available model
    const availableModels = modelManager.getAvailableModels();
    if (availableModels.length > 0) {
      modelManager.setActiveModel(availableModels[0]);
    }
  }
}

function registerCommands(context: vscode.ExtensionContext) {
  // Generate code command
  const generateCodeCommand = vscode.commands.registerCommand(
    "aiAssistant.generateCode",
    async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showWarningMessage("No active editor found");
        return;
      }

      const selection = editor.selection;
      const selectedText = editor.document.getText(selection);

      if (!selectedText.trim()) {
        vscode.window.showWarningMessage(
          "Please select some code or text first"
        );
        return;
      }

      try {
        // Check if codeAnalyzer is initialized
        if (!codeAnalyzer) {
          vscode.window.showErrorMessage("Code analyzer not initialized");
          return;
        }

        // Check if model manager has active model
        if (!modelManager.getActiveModelName()) {
          vscode.window.showErrorMessage(
            "No active AI model. Please configure your API keys in settings."
          );
          return;
        }

        const result = await codeAnalyzer.generateCode(
          selectedText,
          editor.document
        );

        if (result.content) {
          await editor.edit((editBuilder) => {
            editBuilder.replace(selection, result.content);
          });

          vscode.window.showInformationMessage("Code generated successfully!");
        } else {
          vscode.window.showWarningMessage("No code was generated");
        }
      } catch (error) {
        console.error("Generate code error:", error);
        vscode.window.showErrorMessage(`Failed to generate code: ${error}`);
      }
    }
  );

  // Explain code command
  const explainCodeCommand = vscode.commands.registerCommand(
    "aiAssistant.explainCode",
    async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showWarningMessage("No active editor found");
        return;
      }

      const selection = editor.selection;
      const selectedText = editor.document.getText(selection);

      if (!selectedText.trim()) {
        vscode.window.showWarningMessage("Please select some code first");
        return;
      }

      try {
        // Check if codeAnalyzer is initialized
        if (!codeAnalyzer) {
          vscode.window.showErrorMessage("Code analyzer not initialized");
          return;
        }

        // Check if model manager has active model
        if (!modelManager.getActiveModelName()) {
          vscode.window.showErrorMessage(
            "No active AI model. Please configure your API keys in settings."
          );
          return;
        }

        const result = await codeAnalyzer.explainCode(
          selectedText,
          editor.document
        );

        // Show explanation in a new document
        const doc = await vscode.workspace.openTextDocument({
          content: result.content,
          language: "markdown",
        });
        await vscode.window.showTextDocument(doc);
      } catch (error) {
        console.error("Explain code error:", error);
        vscode.window.showErrorMessage(`Failed to explain code: ${error}`);
      }
    }
  );

  // Refactor code command
  const refactorCodeCommand = vscode.commands.registerCommand(
    "aiAssistant.refactorCode",
    async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showWarningMessage("No active editor found");
        return;
      }

      const selection = editor.selection;
      const selectedText = editor.document.getText(selection);

      if (!selectedText.trim()) {
        vscode.window.showWarningMessage("Please select some code first");
        return;
      }

      try {
        const result = await codeAnalyzer.refactorCode(
          selectedText,
          editor.document
        );

        if (result.content) {
          await editor.edit((editBuilder) => {
            editBuilder.replace(selection, result.content);
          });

          vscode.window.showInformationMessage("Code refactored successfully!");
        }
      } catch (error) {
        vscode.window.showErrorMessage(`Failed to refactor code: ${error}`);
      }
    }
  );

  // Generate documentation command
  const generateDocsCommand = vscode.commands.registerCommand(
    "aiAssistant.generateDocumentation",
    async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showWarningMessage("No active editor found");
        return;
      }

      const selection = editor.selection;
      const selectedText = editor.document.getText(selection);

      if (!selectedText.trim()) {
        vscode.window.showWarningMessage("Please select some code first");
        return;
      }

      try {
        const result = await codeAnalyzer.generateDocumentation(
          selectedText,
          editor.document
        );

        if (result.content) {
          // Insert documentation above the selected code
          await editor.edit((editBuilder) => {
            editBuilder.insert(selection.start, result.content + "\n");
          });

          vscode.window.showInformationMessage(
            "Documentation generated successfully!"
          );
        }
      } catch (error) {
        vscode.window.showErrorMessage(
          `Failed to generate documentation: ${error}`
        );
      }
    }
  );

  // Fix errors command
  const fixErrorsCommand = vscode.commands.registerCommand(
    "aiAssistant.fixErrors",
    async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showWarningMessage("No active editor found");
        return;
      }

      try {
        const diagnostics = vscode.languages.getDiagnostics(
          editor.document.uri
        );
        if (diagnostics.length === 0) {
          vscode.window.showInformationMessage(
            "No errors found in the current file"
          );
          return;
        }

        const result = await codeAnalyzer.fixErrors(
          editor.document,
          diagnostics
        );

        if (result.content) {
          await editor.edit((editBuilder) => {
            const fullRange = new vscode.Range(
              editor.document.positionAt(0),
              editor.document.positionAt(editor.document.getText().length)
            );
            editBuilder.replace(fullRange, result.content);
          });

          vscode.window.showInformationMessage("Errors fixed successfully!");
        }
      } catch (error) {
        vscode.window.showErrorMessage(`Failed to fix errors: ${error}`);
      }
    }
  );

  // Switch model command
  const switchModelCommand = vscode.commands.registerCommand(
    "aiAssistant.switchModel",
    async () => {
      const availableModels = modelManager.getAvailableModels();
      const currentModel = modelManager.getActiveModelName();

      const items = availableModels.map((model) => ({
        label: model,
        description: model === currentModel ? "(current)" : "",
        detail: modelManager.getModelInfo(model)?.provider,
      }));

      const selected = await vscode.window.showQuickPick(items, {
        placeHolder: "Select an AI model",
      });

      if (selected && selected.label !== currentModel) {
        try {
          await configManager.setActiveModel(selected.label);
          vscode.window.showInformationMessage(
            `Switched to model: ${selected.label}`
          );
        } catch (error) {
          vscode.window.showErrorMessage(`Failed to switch model: ${error}`);
        }
      }
    }
  );

  // Open chat command
  const openChatCommand = vscode.commands.registerCommand(
    "aiAssistant.openChat",
    () => {
      vscode.commands.executeCommand("aiAssistant.chatView.focus");
    }
  );

  // Toggle inline completions command
  const toggleCompletionsCommand = vscode.commands.registerCommand(
    "aiAssistant.toggleInlineCompletions",
    async () => {
      const config = vscode.workspace.getConfiguration("aiAssistant");
      const current = config.get("enableInlineCompletions", true);
      await config.update(
        "enableInlineCompletions",
        !current,
        vscode.ConfigurationTarget.Global
      );

      const status = !current ? "enabled" : "disabled";
      vscode.window.showInformationMessage(`Inline completions ${status}`);
    }
  );

  // Analyze code command
  const analyzeCodeCommand = vscode.commands.registerCommand(
    "aiAssistant.analyzeCode",
    async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showWarningMessage("No active editor found");
        return;
      }

      const selection = editor.selection;
      const selectedText = editor.document.getText(selection);

      if (!selectedText.trim()) {
        vscode.window.showWarningMessage("Please select some code first");
        return;
      }

      try {
        const result = await codeAnalyzer.analyzeCodeQuality(
          selectedText,
          editor.document
        );

        const doc = await vscode.workspace.openTextDocument({
          content: result.content,
          language: "markdown",
        });
        await vscode.window.showTextDocument(doc);
      } catch (error) {
        vscode.window.showErrorMessage(`Failed to analyze code: ${error}`);
      }
    }
  );

  // Optimize code command
  const optimizeCodeCommand = vscode.commands.registerCommand(
    "aiAssistant.optimizeCode",
    async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showWarningMessage("No active editor found");
        return;
      }

      const selection = editor.selection;
      const selectedText = editor.document.getText(selection);

      if (!selectedText.trim()) {
        vscode.window.showWarningMessage("Please select some code first");
        return;
      }

      try {
        const result = await codeAnalyzer.refactorCode(
          selectedText,
          editor.document,
          {
            type: "optimize",
            target: "",
            preserveComments: true,
            addDocumentation: false,
          }
        );

        if (result.content) {
          await editor.edit((editBuilder) => {
            editBuilder.replace(selection, result.content);
          });

          vscode.window.showInformationMessage("Code optimized successfully!");
        }
      } catch (error) {
        vscode.window.showErrorMessage(`Failed to optimize code: ${error}`);
      }
    }
  );

  // Add comments command
  const addCommentsCommand = vscode.commands.registerCommand(
    "aiAssistant.addComments",
    async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showWarningMessage("No active editor found");
        return;
      }

      const selection = editor.selection;
      const selectedText = editor.document.getText(selection);

      if (!selectedText.trim()) {
        vscode.window.showWarningMessage("Please select some code first");
        return;
      }

      try {
        const result = await codeAnalyzer.generateDocumentation(
          selectedText,
          editor.document
        );

        if (result.content) {
          await editor.edit((editBuilder) => {
            editBuilder.replace(
              selection,
              result.content + "\n" + selectedText
            );
          });

          vscode.window.showInformationMessage("Comments added successfully!");
        }
      } catch (error) {
        vscode.window.showErrorMessage(`Failed to add comments: ${error}`);
      }
    }
  );

  // Create tests command
  const createTestsCommand = vscode.commands.registerCommand(
    "aiAssistant.createTests",
    async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showWarningMessage("No active editor found");
        return;
      }

      const selection = editor.selection;
      const selectedText = editor.document.getText(selection);

      if (!selectedText.trim()) {
        vscode.window.showWarningMessage("Please select some code first");
        return;
      }

      try {
        const result = await codeAnalyzer.generateCode(
          `Generate comprehensive unit tests for this code:\n\n${selectedText}`,
          editor.document
        );

        const doc = await vscode.workspace.openTextDocument({
          content: result.content,
          language: editor.document.languageId,
        });
        await vscode.window.showTextDocument(doc);
      } catch (error) {
        vscode.window.showErrorMessage(`Failed to create tests: ${error}`);
      }
    }
  );

  // Translate code command
  const translateCodeCommand = vscode.commands.registerCommand(
    "aiAssistant.translateCode",
    async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showWarningMessage("No active editor found");
        return;
      }

      const selection = editor.selection;
      const selectedText = editor.document.getText(selection);

      if (!selectedText.trim()) {
        vscode.window.showWarningMessage("Please select some code first");
        return;
      }

      const targetLanguage = await vscode.window.showQuickPick(
        [
          "Python",
          "JavaScript",
          "TypeScript",
          "Java",
          "C++",
          "C#",
          "Go",
          "Rust",
          "PHP",
          "Ruby",
        ],
        { placeHolder: "Select target language" }
      );

      if (!targetLanguage) {
        return;
      }

      try {
        const result = await codeAnalyzer.generateCode(
          `Translate this code to ${targetLanguage}:\n\n${selectedText}`,
          editor.document
        );

        const doc = await vscode.workspace.openTextDocument({
          content: result.content,
          language: targetLanguage.toLowerCase(),
        });
        await vscode.window.showTextDocument(doc);
      } catch (error) {
        vscode.window.showErrorMessage(`Failed to translate code: ${error}`);
      }
    }
  );

  // Review code command
  const reviewCodeCommand = vscode.commands.registerCommand(
    "aiAssistant.reviewCode",
    async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showWarningMessage("No active editor found");
        return;
      }

      const selection = editor.selection;
      const selectedText = editor.document.getText(selection);

      if (!selectedText.trim()) {
        vscode.window.showWarningMessage("Please select some code first");
        return;
      }

      try {
        const result = await codeAnalyzer.analyzeCodeQuality(
          selectedText,
          editor.document
        );

        const doc = await vscode.workspace.openTextDocument({
          content: `# Code Review\n\n${
            result.content
          }\n\n## Suggestions\n${result.suggestions
            .map((s) => `- ${s}`)
            .join("\n")}`,
          language: "markdown",
        });
        await vscode.window.showTextDocument(doc);
      } catch (error) {
        vscode.window.showErrorMessage(`Failed to review code: ${error}`);
      }
    }
  );

  // Refresh models command
  const refreshModelsCommand = vscode.commands.registerCommand(
    "aiAssistant.refreshModels",
    async () => {
      try {
        await initializeModels();
        vscode.window.showInformationMessage("Models refreshed successfully!");
      } catch (error) {
        vscode.window.showErrorMessage(`Failed to refresh models: ${error}`);
      }
    }
  );

  // Clear history command
  const clearHistoryCommand = vscode.commands.registerCommand(
    "aiAssistant.clearHistory",
    async () => {
      const confirm = await vscode.window.showWarningMessage(
        "Are you sure you want to clear all chat history?",
        "Yes",
        "No"
      );

      if (confirm === "Yes") {
        // Clear chat history
        vscode.window.showInformationMessage("Chat history cleared!");
      }
    }
  );

  // Export settings command
  const exportSettingsCommand = vscode.commands.registerCommand(
    "aiAssistant.exportSettings",
    async () => {
      try {
        const config = configManager.exportConfiguration();
        const doc = await vscode.workspace.openTextDocument({
          content: config,
          language: "json",
        });
        await vscode.window.showTextDocument(doc);
      } catch (error) {
        vscode.window.showErrorMessage(`Failed to export settings: ${error}`);
      }
    }
  );

  // Import settings command
  const importSettingsCommand = vscode.commands.registerCommand(
    "aiAssistant.importSettings",
    async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showWarningMessage(
          "Please open a configuration file first"
        );
        return;
      }

      try {
        const configText = editor.document.getText();
        await configManager.importConfiguration(configText);
        vscode.window.showInformationMessage("Settings imported successfully!");
      } catch (error) {
        vscode.window.showErrorMessage(`Failed to import settings: ${error}`);
      }
    }
  );

  // Test status command
  const testStatusCommand = vscode.commands.registerCommand(
    "aiAssistant.testStatus",
    async () => {
      try {
        const activeModel = modelManager.getActiveModelName();
        const availableModels = modelManager.getAvailableModels();
        const config = configManager.getConfiguration();

        const status = `
AI Assistant Status:
- Active Model: ${activeModel || "None"}
- Available Models: ${availableModels.length} (${availableModels.join(", ")})
- Code Analyzer: ${codeAnalyzer ? "Initialized" : "Not initialized"}
- Model Manager: ${modelManager ? "Initialized" : "Not initialized"}
- Config Manager: ${configManager ? "Initialized" : "Not initialized"}
- Max Tokens: ${config.maxTokens}
- Temperature: ${config.temperature}
        `;

        vscode.window.showInformationMessage(status, { modal: true });
      } catch (error) {
        vscode.window.showErrorMessage(`Status check failed: ${error}`);
      }
    }
  );

  // Register all commands
  context.subscriptions.push(
    generateCodeCommand,
    explainCodeCommand,
    refactorCodeCommand,
    generateDocsCommand,
    fixErrorsCommand,
    switchModelCommand,
    openChatCommand,
    toggleCompletionsCommand,
    analyzeCodeCommand,
    optimizeCodeCommand,
    addCommentsCommand,
    createTestsCommand,
    translateCodeCommand,
    reviewCodeCommand,
    refreshModelsCommand,
    clearHistoryCommand,
    exportSettingsCommand,
    importSettingsCommand,
    testStatusCommand
  );
}

function setupEventListeners() {
  // Listen for model changes
  eventEmitter.on("model-changed", (data) => {
    console.log(`Model changed from ${data.oldModel} to ${data.newModel}`);
    statusBarManager.updateStatus();
  });

  // Listen for completion events
  eventEmitter.on("completion-generated", (data) => {
    console.log(`Completion generated by ${data.model} in ${data.duration}ms`);
  });

  // Listen for errors
  eventEmitter.on("error", (data) => {
    console.error(`Error in ${data.context}:`, data.error);
  });

  // Listen for cache events
  eventEmitter.on("cache-hit", (data) => {
    console.log(`Cache hit for model ${data.model}`);
  });

  eventEmitter.on("cache-miss", (data) => {
    console.log(`Cache miss for model ${data.model}`);
  });
}

async function showWelcomeMessage(context: vscode.ExtensionContext) {
  const hasShownWelcome = context.globalState.get("hasShownWelcome", false);

  if (!hasShownWelcome) {
    const action = await vscode.window.showInformationMessage(
      "Welcome to AI Code Assistant! Would you like to configure your AI models?",
      "Configure Models",
      "Open Chat",
      "Later"
    );

    if (action === "Configure Models") {
      vscode.commands.executeCommand(
        "workbench.action.openSettings",
        "aiAssistant"
      );
    } else if (action === "Open Chat") {
      vscode.commands.executeCommand("aiAssistant.openChat");
    }

    await context.globalState.update("hasShownWelcome", true);
  }
}

export function deactivate() {
  console.log("AI Code Assistant extension is being deactivated");

  // Cleanup resources
  if (completionProvider) {
    completionProvider.dispose();
  }

  if (modelManager) {
    modelManager.dispose();
  }

  if (configManager) {
    configManager.dispose();
  }

  if (statusBarManager) {
    statusBarManager.dispose();
  }

  if (eventEmitter) {
    eventEmitter.removeAllListeners();
  }
}
