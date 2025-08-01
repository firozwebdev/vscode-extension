import axios from "axios";
import {
  AIModel,
  ChatMessage,
  ChatRequest,
  ChatResponse,
  CompletionRequest,
  CompletionResponse,
  ModelCapabilities,
  ModelConfig,
  ModelInfo,
  ModelProvider,
} from "../types";

export class RemoteModelProvider implements ModelProvider {
  name = "remote";

  createModel(config: ModelConfig): AIModel {
    switch (config.provider) {
      case "openai":
        return new OpenAIModel(config);
      case "anthropic":
        return new AnthropicModel(config);
      case "google":
        return new GoogleModel(config);
      default:
        throw new Error(`Unsupported remote provider: ${config.provider}`);
    }
  }

  async validateConfig(config: ModelConfig): Promise<boolean> {
    try {
      const model = this.createModel(config);
      return await model.validateConfig();
    } catch {
      return false;
    }
  }

  async getAvailableModels(): Promise<string[]> {
    return [
      "gpt-4",
      "gpt-4-turbo",
      "gpt-3.5-turbo",
      "claude-3-opus",
      "claude-3-sonnet",
      "claude-3-haiku",
      "gemini-pro",
      "gemini-pro-vision",
    ];
  }
}

class OpenAIModel implements AIModel {
  private config: ModelConfig;
  private apiKey: string;
  private baseURL: string;

  constructor(config: ModelConfig) {
    this.config = config;
    this.apiKey = config.apiKey || "";
    this.baseURL = config.endpoint || "https://api.openai.com/v1";
  }

  getInfo(): ModelInfo {
    const capabilities: ModelCapabilities = {
      codeCompletion: true,
      chat: true,
      codeExplanation: true,
      refactoring: true,
      documentation: true,
      errorAnalysis: true,
      multiLanguage: true,
    };

    let maxTokens = 4096;
    if (this.config.model?.includes("gpt-4")) {
      maxTokens = this.config.model.includes("turbo") ? 128000 : 8192;
    }

    return {
      name: this.config.name,
      provider: "openai",
      type: "remote",
      capabilities,
      maxTokens,
      costPerToken: this.getCostPerToken(),
    };
  }

  private getCostPerToken(): number {
    const model = this.config.model || "gpt-3.5-turbo";
    const costs: { [key: string]: number } = {
      "gpt-4": 0.00003,
      "gpt-4-turbo": 0.00001,
      "gpt-3.5-turbo": 0.0000015,
    };
    return costs[model] || 0.000002;
  }

  async isAvailable(): Promise<boolean> {
    return this.validateConfig();
  }

