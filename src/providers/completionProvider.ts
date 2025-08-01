import * as vscode from 'vscode';
import { UnifiedModelManager } from '../core/modelManager';
import { CodeContext, CompletionRequest, ProjectContext } from '../types';
import { EventEmitter } from '../utils/eventEmitter';

export class InlineCompletionProvider implements vscode.InlineCompletionItemProvider {
  private modelManager: UnifiedModelManager;
  private eventEmitter: EventEmitter;
  private debounceTimer: NodeJS.Timeout | undefined;
  private lastCompletionTime: number = 0;
  private completionCache: Map<string, string> = new Map();

  constructor(modelManager: UnifiedModelManager, eventEmitter: EventEmitter) {
    this.modelManager = modelManager;
    this.eventEmitter = eventEmitter;
  }

  async provideInlineCompletionItems(
    document: vscode.TextDocument,
    position: vscode.Position,
    context: vscode.InlineCompletionContext,
    token: vscode.CancellationToken
  ): Promise<vscode.InlineCompletionItem[]> {
    // Check if inline completions are enabled
    const config = vscode.workspace.getConfiguration('aiAssistant');
    if (!config.get('enableInlineCompletions', true)) {
      return [];
    }

    // Debounce rapid requests
    const delay = config.get('completionDelay', 300);
    if (Date.now() - this.lastCompletionTime < delay) {
      return [];
    }

    try {
      // Build context
      const codeContext = await this.buildCodeContext(document, position);
      
      // Check if we should provide completion
      if (!this.shouldProvideCompletion(document, position, codeContext)) {
        return [];
      }

      // Get current line and prefix
      const currentLine = document.lineAt(position.line);
      const prefix = currentLine.text.substring(0, position.character);
      
      // Check cache first
      const cacheKey = this.generateCacheKey(document, position, prefix);
      const cachedCompletion = this.completionCache.get(cacheKey);
      if (cachedCompletion) {
        return [new vscode.InlineCompletionItem(cachedCompletion)];
      }

      // Create completion request
      const request: CompletionRequest = {
        prompt: this.buildPrompt(document, position, codeContext),
        context: codeContext,
        maxTokens: config.get('maxTokens', 150),
        temperature: config.get('temperature', 0.2),
        stopSequences: this.getStopSequences(document.languageId)
      };

      // Generate completion
      const response = await this.modelManager.generateCompletion(request);
      
      if (token.isCancellationRequested) {
        return [];
      }

      // Process and clean the completion
      const cleanedCompletion = this.cleanCompletion(response.text, prefix, document.languageId);
      
      if (cleanedCompletion.trim().length === 0) {
        return [];
      }

      // Cache the result
      this.completionCache.set(cacheKey, cleanedCompletion);
      this.lastCompletionTime = Date.now();

      // Create completion item with additional metadata
      const completionItem = new vscode.InlineCompletionItem(cleanedCompletion);
      completionItem.insertText = cleanedCompletion;
      completionItem.range = new vscode.Range(position, position);

      return [completionItem];

    } catch (error) {
      this.eventEmitter.emit('error', {
        error: error as Error,
        context: 'Inline completion generation failed'
      });
      return [];
    }
  }

  private async buildCodeContext(document: vscode.TextDocument, position: vscode.Position): Promise<CodeContext> {
    const workspaceFolder = vscode.workspace.getWorkspaceFolder(document.uri);
    const projectContext = await this.buildProjectContext(workspaceFolder);

    return {
      language: document.languageId,
      filePath: vscode.workspace.asRelativePath(document.uri),
      fullText: document.getText(),
      cursorPosition: document.offsetAt(position),
      projectContext
    };
  }

  private async buildProjectContext(workspaceFolder?: vscode.WorkspaceFolder): Promise<ProjectContext | undefined> {
    if (!workspaceFolder) {
      return undefined;
    }

    try {
      // Get package.json if it exists
      let packageJson;
      try {
        const packageJsonUri = vscode.Uri.joinPath(workspaceFolder.uri, 'package.json');
        const packageJsonContent = await vscode.workspace.fs.readFile(packageJsonUri);
        packageJson = JSON.parse(packageJsonContent.toString());
      } catch {
        // package.json doesn't exist or is invalid
      }

      // Get recent files
      const recentFiles = await this.getRecentFiles();

      // Get dependencies
      const dependencies = this.extractDependencies(packageJson);

      return {
        rootPath: workspaceFolder.uri.fsPath,
        packageJson,
        recentFiles,
        dependencies
      };
    } catch {
      return undefined;
    }
  }

  private async getRecentFiles(): Promise<string[]> {
    // Get recently opened files from VS Code
    const recentFiles: string[] = [];
    
    // This is a simplified version - in a real implementation,
    // you might want to track file access patterns
    const openEditors = vscode.window.visibleTextEditors;
    for (const editor of openEditors) {
      const relativePath = vscode.workspace.asRelativePath(editor.document.uri);
      if (!recentFiles.includes(relativePath)) {
        recentFiles.push(relativePath);
      }
    }

    return recentFiles.slice(0, 10); // Limit to 10 recent files
  }

  private extractDependencies(packageJson?: any): string[] {
    if (!packageJson) {
      return [];
    }

    const deps: string[] = [];
    
    if (packageJson.dependencies) {
      deps.push(...Object.keys(packageJson.dependencies));
    }
    
    if (packageJson.devDependencies) {
      deps.push(...Object.keys(packageJson.devDependencies));
    }

    return deps;
  }

