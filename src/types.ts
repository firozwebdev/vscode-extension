// Core types and interfaces for the AI Code Assistant extension

export interface CodeContext {
  language: string;
  filePath: string;
  fullText: string;
  cursorPosition: number;
  selectedText?: string;
  projectContext?: ProjectContext;
}

export interface ProjectContext {
  rootPath: string;
  packageJson?: any;
  gitBranch?: string;
  recentFiles: string[];
  dependencies: string[];
}

export interface ChatMessage {
  role: "user" | "assistant" | "system";
  content: string;
  timestamp: number;
  metadata?: {
    model?: string;
    tokens?: number;
    duration?: number;
  };
}

export interface ModelInfo {
  name: string;
  provider: string;
  type: "local" | "remote";
  capabilities: ModelCapabilities;
  maxTokens: number;
  costPerToken?: number;
}

export interface ModelCapabilities {
  codeCompletion: boolean;
  chat: boolean;
  codeExplanation: boolean;
  refactoring: boolean;
  documentation: boolean;
  errorAnalysis: boolean;
  multiLanguage: boolean;
}

export interface CompletionRequest {
  prompt: string;
  context: CodeContext;
  maxTokens?: number;
  temperature?: number;
  stopSequences?: string[];
}

export interface CompletionResponse {
  text: string;
  confidence: number;
  model: string;
  tokens: number;
  duration: number;
  cached: boolean;
}

export interface ChatRequest {
  messages: ChatMessage[];
  context?: CodeContext;
  maxTokens?: number;
  temperature?: number;
}

export interface ChatResponse {
  message: string;
  model: string;
  tokens: number;
  duration: number;
}

export interface ModelConfig {
  name: string;
  provider: string;
  endpoint?: string;
  apiKey?: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
  timeout?: number;
  retries?: number;
}

export interface CacheEntry {
  key: string;
  value: string;
  timestamp: number;
  model: string;
  hits: number;
}

export interface AIModel {
  getInfo(): ModelInfo;
  generateCompletion(request: CompletionRequest): Promise<CompletionResponse>;
  generateChat(request: ChatRequest): Promise<ChatResponse>;
  isAvailable(): Promise<boolean>;
  validateConfig(): Promise<boolean>;
}

export interface ModelProvider {
  name: string;
  createModel(config: ModelConfig): AIModel;
  validateConfig(config: ModelConfig): Promise<boolean>;
  getAvailableModels(): Promise<string[]>;
}

export interface ExtensionConfig {
  activeModel: string;
  enableInlineCompletions: boolean;
  completionDelay: number;
  maxTokens: number;
  temperature: number;
  contextLines: number;
  enableCache: boolean;
  cacheSize: number;
  models: { [key: string]: ModelConfig };
}

export interface AnalysisResult {
  type: "explanation" | "refactoring" | "documentation" | "error-fix";
  content: string;
  suggestions: string[];
  confidence: number;
  model: string;
}

export interface ErrorInfo {
  message: string;
  line: number;
  column: number;
  severity: "error" | "warning" | "info";
  source: string;
}

export interface RefactoringOptions {
  type: "extract-function" | "rename-variable" | "optimize" | "modernize";
  target: string;
  preserveComments?: boolean;
  addDocumentation?: boolean;
}

export interface DocumentationOptions {
  style: "standard" | "jsdoc" | "sphinx" | "google" | "numpy";
  includeExamples?: boolean;
  includeTypes?: boolean;
}

// Event types for extension communication
export interface ExtensionEvents {
  "model-changed": { oldModel: string; newModel: string };
  "completion-generated": { text: string; model: string; duration: number };
  "chat-message": { message: ChatMessage; response: ChatMessage };
  error: { error: Error; context: string };
  "cache-hit": { key: string; model: string };
  "cache-miss": { key: string; model: string };
}

export type EventCallback<T = any> = (data: T) => void;

export interface EventEmitter {
  on<K extends keyof ExtensionEvents>(
    event: K,
    callback: EventCallback<ExtensionEvents[K]>
  ): void;
  off<K extends keyof ExtensionEvents>(
    event: K,
    callback: EventCallback<ExtensionEvents[K]>
  ): void;
  emit<K extends keyof ExtensionEvents>(
    event: K,
    data: ExtensionEvents[K]
  ): void;
}
