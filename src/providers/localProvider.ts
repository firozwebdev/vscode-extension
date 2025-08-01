import axios from "axios";
import {
  AIModel,
  ChatRequest,
  ChatResponse,
  CompletionRequest,
  CompletionResponse,
  ModelConfig,
  ModelInfo,
  ModelProvider,
} from "../types";

export class LocalModelProvider implements ModelProvider {
  name = "local";

  createModel(config: ModelConfig): AIModel {
    switch (config.provider) {
      case "ollama":
        return new OllamaModel(config);
      case "llama-cpp":
        return new LlamaCppModel(config);
      default:
        throw new Error(`Unsupported local provider: ${config.provider}`);
    }
  }

  async validateConfig(config: ModelConfig): Promise<boolean> {
    try {
      const model = this.createModel(config);
      return await model.isAvailable();
    } catch {
      return false;
    }
  }

  async getAvailableModels(): Promise<string[]> {
    // This would typically query the local server for available models
    return ["codellama", "llama2", "mistral", "deepseek-coder"];
  }
}

class OllamaModel implements AIModel {
  private config: ModelConfig;
  private endpoint: string;

  constructor(config: ModelConfig) {
    this.config = config;
    this.endpoint = config.endpoint || "http://localhost:11434";
  }

  getInfo(): ModelInfo {
    return {
      name: this.config.name,
      provider: "ollama",
      type: "local",
      capabilities: {
        codeCompletion: true,
        chat: true,
        codeExplanation: true,
        refactoring: true,
        documentation: true,
        errorAnalysis: true,
        multiLanguage: true,
      },
      maxTokens: this.config.maxTokens || 4096,
    };
  }

  async isAvailable(): Promise<boolean> {
    try {
      const response = await axios.get(`${this.endpoint}/api/tags`, {
        timeout: 5000,
      });
      return response.status === 200;
    } catch {
      return false;
    }
  }

  async validateConfig(): Promise<boolean> {
    return this.isAvailable();
  }

  async generateCompletion(
    request: CompletionRequest
  ): Promise<CompletionResponse> {
    const startTime = Date.now();

    try {
      const prompt = this.buildCompletionPrompt(request);

      const response = await axios.post(
        `${this.endpoint}/api/generate`,
        {
          model: this.config.model || "codellama",
          prompt,
          stream: false,
          options: {
            temperature: request.temperature || this.config.temperature || 0.2,
            num_predict: request.maxTokens || this.config.maxTokens || 150,
            stop: request.stopSequences || ["\n\n", "```"],
          },
        },
        {
          timeout: this.config.timeout || 30000,
        }
      );

      const duration = Date.now() - startTime;

      return {
        text: response.data.response.trim(),
        confidence: 0.8, // Ollama doesn't provide confidence scores
        model: this.config.name,
        tokens: this.estimateTokens(response.data.response),
        duration,
        cached: false,
      };
    } catch (error) {
      throw new Error(`Ollama completion failed: ${error}`);
    }
  }

  async generateChat(request: ChatRequest): Promise<ChatResponse> {
    const startTime = Date.now();

    try {
      const messages = request.messages.map((msg) => ({
        role: msg.role,
        content: msg.content,
      }));

      const response = await axios.post(
        `${this.endpoint}/api/chat`,
        {
          model: this.config.model || "codellama",
          messages,
          stream: false,
          options: {
            temperature: request.temperature || this.config.temperature || 0.2,
            num_predict: request.maxTokens || this.config.maxTokens || 1000,
          },
        },
        {
          timeout: this.config.timeout || 30000,
        }
      );

      const duration = Date.now() - startTime;

      return {
        message: response.data.message.content,
        model: this.config.name,
        tokens: this.estimateTokens(response.data.message.content),
        duration,
      };
    } catch (error) {
      throw new Error(`Ollama chat failed: ${error}`);
    }
  }

