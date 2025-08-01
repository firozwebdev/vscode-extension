import * as vscode from "vscode";
import { ExtensionConfig, ModelConfig } from "../types";
import { EventEmitter } from "../utils/eventEmitter";

export class ConfigurationManager {
  private config: ExtensionConfig;
  private eventEmitter: EventEmitter;
  private secretStorage: vscode.SecretStorage;

  constructor(context: vscode.ExtensionContext, eventEmitter: EventEmitter) {
    this.eventEmitter = eventEmitter;
    this.secretStorage = context.secrets;
    this.config = this.loadConfiguration();
    this.setupConfigurationWatcher();
  }

  private loadConfiguration(): ExtensionConfig {
    const config = vscode.workspace.getConfiguration("aiAssistant");

    return {
      activeModel: config.get("activeModel", "openai-gpt-4"),
      enableInlineCompletions: config.get("enableInlineCompletions", true),
      completionDelay: config.get("completionDelay", 300),
      maxTokens: config.get("maxTokens", 150),
      temperature: config.get("temperature", 0.2),
      contextLines: config.get("contextLines", 50),
      enableCache: config.get("enableCache", true),
      cacheSize: config.get("cacheSize", 100),
      models: this.loadModelConfigurations(),
    };
  }

  private loadModelConfigurations(): { [key: string]: ModelConfig } {
    const config = vscode.workspace.getConfiguration("aiAssistant");

    const models: { [key: string]: ModelConfig } = {
      "openai-gpt-4": {
        name: "openai-gpt-4",
        provider: "openai",
        model: "gpt-4",
        apiKey: config.get("openai.apiKey", ""),
        temperature: 0.2,
        maxTokens: 8192,
        timeout: 30000,
      },
      "openai-gpt-3.5-turbo": {
        name: "openai-gpt-3.5-turbo",
        provider: "openai",
        model: "gpt-3.5-turbo",
        apiKey: config.get("openai.apiKey", ""),
        temperature: 0.2,
        maxTokens: 4096,
        timeout: 30000,
      },
      "claude-3-sonnet": {
        name: "claude-3-sonnet",
        provider: "anthropic",
        model: "claude-3-sonnet-20240229",
        apiKey: config.get("anthropic.apiKey", ""),
        temperature: 0.2,
        maxTokens: 100000,
        timeout: 30000,
      },
      "claude-3-haiku": {
        name: "claude-3-haiku",
        provider: "anthropic",
        model: "claude-3-haiku-20240307",
        apiKey: config.get("anthropic.apiKey", ""),
        temperature: 0.2,
        maxTokens: 100000,
        timeout: 30000,
      },
      "gemini-pro": {
        name: "gemini-pro",
        provider: "google",
        model: "gemini-pro",
        apiKey: config.get("google.apiKey", ""),
        temperature: 0.2,
        maxTokens: 30720,
        timeout: 30000,
      },
      "local-ollama": {
        name: "local-ollama",
        provider: "ollama",
        model: config.get("ollama.model", "codellama"),
        endpoint: config.get("ollama.endpoint", "http://localhost:11434"),
        temperature: 0.2,
        maxTokens: 4096,
        timeout: 30000,
      },
      "local-llama-cpp": {
        name: "local-llama-cpp",
        provider: "llama-cpp",
        endpoint: config.get("llamaCpp.endpoint", "http://localhost:8080"),
        temperature: 0.2,
        maxTokens: 2048,
        timeout: 30000,
      },
    };

    return models;
  }

