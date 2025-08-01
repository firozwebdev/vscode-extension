# AI Code Assistant Pro

A powerful VS Code extension that provides AI-powered code assistance with support for both local and remote AI models. Get intelligent code completions, explanations, refactoring suggestions, and more!

## ✨ Features

### 🤖 Multi-Model Support
- **Remote Models**: OpenAI GPT-4/3.5, Claude 3 (Opus/Sonnet/Haiku), Google Gemini Pro
- **Local Models**: Ollama, llama.cpp, and other local inference engines
- **Easy Model Switching**: Switch between models with a single click

### 💡 Intelligent Code Completion
- Context-aware inline completions
- Debounced requests for optimal performance
- Language-specific optimizations
- Smart caching for faster responses

### 💬 Interactive AI Chat
- Dedicated chat interface in the sidebar
- Context-aware responses using current code
- Code insertion and copying from chat
- Conversation export functionality

### 🔧 Code Analysis & Refactoring
- **Code Explanation**: Get detailed explanations of complex code
- **Smart Refactoring**: Improve code quality and performance
- **Documentation Generation**: Auto-generate comprehensive docs
- **Error Fixing**: AI-powered error detection and resolution
- **Code Quality Analysis**: Best practices and improvement suggestions

### ⚡ Performance Optimized
- Intelligent caching system
- Request debouncing and throttling
- Memory management
- Batch processing for multiple requests

### 🔒 Secure & Private
- Secure API key storage using VS Code's secret storage
- Local model support for complete privacy
- No data logging or telemetry

## 🚀 Quick Start

### Installation

1. Install the extension from the VS Code marketplace
2. Open VS Code settings (`Ctrl+,` or `Cmd+,`)
3. Search for "AI Assistant"
4. Configure your preferred AI models

### Configuration

#### Remote Models (Cloud-based)

**OpenAI:**
```json
{
  "aiAssistant.openai.apiKey": "your-openai-api-key"
}
```

**Anthropic Claude:**
```json
{
  "aiAssistant.anthropic.apiKey": "your-anthropic-api-key"
}
```

**Google Gemini:**
```json
{
  "aiAssistant.google.apiKey": "your-google-api-key"
}
```

#### Local Models

**Ollama:**
```json
{
  "aiAssistant.ollama.endpoint": "http://localhost:11434",
  "aiAssistant.ollama.model": "codellama"
}
```

**llama.cpp:**
```json
{
  "aiAssistant.llamaCpp.endpoint": "http://localhost:8080"
}
```

### Basic Usage

1. **Inline Completions**: Start typing and get AI suggestions automatically
2. **Chat Interface**: Open with `Ctrl+Shift+C` (or `Cmd+Shift+C` on Mac)
3. **Code Explanation**: Select code and use `Ctrl+Shift+E`
4. **Generate Code**: Use `Ctrl+Shift+G` to generate code from comments
5. **Switch Models**: Click the model name in the status bar

## 📋 Commands

| Command | Shortcut | Description |
|---------|----------|-------------|
| Generate Code | `Ctrl+Shift+G` | Generate code from selection or prompt |
| Explain Code | `Ctrl+Shift+E` | Get detailed code explanations |
| Refactor Code | - | Improve code quality and structure |
| Generate Documentation | - | Create comprehensive documentation |
| Fix Errors | - | AI-powered error detection and fixing |
| Open AI Chat | `Ctrl+Shift+C` | Open the interactive chat interface |
| Switch Model | - | Change the active AI model |
| Toggle Completions | - | Enable/disable inline completions |

## ⚙️ Configuration Options

### General Settings

- `aiAssistant.activeModel`: Currently active AI model
- `aiAssistant.enableInlineCompletions`: Enable/disable inline completions
- `aiAssistant.completionDelay`: Delay before triggering completions (ms)
- `aiAssistant.maxTokens`: Maximum tokens for responses
- `aiAssistant.temperature`: AI creativity level (0-2)
- `aiAssistant.contextLines`: Number of context lines to include

### Performance Settings

- `aiAssistant.enableCache`: Enable response caching
- `aiAssistant.cacheSize`: Maximum number of cached responses

### Model-Specific Settings

Each model provider has specific configuration options for endpoints, API keys, and model parameters.

## 🏗️ Local Model Setup

### Ollama Setup

1. Install Ollama from [ollama.ai](https://ollama.ai)
2. Pull a code model: `ollama pull codellama`
3. Start Ollama server: `ollama serve`
4. Configure the extension to use `http://localhost:11434`

### llama.cpp Setup

1. Build llama.cpp with server support
2. Start the server: `./server -m your-model.gguf --port 8080`
3. Configure the extension to use `http://localhost:8080`

## 🎯 Use Cases

### For Developers
- **Code Completion**: Get intelligent suggestions while coding
- **Code Review**: Understand complex code sections
- **Refactoring**: Improve code quality automatically
- **Documentation**: Generate comprehensive docs
- **Debugging**: Get help fixing errors and issues

### For Teams
- **Code Standards**: Maintain consistent coding practices
- **Knowledge Sharing**: Explain complex algorithms
- **Onboarding**: Help new team members understand codebases
- **Code Quality**: Automated quality improvements

### For Learning
- **Code Explanation**: Understand how code works
- **Best Practices**: Learn modern coding techniques
- **Language Features**: Discover new language capabilities
- **Algorithm Understanding**: Break down complex algorithms

## 🔧 Troubleshooting

### Common Issues

**No completions appearing:**
- Check if inline completions are enabled
- Verify your API key is configured correctly
- Ensure the selected model is available

**Slow responses:**
- Try a faster model (e.g., GPT-3.5 instead of GPT-4)
- Check your internet connection for remote models
- Consider using local models for better performance

**Local model not working:**
- Verify the local server is running
- Check the endpoint URL is correct
- Ensure the model is properly loaded

### Getting Help

1. Check the VS Code Developer Console for error messages
2. Verify your configuration in VS Code settings
3. Test your API keys with the model providers directly
4. Check the extension's output channel for detailed logs

## 🤝 Contributing

We welcome contributions! Please see our contributing guidelines for more information.

## 📄 License

This project is licensed under the MIT License - see the LICENSE file for details.

## 🙏 Acknowledgments

- OpenAI for GPT models
- Anthropic for Claude models
- Google for Gemini models
- Ollama team for local model support
- llama.cpp contributors
- VS Code team for the excellent extension API

---

**Made with ❤️ for developers who want powerful AI assistance in their coding workflow.**