  async validateConfig(): Promise<boolean> {
    if (!this.apiKey) {
      return false;
    }

    try {
      const response = await axios.get(`${this.baseURL}/models`, {
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
        },
        timeout: 10000,
      });
      return response.status === 200;
    } catch {
      return false;
    }
  }

  async generateCompletion(
    request: CompletionRequest
  ): Promise<CompletionResponse> {
    const startTime = Date.now();

    try {
      const prompt = this.buildCompletionPrompt(request);

      const response = await axios.post(
        `${this.baseURL}/chat/completions`,
        {
          model: this.config.model || "gpt-3.5-turbo",
          messages: [
            {
              role: "system",
              content:
                "You are an expert code assistant. Provide accurate, concise code completions.",
            },
            {
              role: "user",
              content: prompt,
            },
          ],
          max_tokens: request.maxTokens || this.config.maxTokens || 150,
          temperature: request.temperature || this.config.temperature || 0.2,
          stop: request.stopSequences || ["\n\n", "```"],
        },
        {
          headers: {
            Authorization: `Bearer ${this.apiKey}`,
            "Content-Type": "application/json",
          },
          timeout: this.config.timeout || 30000,
        }
      );

      const duration = Date.now() - startTime;
      const choice = response.data.choices[0];

      return {
        text: choice.message.content.trim(),
        confidence: this.calculateConfidence(choice),
        model: this.config.name,
        tokens: response.data.usage?.total_tokens || 0,
        duration,
        cached: false,
      };
    } catch (error: any) {
      throw new Error(
        `OpenAI completion failed: ${
          error.response?.data?.error?.message || error.message
        }`
      );
    }
  }

  async generateChat(request: ChatRequest): Promise<ChatResponse> {
    const startTime = Date.now();

    try {
      const messages = this.formatMessages(request.messages);

      const response = await axios.post(
        `${this.baseURL}/chat/completions`,
        {
          model: this.config.model || "gpt-3.5-turbo",
          messages,
          max_tokens: request.maxTokens || this.config.maxTokens || 1000,
          temperature: request.temperature || this.config.temperature || 0.7,
        },
        {
          headers: {
            Authorization: `Bearer ${this.apiKey}`,
            "Content-Type": "application/json",
          },
          timeout: this.config.timeout || 30000,
        }
      );

      const duration = Date.now() - startTime;

      return {
        message: response.data.choices[0].message.content,
        model: this.config.name,
        tokens: response.data.usage?.total_tokens || 0,
        duration,
      };
    } catch (error: any) {
      throw new Error(
        `OpenAI chat failed: ${
          error.response?.data?.error?.message || error.message
        }`
      );
    }
  }

  private buildCompletionPrompt(request: CompletionRequest): string {
    const { context } = request;
    let prompt = `Language: ${context.language}\n`;

    if (context.filePath) {
      prompt += `File: ${context.filePath}\n`;
    }

    // Add code context
    const lines = context.fullText.split("\n");
    const cursorLine = this.getCursorLine(
      context.fullText,
      context.cursorPosition
    );
    const startLine = Math.max(0, cursorLine - 15);
    const endLine = Math.min(lines.length, cursorLine + 5);

    const contextLines = lines.slice(startLine, endLine).join("\n");
    prompt += `\nContext:\n${contextLines}\n\n`;
    prompt += `Complete the following code:\n${request.prompt}`;

    return prompt;
  }

  private formatMessages(messages: ChatMessage[]): any[] {
    return messages.map((msg) => ({
      role: msg.role,
      content: msg.content,
    }));
  }

  private calculateConfidence(choice: any): number {
    // OpenAI doesn't provide confidence scores, so we estimate based on finish_reason
    if (choice.finish_reason === "stop") {
      return 0.9;
    } else if (choice.finish_reason === "length") {
      return 0.7;
    }
    return 0.5;
  }

  private getCursorLine(text: string, position: number): number {
    return text.substring(0, position).split("\n").length - 1;
  }
}

class AnthropicModel implements AIModel {
  private config: ModelConfig;
  private apiKey: string;
  private baseURL: string;

  constructor(config: ModelConfig) {
    this.config = config;
    this.apiKey = config.apiKey || "";
    this.baseURL = config.endpoint || "https://api.anthropic.com/v1";
  }

  getInfo(): ModelInfo {
    return {
      name: this.config.name,
      provider: "anthropic",
      type: "remote",
      capabilities: {
        codeCompletion: true,
        chat: true,
        codeExplanation: true,
        refactoring: true,
        documentation: true,
        errorAnalysis: true,
        multiLanguage: true,
      },
      maxTokens: this.config.model?.includes("opus") ? 200000 : 100000,
      costPerToken: this.getCostPerToken(),
    };
  }

  private getCostPerToken(): number {
    const model = this.config.model || "claude-3-sonnet";
    const costs: { [key: string]: number } = {
      "claude-3-opus": 0.000015,
      "claude-3-sonnet": 0.000003,
      "claude-3-haiku": 0.00000025,
    };
    return costs[model] || 0.000003;
  }

  async isAvailable(): Promise<boolean> {
    return this.validateConfig();
  }

  async validateConfig(): Promise<boolean> {
    if (!this.apiKey) {
      return false;
    }

    try {
      // Test with a simple message
      const response = await axios.post(
        `${this.baseURL}/messages`,
        {
          model: this.config.model || "claude-3-sonnet-20240229",
          max_tokens: 10,
          messages: [{ role: "user", content: "Hi" }],
        },
        {
          headers: {
            "x-api-key": this.apiKey,
            "Content-Type": "application/json",
            "anthropic-version": "2023-06-01",
          },
          timeout: 10000,
        }
      );
      return response.status === 200;
    } catch {
      return false;
    }
  }