  private setupConfigurationWatcher(): void {
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("aiAssistant")) {
        const oldConfig = { ...this.config };
        this.config = this.loadConfiguration();

        this.eventEmitter.emit("model-changed", {
          oldModel: oldConfig.activeModel,
          newModel: this.config.activeModel,
        });
      }
    });
  }

  public getConfiguration(): ExtensionConfig {
    return { ...this.config };
  }

  public getModelConfig(modelName: string): ModelConfig | undefined {
    return this.config.models[modelName];
  }

  public getAllModelConfigs(): { [key: string]: ModelConfig } {
    return { ...this.config.models };
  }

  public getActiveModelConfig(): ModelConfig | undefined {
    return this.config.models[this.config.activeModel];
  }

  public async setActiveModel(modelName: string): Promise<void> {
    if (!this.config.models[modelName]) {
      throw new Error(`Model ${modelName} not found in configuration`);
    }

    const config = vscode.workspace.getConfiguration("aiAssistant");
    await config.update(
      "activeModel",
      modelName,
      vscode.ConfigurationTarget.Global
    );
  }

  public async updateModelConfig(
    modelName: string,
    updates: Partial<ModelConfig>
  ): Promise<void> {
    const currentConfig = this.config.models[modelName];
    if (!currentConfig) {
      throw new Error(`Model ${modelName} not found`);
    }

    const updatedConfig = { ...currentConfig, ...updates };
    this.config.models[modelName] = updatedConfig;

    // Update VS Code configuration
    const config = vscode.workspace.getConfiguration("aiAssistant");

    if (updates.apiKey !== undefined) {
      const provider = currentConfig.provider;
      await config.update(
        `${provider}.apiKey`,
        updates.apiKey,
        vscode.ConfigurationTarget.Global
      );
    }

    if (updates.endpoint !== undefined) {
      const provider = currentConfig.provider;
      await config.update(
        `${provider}.endpoint`,
        updates.endpoint,
        vscode.ConfigurationTarget.Global
      );
    }

    if (updates.model !== undefined) {
      const provider = currentConfig.provider;
      await config.update(
        `${provider}.model`,
        updates.model,
        vscode.ConfigurationTarget.Global
      );
    }
  }

  public async addCustomModel(modelConfig: ModelConfig): Promise<void> {
    this.config.models[modelConfig.name] = modelConfig;

    // Store in VS Code settings
    const config = vscode.workspace.getConfiguration("aiAssistant");
    const customModels: { [key: string]: ModelConfig } = config.get(
      "customModels",
      {}
    );
    customModels[modelConfig.name] = modelConfig;
    await config.update(
      "customModels",
      customModels,
      vscode.ConfigurationTarget.Global
    );
  }

  public async removeCustomModel(modelName: string): Promise<void> {
    if (this.config.activeModel === modelName) {
      throw new Error("Cannot remove the currently active model");
    }

    delete this.config.models[modelName];

    const config = vscode.workspace.getConfiguration("aiAssistant");
    const customModels: { [key: string]: ModelConfig } = config.get(
      "customModels",
      {}
    );
    delete customModels[modelName];
    await config.update(
      "customModels",
      customModels,
      vscode.ConfigurationTarget.Global
    );
  }

  // Secure API key management
  public async storeApiKey(provider: string, apiKey: string): Promise<void> {
    const key = `aiAssistant.${provider}.apiKey`;
    await this.secretStorage.store(key, apiKey);

    // Update the model configs
    Object.values(this.config.models).forEach((model) => {
      if (model.provider === provider) {
        model.apiKey = apiKey;
      }
    });
  }

  public async getApiKey(provider: string): Promise<string | undefined> {
    const key = `aiAssistant.${provider}.apiKey`;
    return await this.secretStorage.get(key);
  }

  public async deleteApiKey(provider: string): Promise<void> {
    const key = `aiAssistant.${provider}.apiKey`;
    await this.secretStorage.delete(key);

    // Update the model configs
    Object.values(this.config.models).forEach((model) => {
      if (model.provider === provider) {
        model.apiKey = "";
      }
    });
  }

  // Configuration validation
  public async validateConfiguration(): Promise<{
    [modelName: string]: boolean;
  }> {
    const results: { [modelName: string]: boolean } = {};

    for (const [modelName, modelConfig] of Object.entries(this.config.models)) {
      try {
        // Check if API key is available for remote models
        if (["openai", "anthropic", "google"].includes(modelConfig.provider)) {
          const apiKey = await this.getApiKey(modelConfig.provider);
          if (!apiKey && !modelConfig.apiKey) {
            results[modelName] = false;
            continue;
          }
        }

        // For local models, check if endpoint is accessible
        if (["ollama", "llama-cpp"].includes(modelConfig.provider)) {
          if (!modelConfig.endpoint) {
            results[modelName] = false;
            continue;
          }
        }

        results[modelName] = true;
      } catch {
        results[modelName] = false;
      }
    }

    return results;
  }

  // Export/Import configuration
  public exportConfiguration(): string {
    const exportData = {
      version: "1.0",
      timestamp: new Date().toISOString(),
      config: {
        ...this.config,
        models: Object.fromEntries(
          Object.entries(this.config.models).map(([name, config]) => [
            name,
            { ...config, apiKey: config.apiKey ? "[REDACTED]" : "" },
          ])
        ),
      },
    };

    return JSON.stringify(exportData, null, 2);
  }

  public async importConfiguration(configJson: string): Promise<void> {
    try {
      const importData = JSON.parse(configJson);

      if (!importData.config) {
        throw new Error("Invalid configuration format");
      }

      const config = vscode.workspace.getConfiguration("aiAssistant");

      // Import basic settings
      if (importData.config.activeModel) {
        await config.update(
          "activeModel",
          importData.config.activeModel,
          vscode.ConfigurationTarget.Global
        );
      }

      if (importData.config.enableInlineCompletions !== undefined) {
        await config.update(
          "enableInlineCompletions",
          importData.config.enableInlineCompletions,
          vscode.ConfigurationTarget.Global
        );
      }

      if (importData.config.maxTokens) {
        await config.update(
          "maxTokens",
          importData.config.maxTokens,
          vscode.ConfigurationTarget.Global
        );
      }

      if (importData.config.temperature !== undefined) {
        await config.update(
          "temperature",
          importData.config.temperature,
          vscode.ConfigurationTarget.Global
        );
      }

      // Import custom models (excluding API keys)
      if (importData.config.models) {
        const customModels: { [key: string]: ModelConfig } = {};
        Object.entries(importData.config.models).forEach(
          ([name, modelConfig]: [string, any]) => {
            if (!this.isBuiltInModel(name)) {
              customModels[name] = { ...modelConfig, apiKey: "" };
            }
          }
        );

        if (Object.keys(customModels).length > 0) {
          await config.update(
            "customModels",
            customModels,
            vscode.ConfigurationTarget.Global
          );
        }
      }

      // Reload configuration
      this.config = this.loadConfiguration();
    } catch (error) {
      throw new Error(`Failed to import configuration: ${error}`);
    }
  }

  private isBuiltInModel(modelName: string): boolean {
    const builtInModels = [
      "openai-gpt-4",
      "openai-gpt-3.5-turbo",
      "claude-3-sonnet",
      "claude-3-haiku",
      "gemini-pro",
      "local-ollama",
      "local-llama-cpp",
    ];
    return builtInModels.includes(modelName);
  }

  // Reset configuration to defaults
  public async resetConfiguration(): Promise<void> {
    const config = vscode.workspace.getConfiguration("aiAssistant");

    // Reset all settings to default
    await config.update(
      "activeModel",
      undefined,
      vscode.ConfigurationTarget.Global
    );
    await config.update(
      "enableInlineCompletions",
      undefined,
      vscode.ConfigurationTarget.Global
    );
    await config.update(
      "completionDelay",
      undefined,
      vscode.ConfigurationTarget.Global
    );
    await config.update(
      "maxTokens",
      undefined,
      vscode.ConfigurationTarget.Global
    );
    await config.update(
      "temperature",
      undefined,
      vscode.ConfigurationTarget.Global
    );
    await config.update(
      "contextLines",
      undefined,
      vscode.ConfigurationTarget.Global
    );
    await config.update(
      "enableCache",
      undefined,
      vscode.ConfigurationTarget.Global
    );
    await config.update(
      "cacheSize",
      undefined,
      vscode.ConfigurationTarget.Global
    );
    await config.update(
      "customModels",
      undefined,
      vscode.ConfigurationTarget.Global
    );

    // Clear all stored API keys
    const providers = ["openai", "anthropic", "google"];
    for (const provider of providers) {
      await this.deleteApiKey(provider);
    }

    // Reload configuration
    this.config = this.loadConfiguration();
  }

  public dispose(): void {
    // Cleanup if needed
  }
}
