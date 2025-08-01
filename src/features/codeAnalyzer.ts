import * as vscode from 'vscode';
import { UnifiedModelManager } from '../core/modelManager';
import { 
  AnalysisResult, 
  CodeContext, 
  ChatRequest, 
  ErrorInfo,
  RefactoringOptions,
  DocumentationOptions
} from '../types';

export class CodeAnalyzer {
  private modelManager: UnifiedModelManager;

  constructor(modelManager: UnifiedModelManager) {
    this.modelManager = modelManager;
  }

  async generateCode(prompt: string, document: vscode.TextDocument): Promise<AnalysisResult> {
    const context = this.buildCodeContext(document);
    
    const request: ChatRequest = {
      messages: [
        {
          role: 'system',
          content: 'You are an expert code generator. Generate clean, efficient, and well-documented code based on the user\'s requirements. Only return the code, no explanations.',
          timestamp: Date.now()
        },
        {
          role: 'user',
          content: `Generate code for: ${prompt}\n\nContext:\nLanguage: ${context.language}\nFile: ${context.filePath}`,
          timestamp: Date.now()
        }
      ],
      context,
      maxTokens: 1000,
      temperature: 0.3
    };

    const response = await this.modelManager.generateChat(request);
    
    return {
      type: 'refactoring',
      content: this.cleanCodeResponse(response.message),
      suggestions: [],
      confidence: 0.8,
      model: response.model
    };
  }

  async explainCode(code: string, document: vscode.TextDocument): Promise<AnalysisResult> {
    const context = this.buildCodeContext(document);
    
    const request: ChatRequest = {
      messages: [
        {
          role: 'system',
          content: 'You are an expert code explainer. Provide clear, detailed explanations of code functionality, including purpose, logic flow, and key concepts. Use markdown formatting.',
          timestamp: Date.now()
        },
        {
          role: 'user',
          content: `Explain this code:\n\n\`\`\`${context.language}\n${code}\n\`\`\`\n\nContext:\nFile: ${context.filePath}`,
          timestamp: Date.now()
        }
      ],
      context,
      maxTokens: 1500,
      temperature: 0.2
    };

    const response = await this.modelManager.generateChat(request);
    
    return {
      type: 'explanation',
      content: response.message,
      suggestions: this.extractSuggestions(response.message),
      confidence: 0.9,
      model: response.model
    };
  }

  async refactorCode(code: string, document: vscode.TextDocument, options?: RefactoringOptions): Promise<AnalysisResult> {
    const context = this.buildCodeContext(document);
    
    let refactoringPrompt = 'Refactor this code to improve readability, performance, and maintainability';
    
    if (options) {
      switch (options.type) {
        case 'extract-function':
          refactoringPrompt = `Extract reusable functions from this code. Target: ${options.target}`;
          break;
        case 'rename-variable':
          refactoringPrompt = `Rename variables to be more descriptive. Target: ${options.target}`;
          break;
        case 'optimize':
          refactoringPrompt = 'Optimize this code for better performance';
          break;
        case 'modernize':
          refactoringPrompt = 'Modernize this code using current best practices and language features';
          break;
      }
    }

    const request: ChatRequest = {
      messages: [
        {
          role: 'system',
          content: 'You are an expert code refactorer. Improve code quality while maintaining functionality. Only return the refactored code, no explanations.',
          timestamp: Date.now()
        },
        {
          role: 'user',
          content: `${refactoringPrompt}:\n\n\`\`\`${context.language}\n${code}\n\`\`\`\n\nContext:\nLanguage: ${context.language}\nFile: ${context.filePath}`,
          timestamp: Date.now()
        }
      ],
      context,
      maxTokens: 1500,
      temperature: 0.2
    };

    const response = await this.modelManager.generateChat(request);
    
    return {
      type: 'refactoring',
      content: this.cleanCodeResponse(response.message),
      suggestions: [],
      confidence: 0.8,
      model: response.model
    };
  }

  async generateDocumentation(code: string, document: vscode.TextDocument, options?: DocumentationOptions): Promise<AnalysisResult> {
    const context = this.buildCodeContext(document);
    
    let docStyle = 'standard';
    if (options) {
      docStyle = options.style;
    }

    const styleInstructions = this.getDocumentationStyleInstructions(docStyle, context.language);
    
    const request: ChatRequest = {
      messages: [
        {
          role: 'system',
          content: `You are an expert documentation generator. Generate comprehensive documentation for code. ${styleInstructions}`,
          timestamp: Date.now()
        },
        {
          role: 'user',
          content: `Generate documentation for this code:\n\n\`\`\`${context.language}\n${code}\n\`\`\`\n\nContext:\nLanguage: ${context.language}\nFile: ${context.filePath}`,
          timestamp: Date.now()
        }
      ],
      context,
      maxTokens: 1000,
      temperature: 0.2
    };

    const response = await this.modelManager.generateChat(request);
    
    return {
      type: 'documentation',
      content: this.cleanDocumentationResponse(response.message, context.language),
      suggestions: [],
      confidence: 0.9,
      model: response.model
    };
  }