  private buildCompletionPrompt(request: CompletionRequest): string {
    const { context } = request;
    let prompt = "";

    // Add language context
    if (context.language) {
      prompt += `// Language: ${context.language}\n`;
    }

    // Add file context
    if (context.filePath) {
      prompt += `// File: ${context.filePath}\n`;
    }

    // Add relevant code context
    const lines = context.fullText.split("\n");
    const cursorLine = this.getCursorLine(
      context.fullText,
      context.cursorPosition
    );
    const startLine = Math.max(0, cursorLine - 10);
    const endLine = Math.min(lines.length, cursorLine + 5);

    const contextLines = lines.slice(startLine, endLine).join("\n");
    prompt += `\n${contextLines}`;

    // Add completion instruction
    prompt += "\n// Complete the following code:\n";
    prompt += request.prompt;

    return prompt;
  }

  private getCursorLine(text: string, position: number): number {
    return text.substring(0, position).split("\n").length - 1;
  }

  private estimateTokens(text: string): number {
    // Rough estimation: 1 token ≈ 4 characters
    return Math.ceil(text.length / 4);
  }
}

class LlamaCppModel implements AIModel {
  private config: ModelConfig;
  private endpoint: string;

  constructor(config: ModelConfig) {
    this.config = config;
    this.endpoint = config.endpoint || "http://localhost:8080";
  }

  getInfo(): ModelInfo {
    return {
      name: this.config.name,
      provider: "llama-cpp",
      type: "local",
      capabilities: {
        codeCompletion: true,
        chat: true,
        codeExplanation: true,
        refactoring: true,
        documentation: true,
        errorAnalysis: true,
        multiLanguage: true,
      },
      maxTokens: this.config.maxTokens || 2048,
    };
  }

  async isAvailable(): Promise<boolean> {
    try {
      const response = await axios.get(`${this.endpoint}/health`, {
        timeout: 5000,
      });
      return response.status === 200;
    } catch {
      return false;
    }
  }

  async validateConfig(): Promise<boolean> {
    return this.isAvailable();
  }

  async generateCompletion(
    request: CompletionRequest
  ): Promise<CompletionResponse> {
    const startTime = Date.now();

    try {
      const prompt = this.buildCompletionPrompt(request);

      const response = await axios.post(
        `${this.endpoint}/completion`,
        {
          prompt,
          temperature: request.temperature || this.config.temperature || 0.2,
          n_predict: request.maxTokens || this.config.maxTokens || 150,
          stop: request.stopSequences || ["\n\n", "```", "</code>"],
        },
        {
          timeout: this.config.timeout || 30000,
        }
      );

      const duration = Date.now() - startTime;

      return {
        text: response.data.content.trim(),
        confidence: 0.8,
        model: this.config.name,
        tokens: this.estimateTokens(response.data.content),
        duration,
        cached: false,
      };
    } catch (error) {
      throw new Error(`llama.cpp completion failed: ${error}`);
    }
  }

  async generateChat(request: ChatRequest): Promise<ChatResponse> {
    // llama.cpp doesn't have native chat API, so we convert to completion format
    const prompt = this.buildChatPrompt(request.messages);

    const completionRequest: CompletionRequest = {
      prompt,
      context: request.context || {
        language: "text",
        filePath: "",
        fullText: "",
        cursorPosition: 0,
      },
      maxTokens: request.maxTokens,
      temperature: request.temperature,
    };

    const completion = await this.generateCompletion(completionRequest);

    return {
      message: completion.text,
      model: completion.model,
      tokens: completion.tokens,
      duration: completion.duration,
    };
  }

  private buildCompletionPrompt(request: CompletionRequest): string {
    const { context } = request;
    let prompt = `<|im_start|>system
You are an expert code assistant. Complete the following code accurately and concisely.
<|im_end|>
<|im_start|>user
Language: ${context.language}
File: ${context.filePath}

${request.prompt}
<|im_end|>
<|im_start|>assistant
`;

    return prompt;
  }

  private buildChatPrompt(messages: any[]): string {
    let prompt =
      "<|im_start|>system\nYou are a helpful AI assistant specialized in coding.\n<|im_end|>\n";

    for (const message of messages) {
      prompt += `<|im_start|>${message.role}\n${message.content}\n<|im_end|>\n`;
    }

    prompt += "<|im_start|>assistant\n";
    return prompt;
  }

  private estimateTokens(text: string): number {
    return Math.ceil(text.length / 4);
  }
}
