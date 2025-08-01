import * as vscode from 'vscode';
import { UnifiedModelManager } from '../core/modelManager';
import { EventEmitter } from '../utils/eventEmitter';

export class StatusBarManager {
  private statusBarItem: vscode.StatusBarItem;
  private modelManager: UnifiedModelManager;
  private eventEmitter: EventEmitter;
  private isProcessing: boolean = false;

  constructor(modelManager: UnifiedModelManager, eventEmitter: EventEmitter) {
    this.modelManager = modelManager;
    this.eventEmitter = eventEmitter;
    
    // Create status bar item
    this.statusBarItem = vscode.window.createStatusBarItem(
      vscode.StatusBarAlignment.Right,
      100
    );
    
    this.statusBarItem.command = 'aiAssistant.switchModel';
    this.statusBarItem.tooltip = 'Click to switch AI model';
    
    this.setupEventListeners();
    this.updateStatus();
    this.statusBarItem.show();
  }

  private setupEventListeners(): void {
    this.eventEmitter.on('model-changed', () => {
      this.updateStatus();
    });

    this.eventEmitter.on('completion-generated', (data) => {
      this.showTemporaryStatus(`✓ Completion (${data.duration}ms)`, 2000);
    });

    this.eventEmitter.on('chat-message', () => {
      this.showTemporaryStatus('✓ Chat response', 2000);
    });

    this.eventEmitter.on('error', (data) => {
      this.showTemporaryStatus(`❌ Error: ${data.error.message}`, 5000);
    });

    this.eventEmitter.on('cache-hit', () => {
      this.showTemporaryStatus('⚡ Cache hit', 1000);
    });
  }

  public updateStatus(): void {
    if (this.isProcessing) {
      return; // Don't update while showing temporary status
    }

    const activeModel = this.modelManager.getActiveModelName();
    const modelInfo = this.modelManager.getModelInfo();
    
    if (!activeModel || !modelInfo) {
      this.statusBarItem.text = '$(robot) AI: Not configured';
      this.statusBarItem.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
      this.statusBarItem.tooltip = 'AI Assistant: No model configured. Click to configure.';
      return;
    }

    // Get model display name
    const displayName = this.getModelDisplayName(activeModel);
    const providerIcon = this.getProviderIcon(modelInfo.provider);
    
    this.statusBarItem.text = `${providerIcon} ${displayName}`;
    this.statusBarItem.backgroundColor = undefined;
    
    // Build tooltip with model information
    const tooltip = this.buildTooltip(activeModel, modelInfo);
    this.statusBarItem.tooltip = tooltip;
  }

  private getModelDisplayName(modelName: string): string {
    const displayNames: { [key: string]: string } = {
      'openai-gpt-4': 'GPT-4',
      'openai-gpt-3.5-turbo': 'GPT-3.5',
      'claude-3-sonnet': 'Claude Sonnet',
      'claude-3-haiku': 'Claude Haiku',
      'claude-3-opus': 'Claude Opus',
      'gemini-pro': 'Gemini Pro',
      'local-ollama': 'Ollama',
      'local-llama-cpp': 'Llama.cpp'
    };

    return displayNames[modelName] || modelName;
  }

  private getProviderIcon(provider: string): string {
    const icons: { [key: string]: string } = {
      'openai': '$(robot)',
      'anthropic': '$(robot)',
      'google': '$(robot)',
      'ollama': '$(server-process)',
      'llama-cpp': '$(server-process)',
      'local': '$(server-process)'
    };

    return icons[provider] || '$(robot)';
  }

  private buildTooltip(modelName: string, modelInfo: any): string {
    const lines = [
      'AI Code Assistant',
      '',
      `Active Model: ${modelName}`,
      `Provider: ${modelInfo.provider}`,
      `Type: ${modelInfo.type}`,
      `Max Tokens: ${modelInfo.maxTokens.toLocaleString()}`
    ];

    if (modelInfo.costPerToken) {
      lines.push(`Cost: $${modelInfo.costPerToken.toFixed(6)} per token`);
    }

    // Add capabilities
    const capabilities = [];
    if (modelInfo.capabilities.codeCompletion) capabilities.push('Code Completion');
    if (modelInfo.capabilities.chat) capabilities.push('Chat');
    if (modelInfo.capabilities.codeExplanation) capabilities.push('Code Explanation');
    if (modelInfo.capabilities.refactoring) capabilities.push('Refactoring');
    if (modelInfo.capabilities.documentation) capabilities.push('Documentation');

    if (capabilities.length > 0) {
      lines.push('', 'Capabilities:');
      lines.push(...capabilities.map(cap => `• ${cap}`));
    }

    // Add cache stats
    const cacheStats = this.modelManager.getCacheStats();
    if (cacheStats.hitCount > 0 || cacheStats.missCount > 0) {
      lines.push('', 'Cache Stats:');
      lines.push(`Hit Rate: ${(cacheStats.hitRate * 100).toFixed(1)}%`);
      lines.push(`Entries: ${cacheStats.size}/${cacheStats.maxSize}`);
    }

    lines.push('', 'Click to switch model');

    return lines.join('\n');
  }

  private showTemporaryStatus(text: string, duration: number): void {
    if (this.isProcessing) {
      return; // Don't override existing temporary status
    }

    this.isProcessing = true;
    const originalText = this.statusBarItem.text;
    const originalTooltip = this.statusBarItem.tooltip;
    const originalBackground = this.statusBarItem.backgroundColor;

    this.statusBarItem.text = text;
    this.statusBarItem.tooltip = text;

    // Set background color based on message type
    if (text.includes('❌')) {
      this.statusBarItem.backgroundColor = new vscode.ThemeColor('statusBarItem.errorBackground');
    } else if (text.includes('✓')) {
      this.statusBarItem.backgroundColor = new vscode.ThemeColor('statusBarItem.prominentBackground');
    } else if (text.includes('⚡')) {
      this.statusBarItem.backgroundColor = new vscode.ThemeColor('statusBarItem.prominentBackground');
    }

    setTimeout(() => {
      this.statusBarItem.text = originalText;
      this.statusBarItem.tooltip = originalTooltip;
      this.statusBarItem.backgroundColor = originalBackground;
      this.isProcessing = false;
    }, duration);
  }

  public showProgress(message: string): void {
    this.showTemporaryStatus(`$(loading~spin) ${message}`, 0);
  }

  public hideProgress(): void {
    if (this.isProcessing) {
      this.isProcessing = false;
      this.updateStatus();
    }
  }

  public dispose(): void {
    this.statusBarItem.dispose();
  }
}
