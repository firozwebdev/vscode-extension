// Chat interface JavaScript
(function() {
  const vscode = acquireVsCodeApi();
  
  // DOM elements
  const chatMessages = document.getElementById('chatMessages');
  const chatInput = document.getElementById('chatInput');
  const sendButton = document.getElementById('sendButton');
  const clearButton = document.getElementById('clearChat');
  const exportButton = document.getElementById('exportChat');
  const typingIndicator = document.getElementById('typingIndicator');
  const activeModelSpan = document.getElementById('activeModel');
  const charCount = document.querySelector('.char-count');

  let conversation = [];
  let isTyping = false;

  // Event listeners
  sendButton.addEventListener('click', sendMessage);
  clearButton.addEventListener('click', clearChat);
  exportButton.addEventListener('click', exportChat);
  
  chatInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });

  chatInput.addEventListener('input', () => {
    updateCharCount();
    autoResize();
  });

  // Handle messages from extension
  window.addEventListener('message', event => {
    const message = event.data;
    
    switch (message.type) {
      case 'updateConversation':
        conversation = message.conversation;
        updateChatDisplay();
        if (message.activeModel) {
          activeModelSpan.textContent = `Active Model: ${message.activeModel}`;
        }
        break;
      case 'showTyping':
        showTypingIndicator();
        break;
    }
  });

  function sendMessage() {
    const message = chatInput.value.trim();
    if (!message || isTyping) return;

    vscode.postMessage({
      type: 'sendMessage',
      message: message
    });

    chatInput.value = '';
    updateCharCount();
    autoResize();
  }

  function clearChat() {
    vscode.postMessage({
      type: 'clearChat'
    });
  }

  function exportChat() {
    vscode.postMessage({
      type: 'exportChat'
    });
  }

  function updateChatDisplay() {
    // Remove welcome message if conversation exists
    const welcomeMessage = chatMessages.querySelector('.welcome-message');
    if (conversation.length > 0 && welcomeMessage) {
      welcomeMessage.remove();
    }

    // Clear existing messages (except welcome)
    const existingMessages = chatMessages.querySelectorAll('.message');
    existingMessages.forEach(msg => msg.remove());

    // Add all messages
    conversation.forEach(msg => {
      addMessageToDisplay(msg);
    });

    hideTypingIndicator();
    scrollToBottom();
  }

  function addMessageToDisplay(message) {
    const messageDiv = document.createElement('div');
    messageDiv.className = `message ${message.role}`;

    const headerDiv = document.createElement('div');
    headerDiv.className = 'message-header';

    const roleSpan = document.createElement('span');
    roleSpan.className = `message-role ${message.role}`;
    roleSpan.textContent = message.role === 'user' ? 'You' : 'AI Assistant';

    const timestampSpan = document.createElement('span');
    timestampSpan.className = 'message-timestamp';
    timestampSpan.textContent = formatTimestamp(message.timestamp);

    headerDiv.appendChild(roleSpan);
    headerDiv.appendChild(timestampSpan);

    const contentDiv = document.createElement('div');
    contentDiv.className = 'message-content';
    
    // Process content for code blocks
    const processedContent = processMessageContent(message.content);
    contentDiv.innerHTML = processedContent;

    messageDiv.appendChild(headerDiv);
    messageDiv.appendChild(contentDiv);

    // Add metadata if available
    if (message.metadata) {
      const metadataDiv = document.createElement('div');
      metadataDiv.className = 'message-metadata';
      
      const parts = [];
      if (message.metadata.model) parts.push(`Model: ${message.metadata.model}`);
      if (message.metadata.tokens) parts.push(`Tokens: ${message.metadata.tokens}`);
      if (message.metadata.duration) parts.push(`Duration: ${message.metadata.duration}ms`);
      
      metadataDiv.textContent = parts.join(' • ');
      messageDiv.appendChild(metadataDiv);
    }

    chatMessages.appendChild(messageDiv);

    // Add event listeners to code blocks
    const codeBlocks = messageDiv.querySelectorAll('.code-block');
    codeBlocks.forEach(block => {
      const copyBtn = block.querySelector('.copy-code');
      const insertBtn = block.querySelector('.insert-code');
      const codeContent = block.querySelector('.code-content');

      if (copyBtn) {
        copyBtn.addEventListener('click', () => {
          vscode.postMessage({
            type: 'copyCode',
            code: codeContent.textContent
          });
        });
      }

      if (insertBtn) {
        insertBtn.addEventListener('click', () => {
          vscode.postMessage({
            type: 'insertCode',
            code: codeContent.textContent
          });
        });
      }
    });
  }

  function processMessageContent(content) {
    // Simple code block detection and formatting
    const codeBlockRegex = /```(\w+)?\n([\s\S]*?)```/g;
    const inlineCodeRegex = /`([^`]+)`/g;

    let processed = content;

    // Process code blocks
    processed = processed.replace(codeBlockRegex, (match, language, code) => {
      const lang = language || 'text';
      const escapedCode = escapeHtml(code.trim());
      
      return `
        <div class="code-block">
          <div class="code-header">
            <span class="code-language">${lang}</span>
            <div class="code-actions">
              <button class="code-action copy-code">Copy</button>
              <button class="code-action insert-code">Insert</button>
            </div>
          </div>
          <div class="code-content">${escapedCode}</div>
        </div>
      `;
    });

    // Process inline code
    processed = processed.replace(inlineCodeRegex, (match, code) => {
      return `<code>${escapeHtml(code)}</code>`;
    });

    // Convert newlines to <br> for remaining text
    processed = processed.replace(/\n/g, '<br>');

    return processed;
  }

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  function formatTimestamp(timestamp) {
    const date = new Date(timestamp);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  function showTypingIndicator() {
    isTyping = true;
    typingIndicator.style.display = 'flex';
    scrollToBottom();
  }

  function hideTypingIndicator() {
    isTyping = false;
    typingIndicator.style.display = 'none';
  }

  function scrollToBottom() {
    setTimeout(() => {
      chatMessages.scrollTop = chatMessages.scrollHeight;
    }, 100);
  }

  function updateCharCount() {
    const count = chatInput.value.length;
    const maxCount = parseInt(chatInput.getAttribute('maxlength'));
    charCount.textContent = `${count}/${maxCount}`;
    
    if (count > maxCount * 0.9) {
      charCount.style.color = 'var(--vscode-errorForeground)';
    } else {
      charCount.style.color = 'var(--vscode-descriptionForeground)';
    }
  }

  function autoResize() {
    chatInput.style.height = 'auto';
    chatInput.style.height = Math.min(chatInput.scrollHeight, 120) + 'px';
  }

  // Initialize
  updateCharCount();
  
  // Focus input on load
  setTimeout(() => {
    chatInput.focus();
  }, 100);
})();