  async generateCompletion(
    request: CompletionRequest
  ): Promise<CompletionResponse> {
    const startTime = Date.now();

    try {
      const prompt = this.buildCompletionPrompt(request);

      const response = await axios.post(
        `${this.baseURL}/messages`,
        {
          model: this.config.model || "claude-3-sonnet-20240229",
          max_tokens: request.maxTokens || this.config.maxTokens || 150,
          messages: [
            {
              role: "user",
              content: prompt,
            },
          ],
          temperature: request.temperature || this.config.temperature || 0.2,
        },
        {
          headers: {
            "x-api-key": this.apiKey,
            "Content-Type": "application/json",
            "anthropic-version": "2023-06-01",
          },
          timeout: this.config.timeout || 30000,
        }
      );

      const duration = Date.now() - startTime;

      return {
        text: response.data.content[0].text.trim(),
        confidence: 0.9, // Claude generally provides high-quality responses
        model: this.config.name,
        tokens: response.data.usage?.output_tokens || 0,
        duration,
        cached: false,
      };
    } catch (error: any) {
      throw new Error(
        `Anthropic completion failed: ${
          error.response?.data?.error?.message || error.message
        }`
      );
    }
  }

  async generateChat(request: ChatRequest): Promise<ChatResponse> {
    const startTime = Date.now();

    try {
      const messages = this.formatMessages(request.messages);

      const response = await axios.post(
        `${this.baseURL}/messages`,
        {
          model: this.config.model || "claude-3-sonnet-20240229",
          max_tokens: request.maxTokens || this.config.maxTokens || 1000,
          messages,
          temperature: request.temperature || this.config.temperature || 0.7,
        },
        {
          headers: {
            "x-api-key": this.apiKey,
            "Content-Type": "application/json",
            "anthropic-version": "2023-06-01",
          },
          timeout: this.config.timeout || 30000,
        }
      );

      const duration = Date.now() - startTime;

      return {
        message: response.data.content[0].text,
        model: this.config.name,
        tokens: response.data.usage?.output_tokens || 0,
        duration,
      };
    } catch (error: any) {
      throw new Error(
        `Anthropic chat failed: ${
          error.response?.data?.error?.message || error.message
        }`
      );
    }
  }

  private buildCompletionPrompt(request: CompletionRequest): string {
    const { context } = request;
    return `You are an expert code assistant. Complete the following code accurately and concisely.

Language: ${context.language}
File: ${context.filePath || "untitled"}

Context:
${this.getRelevantContext(context)}

Complete this code:
${request.prompt}

Provide only the completion, no explanations.`;
  }

  private formatMessages(messages: ChatMessage[]): any[] {
    return messages
      .filter((msg) => msg.role !== "system") // Claude handles system messages differently
      .map((msg) => ({
        role: msg.role,
        content: msg.content,
      }));
  }

  private getRelevantContext(context: any): string {
    const lines = context.fullText.split("\n");
    const cursorLine = this.getCursorLine(
      context.fullText,
      context.cursorPosition
    );
    const startLine = Math.max(0, cursorLine - 10);
    const endLine = Math.min(lines.length, cursorLine + 5);

    return lines.slice(startLine, endLine).join("\n");
  }

  private getCursorLine(text: string, position: number): number {
    return text.substring(0, position).split("\n").length - 1;
  }
}

class GoogleModel implements AIModel {
  private config: ModelConfig;
  private apiKey: string;
  private baseURL: string;

  constructor(config: ModelConfig) {
    this.config = config;
    this.apiKey = config.apiKey || "";
    this.baseURL =
      config.endpoint || "https://generativelanguage.googleapis.com/v1beta";
  }

  getInfo(): ModelInfo {
    return {
      name: this.config.name,
      provider: "google",
      type: "remote",
      capabilities: {
        codeCompletion: true,
        chat: true,
        codeExplanation: true,
        refactoring: true,
        documentation: true,
        errorAnalysis: true,
        multiLanguage: true,
      },
      maxTokens: 30720,
      costPerToken: 0.000001,
    };
  }