  private shouldProvideCompletion(
    document: vscode.TextDocument, 
    position: vscode.Position, 
    context: CodeContext
  ): boolean {
    const currentLine = document.lineAt(position.line);
    const lineText = currentLine.text;
    const prefix = lineText.substring(0, position.character);

    // Don't complete in comments (basic check)
    if (this.isInComment(prefix, document.languageId)) {
      return false;
    }

    // Don't complete in strings (basic check)
    if (this.isInString(prefix)) {
      return false;
    }

    // Don't complete if line is empty or only whitespace
    if (prefix.trim().length === 0) {
      return false;
    }

    // Don't complete if we're at the beginning of a word
    const charBefore = prefix[prefix.length - 1];
    if (charBefore && /\w/.test(charBefore)) {
      return true;
    }

    // Complete after certain characters
    const triggerChars = ['.', '(', '[', '{', '=', ' ', '\t'];
    return triggerChars.includes(charBefore);
  }

  private isInComment(text: string, languageId: string): boolean {
    // Basic comment detection
    const commentPatterns: { [key: string]: RegExp[] } = {
      'javascript': [/\/\//, /\/\*/],
      'typescript': [/\/\//, /\/\*/],
      'python': [/#/],
      'java': [/\/\//, /\/\*/],
      'cpp': [/\/\//, /\/\*/],
      'c': [/\/\//, /\/\*/]
    };

    const patterns = commentPatterns[languageId] || [];
    return patterns.some(pattern => pattern.test(text));
  }

  private isInString(text: string): boolean {
    // Basic string detection - count quotes
    const singleQuotes = (text.match(/'/g) || []).length;
    const doubleQuotes = (text.match(/"/g) || []).length;
    const backticks = (text.match(/`/g) || []).length;

    return (singleQuotes % 2 === 1) || (doubleQuotes % 2 === 1) || (backticks % 2 === 1);
  }

  private buildPrompt(document: vscode.TextDocument, position: vscode.Position, context: CodeContext): string {
    const currentLine = document.lineAt(position.line);
    const prefix = currentLine.text.substring(0, position.character);
    
    // Get surrounding context
    const contextLines = vscode.workspace.getConfiguration('aiAssistant').get('contextLines', 50);
    const startLine = Math.max(0, position.line - Math.floor(contextLines / 2));
    const endLine = Math.min(document.lineCount - 1, position.line + Math.floor(contextLines / 2));
    
    const contextText = document.getText(new vscode.Range(startLine, 0, endLine, 0));
    
    return `${contextText}${prefix}`;
  }

  private getStopSequences(languageId: string): string[] {
    const commonStops = ['\n\n', '\n\n\n'];
    
    const languageSpecificStops: { [key: string]: string[] } = {
      'javascript': [';', '}', ')', ']'],
      'typescript': [';', '}', ')', ']'],
      'python': ['\n    \n', '\ndef ', '\nclass '],
      'java': [';', '}', ')', ']'],
      'cpp': [';', '}', ')', ']'],
      'c': [';', '}', ')', ']']
    };

    return [...commonStops, ...(languageSpecificStops[languageId] || [])];
  }

  private cleanCompletion(completion: string, prefix: string, languageId: string): string {
    let cleaned = completion;

    // Remove any repetition of the prefix
    if (cleaned.startsWith(prefix)) {
      cleaned = cleaned.substring(prefix.length);
    }

    // Remove leading/trailing whitespace but preserve indentation
    cleaned = cleaned.replace(/^\s*\n/, '').replace(/\n\s*$/, '');

    // Language-specific cleaning
    switch (languageId) {
      case 'javascript':
      case 'typescript':
        // Remove incomplete statements
        if (cleaned.includes('function') && !cleaned.includes('}')) {
          const functionIndex = cleaned.lastIndexOf('function');
          cleaned = cleaned.substring(0, functionIndex);
        }
        break;
      
      case 'python':
        // Ensure proper indentation
        const lines = cleaned.split('\n');
        if (lines.length > 1) {
          const firstLineIndent = lines[0].match(/^\s*/)?.[0] || '';
          cleaned = lines.map((line, index) => {
            if (index === 0) return line;
            return line.startsWith(firstLineIndent) ? line : firstLineIndent + line.trim();
          }).join('\n');
        }
        break;
    }

    // Limit to first complete statement/expression
    const maxLength = 200;
    if (cleaned.length > maxLength) {
      cleaned = cleaned.substring(0, maxLength);
      // Try to end at a natural boundary
      const lastSpace = cleaned.lastIndexOf(' ');
      const lastNewline = cleaned.lastIndexOf('\n');
      const cutPoint = Math.max(lastSpace, lastNewline);
      if (cutPoint > maxLength * 0.7) {
        cleaned = cleaned.substring(0, cutPoint);
      }
    }

    return cleaned;
  }

  private generateCacheKey(document: vscode.TextDocument, position: vscode.Position, prefix: string): string {
    const contextHash = this.simpleHash(document.getText());
    return `${document.uri.toString()}:${position.line}:${position.character}:${this.simpleHash(prefix)}:${contextHash}`;
  }

  private simpleHash(str: string): string {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32-bit integer
    }
    return hash.toString(36);
  }

  public clearCache(): void {
    this.completionCache.clear();
  }

  public dispose(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    this.clearCache();
  }
}