  async fixErrors(document: vscode.TextDocument, diagnostics: vscode.Diagnostic[]): Promise<AnalysisResult> {
    const context = this.buildCodeContext(document);
    const errors = this.convertDiagnosticsToErrors(diagnostics);
    
    const errorDescriptions = errors.map(error => 
      `Line ${error.line}: ${error.message} (${error.severity})`
    ).join('\n');

    const request: ChatRequest = {
      messages: [
        {
          role: 'system',
          content: 'You are an expert debugger. Fix code errors while maintaining functionality. Only return the corrected code, no explanations.',
          timestamp: Date.now()
        },
        {
          role: 'user',
          content: `Fix these errors in the code:\n\nErrors:\n${errorDescriptions}\n\nCode:\n\`\`\`${context.language}\n${context.fullText}\n\`\`\``,
          timestamp: Date.now()
        }
      ],
      context,
      maxTokens: 2000,
      temperature: 0.1
    };

    const response = await this.modelManager.generateChat(request);
    
    return {
      type: 'error-fix',
      content: this.cleanCodeResponse(response.message),
      suggestions: [],
      confidence: 0.7,
      model: response.model
    };
  }

  async analyzeCodeQuality(code: string, document: vscode.TextDocument): Promise<AnalysisResult> {
    const context = this.buildCodeContext(document);
    
    const request: ChatRequest = {
      messages: [
        {
          role: 'system',
          content: 'You are a code quality analyzer. Analyze code for best practices, potential issues, and improvement opportunities. Provide a detailed report with specific suggestions.',
          timestamp: Date.now()
        },
        {
          role: 'user',
          content: `Analyze the quality of this code:\n\n\`\`\`${context.language}\n${code}\n\`\`\`\n\nContext:\nLanguage: ${context.language}\nFile: ${context.filePath}`,
          timestamp: Date.now()
        }
      ],
      context,
      maxTokens: 1500,
      temperature: 0.3
    };

    const response = await this.modelManager.generateChat(request);
    
    return {
      type: 'explanation',
      content: response.message,
      suggestions: this.extractSuggestions(response.message),
      confidence: 0.8,
      model: response.model
    };
  }

  private buildCodeContext(document: vscode.TextDocument): CodeContext {
    const activeEditor = vscode.window.activeTextEditor;
    const cursorPosition = activeEditor ? document.offsetAt(activeEditor.selection.active) : 0;
    
    return {
      language: document.languageId,
      filePath: vscode.workspace.asRelativePath(document.uri),
      fullText: document.getText(),
      cursorPosition,
      selectedText: activeEditor && !activeEditor.selection.isEmpty 
        ? document.getText(activeEditor.selection) 
        : undefined
    };
  }

  private convertDiagnosticsToErrors(diagnostics: vscode.Diagnostic[]): ErrorInfo[] {
    return diagnostics.map(diagnostic => ({
      message: diagnostic.message,
      line: diagnostic.range.start.line + 1,
      column: diagnostic.range.start.character + 1,
      severity: this.convertSeverity(diagnostic.severity),
      source: diagnostic.source || 'unknown'
    }));
  }

  private convertSeverity(severity: vscode.DiagnosticSeverity): 'error' | 'warning' | 'info' {
    switch (severity) {
      case vscode.DiagnosticSeverity.Error:
        return 'error';
      case vscode.DiagnosticSeverity.Warning:
        return 'warning';
      default:
        return 'info';
    }
  }

  private cleanCodeResponse(response: string): string {
    // Remove markdown code blocks
    let cleaned = response.replace(/```[\w]*\n?/g, '');
    
    // Remove common prefixes
    cleaned = cleaned.replace(/^(Here's|Here is|The|This is).*?:\s*/i, '');
    
    // Trim whitespace
    cleaned = cleaned.trim();
    
    return cleaned;
  }

  private cleanDocumentationResponse(response: string, language: string): string {
    let cleaned = response.trim();
    
    // Ensure proper comment format for the language
    if (language === 'python') {
      if (!cleaned.startsWith('"""') && !cleaned.startsWith("'''")) {
        cleaned = `"""\n${cleaned}\n"""`;
      }
    } else if (['javascript', 'typescript', 'java', 'cpp', 'c'].includes(language)) {
      if (!cleaned.startsWith('/**')) {
        cleaned = `/**\n * ${cleaned.replace(/\n/g, '\n * ')}\n */`;
      }
    }
    
    return cleaned;
  }

  private extractSuggestions(content: string): string[] {
    const suggestions: string[] = [];
    
    // Look for bullet points or numbered lists
    const bulletRegex = /^[\s]*[-*•]\s*(.+)$/gm;
    const numberRegex = /^[\s]*\d+\.\s*(.+)$/gm;
    
    let match;
    while ((match = bulletRegex.exec(content)) !== null) {
      suggestions.push(match[1].trim());
    }
    
    while ((match = numberRegex.exec(content)) !== null) {
      suggestions.push(match[1].trim());
    }
    
    return suggestions.slice(0, 5); // Limit to 5 suggestions
  }

  private getDocumentationStyleInstructions(style: string, language: string): string {
    const baseInstructions = 'Generate clear, comprehensive documentation including purpose, parameters, return values, and examples where appropriate.';
    
    switch (style) {
      case 'jsdoc':
        return `${baseInstructions} Use JSDoc format with @param, @returns, @example tags.`;
      case 'sphinx':
        return `${baseInstructions} Use Sphinx/reStructuredText format with :param:, :returns:, :example: directives.`;
      case 'google':
        return `${baseInstructions} Use Google docstring style with Args:, Returns:, Examples: sections.`;
      case 'numpy':
        return `${baseInstructions} Use NumPy docstring style with Parameters, Returns, Examples sections.`;
      default:
        return `${baseInstructions} Use the standard documentation format for ${language}.`;
    }
  }
}
