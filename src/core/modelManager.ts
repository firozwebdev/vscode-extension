import * as vscode from 'vscode';
import { 
  AIModel, 
  ModelProvider, 
  ModelConfig, 
  CompletionRequest, 
  CompletionResponse, 
  ChatRequest, 
  ChatResponse,
  ModelInfo,
  ExtensionConfig
} from '../types';
import { EventEmitter } from '../utils/eventEmitter';
import { CompletionCache } from '../utils/cache';

export class UnifiedModelManager {
  private models: Map<string, AIModel> = new Map();
  private providers: Map<string, ModelProvider> = new Map();
  private activeModel: string = '';
  private cache: CompletionCache;
  private eventEmitter: EventEmitter;
  private config: ExtensionConfig;

  constructor(eventEmitter: EventEmitter) {
    this.eventEmitter = eventEmitter;
    this.cache = new CompletionCache();
    this.config = this.loadConfig();
    this.setupConfigWatcher();
  }

  private loadConfig(): ExtensionConfig {
    const config = vscode.workspace.getConfiguration('aiAssistant');
    return {
      activeModel: config.get('activeModel', 'openai-gpt-4'),
      enableInlineCompletions: config.get('enableInlineCompletions', true),
      completionDelay: config.get('completionDelay', 300),
      maxTokens: config.get('maxTokens', 150),
      temperature: config.get('temperature', 0.2),
      contextLines: config.get('contextLines', 50),
      enableCache: config.get('enableCache', true),
      cacheSize: config.get('cacheSize', 100),
      models: {}
    };
  }

  private setupConfigWatcher(): void {
    vscode.workspace.onDidChangeConfiguration(e => {
      if (e.affectsConfiguration('aiAssistant')) {
        const oldModel = this.activeModel;
        this.config = this.loadConfig();
        
        if (oldModel !== this.config.activeModel) {
          this.setActiveModel(this.config.activeModel);
          this.eventEmitter.emit('model-changed', {
            oldModel,
            newModel: this.config.activeModel
          });
        }

        // Update cache size if changed
        if (this.cache.getStats().maxSize !== this.config.cacheSize) {
          this.cache = new CompletionCache(this.config.cacheSize);
        }
      }
    });
  }

  registerProvider(provider: ModelProvider): void {
    this.providers.set(provider.name, provider);
  }

  async registerModel(name: string, config: ModelConfig): Promise<void> {
    const provider = this.providers.get(config.provider);
    if (!provider) {
      throw new Error(`Provider ${config.provider} not found`);
    }

    try {
      const model = provider.createModel(config);
      const isAvailable = await model.isAvailable();
      
      if (!isAvailable) {
        throw new Error(`Model ${name} is not available`);
      }

      this.models.set(name, model);
      
      if (!this.activeModel) {
        this.setActiveModel(name);
      }
    } catch (error) {
      this.eventEmitter.emit('error', {
        error: error as Error,
        context: `Failed to register model ${name}`
      });
      throw error;
    }
  }

  setActiveModel(modelName: string): void {
    if (!this.models.has(modelName)) {
      throw new Error(`Model ${modelName} not found`);
    }
    this.activeModel = modelName;
  }

  getActiveModel(): AIModel | undefined {
    return this.models.get(this.activeModel);
  }

  getActiveModelName(): string {
    return this.activeModel;
  }

  getAvailableModels(): string[] {
    return Array.from(this.models.keys());
  }

  getModelInfo(modelName?: string): ModelInfo | undefined {
    const model = modelName ? this.models.get(modelName) : this.getActiveModel();
    return model?.getInfo();
  }

  async generateCompletion(request: CompletionRequest, modelName?: string): Promise<CompletionResponse> {
    const model = modelName ? this.models.get(modelName) : this.getActiveModel();
    if (!model) {
      throw new Error(`Model ${modelName || this.activeModel} not found`);
    }

    // Check cache if enabled
    if (this.config.enableCache) {
      const cacheKey = this.cache.generateKey(
        request.prompt,
        modelName || this.activeModel,
        request.temperature || this.config.temperature,
        request.maxTokens || this.config.maxTokens
      );

      const cachedResult = this.cache.get(cacheKey);
      if (cachedResult) {
        this.eventEmitter.emit('cache-hit', {
          key: cacheKey,
          model: modelName || this.activeModel
        });

        return {
          text: cachedResult,
          confidence: 1.0,
          model: modelName || this.activeModel,
          tokens: 0,
          duration: 0,
          cached: true
        };
      }

      this.eventEmitter.emit('cache-miss', {
        key: cacheKey,
        model: modelName || this.activeModel
      });
    }

    try {
      const startTime = Date.now();
      const response = await model.generateCompletion(request);
      const duration = Date.now() - startTime;

      // Cache the result if enabled
      if (this.config.enableCache && response.text) {
        const cacheKey = this.cache.generateKey(
          request.prompt,
          modelName || this.activeModel,
          request.temperature || this.config.temperature,
          request.maxTokens || this.config.maxTokens
        );
        this.cache.set(cacheKey, response.text, modelName || this.activeModel);
      }

      this.eventEmitter.emit('completion-generated', {
        text: response.text,
        model: response.model,
        duration
      });

      return response;
    } catch (error) {
      this.eventEmitter.emit('error', {
        error: error as Error,
        context: `Failed to generate completion with model ${modelName || this.activeModel}`
      });
      throw error;
    }
  }

  async generateChat(request: ChatRequest, modelName?: string): Promise<ChatResponse> {
    const model = modelName ? this.models.get(modelName) : this.getActiveModel();
    if (!model) {
      throw new Error(`Model ${modelName || this.activeModel} not found`);
    }

    try {
      const response = await model.generateChat(request);
      
      this.eventEmitter.emit('chat-message', {
        message: request.messages[request.messages.length - 1],
        response: {
          role: 'assistant',
          content: response.message,
          timestamp: Date.now(),
          metadata: {
            model: response.model,
            tokens: response.tokens,
            duration: response.duration
          }
        }
      });

      return response;
    } catch (error) {
      this.eventEmitter.emit('error', {
        error: error as Error,
        context: `Failed to generate chat response with model ${modelName || this.activeModel}`
      });
      throw error;
    }
  }

  async validateModel(modelName: string): Promise<boolean> {
    const model = this.models.get(modelName);
    if (!model) {
      return false;
    }

    try {
      return await model.validateConfig();
    } catch {
      return false;
    }
  }

  getCacheStats() {
    return this.cache.getStats();
  }

  clearCache(modelName?: string): void {
    if (modelName) {
      this.cache.clearModel(modelName);
    } else {
      this.cache.clear();
    }
  }

  getConfig(): ExtensionConfig {
    return { ...this.config };
  }

  dispose(): void {
    this.cache.clear();
    this.models.clear();
    this.providers.clear();
  }
}