  async isAvailable(): Promise<boolean> {
    return this.validateConfig();
  }

  async validateConfig(): Promise<boolean> {
    if (!this.apiKey) {
      return false;
    }

    try {
      const response = await axios.get(
        `${this.baseURL}/models?key=${this.apiKey}`,
        {
          timeout: 10000,
        }
      );
      return response.status === 200;
    } catch {
      return false;
    }
  }

  async generateCompletion(
    request: CompletionRequest
  ): Promise<CompletionResponse> {
    const startTime = Date.now();

    try {
      const prompt = this.buildCompletionPrompt(request);

      const response = await axios.post(
        `${this.baseURL}/models/${
          this.config.model || "gemini-pro"
        }:generateContent?key=${this.apiKey}`,
        {
          contents: [
            {
              parts: [{ text: prompt }],
            },
          ],
          generationConfig: {
            temperature: request.temperature || this.config.temperature || 0.2,
            maxOutputTokens: request.maxTokens || this.config.maxTokens || 150,
            stopSequences: request.stopSequences || ["\n\n", "```"],
          },
        },
        {
          headers: {
            "Content-Type": "application/json",
          },
          timeout: this.config.timeout || 30000,
        }
      );

      const duration = Date.now() - startTime;
      const candidate = response.data.candidates[0];

      return {
        text: candidate.content.parts[0].text.trim(),
        confidence: this.calculateConfidence(candidate),
        model: this.config.name,
        tokens: response.data.usageMetadata?.totalTokenCount || 0,
        duration,
        cached: false,
      };
    } catch (error: any) {
      throw new Error(
        `Google AI completion failed: ${
          error.response?.data?.error?.message || error.message
        }`
      );
    }
  }

  async generateChat(request: ChatRequest): Promise<ChatResponse> {
    const startTime = Date.now();

    try {
      const contents = this.formatMessages(request.messages);

      const response = await axios.post(
        `${this.baseURL}/models/${
          this.config.model || "gemini-pro"
        }:generateContent?key=${this.apiKey}`,
        {
          contents,
          generationConfig: {
            temperature: request.temperature || this.config.temperature || 0.7,
            maxOutputTokens: request.maxTokens || this.config.maxTokens || 1000,
          },
        },
        {
          headers: {
            "Content-Type": "application/json",
          },
          timeout: this.config.timeout || 30000,
        }
      );

      const duration = Date.now() - startTime;

      return {
        message: response.data.candidates[0].content.parts[0].text,
        model: this.config.name,
        tokens: response.data.usageMetadata?.totalTokenCount || 0,
        duration,
      };
    } catch (error: any) {
      throw new Error(
        `Google AI chat failed: ${
          error.response?.data?.error?.message || error.message
        }`
      );
    }
  }

  private buildCompletionPrompt(request: CompletionRequest): string {
    const { context } = request;
    return `You are an expert code assistant. Complete the following code accurately and concisely.

Language: ${context.language}
File: ${context.filePath || "untitled"}

Context:
${this.getRelevantContext(context)}

Complete this code:
${request.prompt}

Provide only the completion, no explanations.`;
  }

  private formatMessages(messages: ChatMessage[]): any[] {
    return messages.map((msg) => ({
      role: msg.role === "assistant" ? "model" : "user",
      parts: [{ text: msg.content }],
    }));
  }

  private calculateConfidence(candidate: any): number {
    if (candidate.finishReason === "STOP") {
      return 0.9;
    } else if (candidate.finishReason === "MAX_TOKENS") {
      return 0.7;
    }
    return 0.5;
  }

  private getRelevantContext(context: any): string {
    const lines = context.fullText.split("\n");
    const cursorLine = this.getCursorLine(
      context.fullText,
      context.cursorPosition
    );
    const startLine = Math.max(0, cursorLine - 10);
    const endLine = Math.min(lines.length, cursorLine + 5);

    return lines.slice(startLine, endLine).join("\n");
  }

  private getCursorLine(text: string, position: number): number {
    return text.substring(0, position).split("\n").length - 1;
  }
}
