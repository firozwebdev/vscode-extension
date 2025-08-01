import * as vscode from "vscode";
import { UnifiedModelManager } from "../core/modelManager";
import { ChatMessage, ChatRequest, CodeContext } from "../types";
import { EventEmitter } from "../utils/eventEmitter";

export class AIChatViewProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = "aiAssistant.chatView";

  private _view?: vscode.WebviewView;
  private _conversation: ChatMessage[] = [];
  private modelManager: UnifiedModelManager;
  private eventEmitter: EventEmitter;

  constructor(
    private readonly _extensionUri: vscode.Uri,
    modelManager: UnifiedModelManager,
    eventEmitter: EventEmitter
  ) {
    this.modelManager = modelManager;
    this.eventEmitter = eventEmitter;
  }

  public resolveWebviewView(
    webviewView: vscode.WebviewView,
    context: vscode.WebviewViewResolveContext,
    _token: vscode.CancellationToken
  ) {
    this._view = webviewView;

    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this._extensionUri],
    };

    webviewView.webview.html = this._getHtmlForWebview(webviewView.webview);

    // Handle messages from the webview
    webviewView.webview.onDidReceiveMessage(async (data) => {
      switch (data.type) {
        case "sendMessage":
          await this.handleUserMessage(data.message);
          break;
        case "clearChat":
          this.clearConversation();
          break;
        case "exportChat":
          this.exportConversation();
          break;
        case "insertCode":
          this.insertCodeAtCursor(data.code);
          break;
        case "copyCode":
          vscode.env.clipboard.writeText(data.code);
          vscode.window.showInformationMessage("Code copied to clipboard");
          break;
      }
    });

    // Send initial state
    this.updateWebview();
  }

  private async handleUserMessage(message: string) {
    if (!message.trim()) {
      return;
    }

    // Add user message to conversation
    const userMessage: ChatMessage = {
      role: "user",
      content: message,
      timestamp: Date.now(),
    };
    this._conversation.push(userMessage);

    // Update webview to show user message
    this.updateWebview();

    try {
      // Get current code context if available
      const context = await this.getCurrentCodeContext();

      // Create chat request
      const request: ChatRequest = {
        messages: this._conversation,
        context,
        maxTokens: vscode.workspace
          .getConfiguration("aiAssistant")
          .get("maxTokens", 1000),
        temperature: vscode.workspace
          .getConfiguration("aiAssistant")
          .get("temperature", 0.7),
      };

      // Show typing indicator
      this.showTypingIndicator();

      // Generate response
      const response = await this.modelManager.generateChat(request);

      // Add assistant response to conversation
      const assistantMessage: ChatMessage = {
        role: "assistant",
        content: response.message,
        timestamp: Date.now(),
        metadata: {
          model: response.model,
          tokens: response.tokens,
          duration: response.duration,
        },
      };
      this._conversation.push(assistantMessage);

      // Update webview with response
      this.updateWebview();
    } catch (error) {
      this.handleError(error as Error);
    }
  }

  private async getCurrentCodeContext(): Promise<CodeContext | undefined> {
    const activeEditor = vscode.window.activeTextEditor;
    if (!activeEditor) {
      return undefined;
    }

    const document = activeEditor.document;
    const selection = activeEditor.selection;

    return {
      language: document.languageId,
      filePath: vscode.workspace.asRelativePath(document.uri),
      fullText: document.getText(),
      cursorPosition: document.offsetAt(selection.active),
      selectedText: selection.isEmpty ? undefined : document.getText(selection),
    };
  }

  private showTypingIndicator() {
    this._view?.webview.postMessage({
      type: "showTyping",
    });
  }

  private updateWebview() {
    this._view?.webview.postMessage({
      type: "updateConversation",
      conversation: this._conversation,
      activeModel: this.modelManager.getActiveModelName(),
    });
  }

  private handleError(error: Error) {
    const errorMessage: ChatMessage = {
      role: "assistant",
      content: `Sorry, I encountered an error: ${error.message}`,
      timestamp: Date.now(),
    };
    this._conversation.push(errorMessage);
    this.updateWebview();

    this.eventEmitter.emit("error", {
      error,
      context: "Chat message generation failed",
    });
  }

  private clearConversation() {
    this._conversation = [];
    this.updateWebview();
  }

  private exportConversation() {
    const exportData = {
      timestamp: new Date().toISOString(),
      model: this.modelManager.getActiveModelName(),
      conversation: this._conversation,
    };

    const content = JSON.stringify(exportData, null, 2);

    vscode.workspace
      .openTextDocument({
        content,
        language: "json",
      })
      .then((doc) => {
        vscode.window.showTextDocument(doc);
      });
  }

  private insertCodeAtCursor(code: string) {
    const activeEditor = vscode.window.activeTextEditor;
    if (activeEditor) {
      activeEditor.edit((editBuilder) => {
        editBuilder.insert(activeEditor.selection.active, code);
      });
    }
  }

  public addMessage(message: ChatMessage) {
    this._conversation.push(message);
    this.updateWebview();
  }

  public getConversation(): ChatMessage[] {
    return [...this._conversation];
  }

  private _getHtmlForWebview(webview: vscode.Webview) {
    // Get the local path to main script run in the webview, then convert it to a uri we can use in the webview.
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this._extensionUri, "media", "chat.js")
    );
    const styleResetUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this._extensionUri, "media", "reset.css")
    );
    const styleVSCodeUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this._extensionUri, "media", "vscode.css")
    );
    const styleMainUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this._extensionUri, "media", "chat-enhanced.css")
    );

    // Use a nonce to only allow a specific script to be run.
    const nonce = getNonce();

    return `<!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="UTF-8">
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource}; script-src 'nonce-${nonce}';">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <link href="${styleResetUri}" rel="stylesheet">
        <link href="${styleVSCodeUri}" rel="stylesheet">
        <link href="${styleMainUri}" rel="stylesheet">
        <title>AI Code Assistant</title>
      </head>
      <body>
        <div class="chat-container">
          <!-- Header with Assistant Info -->
          <div class="chat-header">
            <div class="assistant-info">
              <div class="assistant-avatar">🤖</div>
              <div class="assistant-details">
                <h3>AI Code Assistant</h3>
                <div class="status-indicator">
                  <span class="status-dot" id="statusDot"></span>
                  <span class="status-text" id="statusText">Ready</span>
                </div>
              </div>
            </div>
            <div class="header-actions">
              <button id="clearChat" class="icon-button" title="Clear conversation">
                <span class="codicon codicon-clear-all"></span>
              </button>
              <button id="exportChat" class="icon-button" title="Export conversation">
                <span class="codicon codicon-export"></span>
              </button>
              <button id="settingsButton" class="icon-button" title="Settings">
                <span class="codicon codicon-settings-gear"></span>
              </button>
            </div>
          </div>

          <!-- Model and Context Info -->
          <div class="info-panel">
            <div class="model-info">
              <span class="info-label">Model:</span>
              <span id="activeModel" class="info-value">Loading...</span>
            </div>
            <div class="context-info" id="contextInfo">
              <span class="info-label">Context:</span>
              <span id="contextValue" class="info-value">No file selected</span>
            </div>
          </div>

          <!-- Chat Messages -->
          <div id="chatMessages" class="chat-messages">
            <div class="welcome-message">
              <div class="welcome-header">
                <h4>👋 Welcome to AI Code Assistant!</h4>
                <p class="welcome-subtitle">Your intelligent coding companion, just like Augment</p>
              </div>

              <div class="capabilities-section">
                <h5>🚀 What I can help you with:</h5>
                <div class="capability-grid">
                  <div class="capability-item">
                    <span class="capability-icon">🔍</span>
                    <div class="capability-text">
                      <strong>Explain Code</strong>
                      <small>Understand complex logic</small>
                    </div>
                  </div>
                  <div class="capability-item">
                    <span class="capability-icon">🛠️</span>
                    <div class="capability-text">
                      <strong>Refactor & Optimize</strong>
                      <small>Improve code quality</small>
                    </div>
                  </div>
                  <div class="capability-item">
                    <span class="capability-icon">📝</span>
                    <div class="capability-text">
                      <strong>Documentation</strong>
                      <small>Generate comments & docs</small>
                    </div>
                  </div>
                  <div class="capability-item">
                    <span class="capability-icon">🐛</span>
                    <div class="capability-text">
                      <strong>Debug & Fix</strong>
                      <small>Find and solve issues</small>
                    </div>
                  </div>
                  <div class="capability-item">
                    <span class="capability-icon">✨</span>
                    <div class="capability-text">
                      <strong>Generate Code</strong>
                      <small>Create new functionality</small>
                    </div>
                  </div>
                  <div class="capability-item">
                    <span class="capability-icon">🧪</span>
                    <div class="capability-text">
                      <strong>Create Tests</strong>
                      <small>Unit & integration tests</small>
                    </div>
                  </div>
                </div>
              </div>

              <div class="quick-actions">
                <h5>⚡ Quick Actions:</h5>
                <div class="action-buttons">
                  <button class="action-btn" data-action="explain">
                    <span class="codicon codicon-search"></span>
                    Explain selected code
                  </button>
                  <button class="action-btn" data-action="optimize">
                    <span class="codicon codicon-rocket"></span>
                    Optimize code
                  </button>
                  <button class="action-btn" data-action="document">
                    <span class="codicon codicon-book"></span>
                    Add documentation
                  </button>
                  <button class="action-btn" data-action="test">
                    <span class="codicon codicon-beaker"></span>
                    Generate tests
                  </button>
                </div>
              </div>

              <div class="getting-started">
                <p>💡 <strong>Getting started:</strong></p>
                <ol>
                  <li>Select some code in your editor</li>
                  <li>Ask me anything about it</li>
                  <li>Use quick actions for common tasks</li>
                </ol>
              </div>
            </div>
          </div>

          <!-- Typing Indicator -->
          <div id="typingIndicator" class="typing-indicator" style="display: none;">
            <div class="typing-animation">
              <div class="typing-dots">
                <span></span>
                <span></span>
                <span></span>
              </div>
              <span class="typing-text">AI is thinking...</span>
            </div>
          </div>

          <!-- Chat Input -->
          <div class="chat-input-container">
            <div class="input-header" id="inputHeader" style="display: none;">
              <div class="context-preview" id="contextPreview">
                <span class="context-label">Including context:</span>
                <span class="context-file" id="contextFile"></span>
                <button class="remove-context" id="removeContext" title="Remove context">
                  <span class="codicon codicon-close"></span>
                </button>
              </div>
            </div>

            <div class="input-wrapper">
              <div class="input-actions">
                <button id="attachContext" class="input-action-btn" title="Include current file context">
                  <span class="codicon codicon-link"></span>
                </button>
                <button id="codeSnippet" class="input-action-btn" title="Insert code snippet">
                  <span class="codicon codicon-code"></span>
                </button>
              </div>

              <textarea
                id="chatInput"
                placeholder="Ask me anything about your code... (Shift+Enter for new line)"
                rows="2"
                maxlength="4000"
              ></textarea>

              <button id="sendButton" class="send-button" title="Send message (Ctrl+Enter)">
                <span class="codicon codicon-send"></span>
              </button>
            </div>

            <div class="input-footer">
              <div class="input-info">
                <span class="char-count" id="charCount">0/4000</span>
                <span class="shortcuts">Ctrl+Enter to send • Shift+Enter for new line</span>
              </div>
              <div class="input-tips">
                <span class="tip">💡 Select code first for better context-aware responses</span>
              </div>
            </div>
          </div>
        </div>

        <script nonce="${nonce}" src="${scriptUri}"></script>
      </body>
      </html>`;
  }
}

function getNonce() {
  let text = "";
  const possible =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  for (let i = 0; i < 32; i++) {
    text += possible.charAt(Math.floor(Math.random() * possible.length));
  }
  return text;
}
