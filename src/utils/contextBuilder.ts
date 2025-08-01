import * as vscode from 'vscode';
import { CodeContext, ProjectContext } from '../types';

export class ContextBuilder {
  
  static async buildCodeContext(
    document: vscode.TextDocument, 
    position?: vscode.Position,
    includeSelection: boolean = true
  ): Promise<CodeContext> {
    const activeEditor = vscode.window.activeTextEditor;
    const cursorPos = position || (activeEditor ? activeEditor.selection.active : new vscode.Position(0, 0));
    
    const context: CodeContext = {
      language: document.languageId,
      filePath: vscode.workspace.asRelativePath(document.uri),
      fullText: document.getText(),
      cursorPosition: document.offsetAt(cursorPos),
      projectContext: await this.buildProjectContext()
    };

    // Add selected text if available and requested
    if (includeSelection && activeEditor && !activeEditor.selection.isEmpty) {
      context.selectedText = document.getText(activeEditor.selection);
    }

    return context;
  }

  static async buildProjectContext(): Promise<ProjectContext | undefined> {
    const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
    if (!workspaceFolder) {
      return undefined;
    }

    try {
      const context: ProjectContext = {
        rootPath: workspaceFolder.uri.fsPath,
        recentFiles: await this.getRecentFiles(),
        dependencies: await this.extractDependencies(workspaceFolder)
      };

      // Try to get package.json
      try {
        const packageJsonUri = vscode.Uri.joinPath(workspaceFolder.uri, 'package.json');
        const packageJsonContent = await vscode.workspace.fs.readFile(packageJsonUri);
        context.packageJson = JSON.parse(packageJsonContent.toString());
      } catch {
        // package.json doesn't exist or is invalid
      }

      // Try to get git branch
      try {
        const gitExtension = vscode.extensions.getExtension('vscode.git');
        if (gitExtension?.isActive) {
          const git = gitExtension.exports.getAPI(1);
          const repo = git.repositories[0];
          if (repo) {
            context.gitBranch = repo.state.HEAD?.name;
          }
        }
      } catch {
        // Git extension not available or no repo
      }

      return context;
    } catch {
      return undefined;
    }
  }

  private static async getRecentFiles(): Promise<string[]> {
    const recentFiles: string[] = [];
    
    // Get currently open editors
    const openEditors = vscode.window.visibleTextEditors;
    for (const editor of openEditors) {
      const relativePath = vscode.workspace.asRelativePath(editor.document.uri);
      if (!recentFiles.includes(relativePath)) {
        recentFiles.push(relativePath);
      }
    }

    // Get recently opened files from tab groups
    const tabGroups = vscode.window.tabGroups.all;
    for (const group of tabGroups) {
      for (const tab of group.tabs) {
        if (tab.input instanceof vscode.TabInputText) {
          const relativePath = vscode.workspace.asRelativePath(tab.input.uri);
          if (!recentFiles.includes(relativePath)) {
            recentFiles.push(relativePath);
          }
        }
      }
    }

    return recentFiles.slice(0, 10); // Limit to 10 recent files
  }

  private static async extractDependencies(workspaceFolder: vscode.WorkspaceFolder): Promise<string[]> {
    const dependencies: string[] = [];

    // Try different package managers and dependency files
    const dependencyFiles = [
      { file: 'package.json', keys: ['dependencies', 'devDependencies'] },
      { file: 'requirements.txt', parser: this.parseRequirementsTxt },
      { file: 'Cargo.toml', parser: this.parseCargoToml },
      { file: 'go.mod', parser: this.parseGoMod },
      { file: 'pom.xml', parser: this.parsePomXml }
    ];

    for (const { file, keys, parser } of dependencyFiles) {
      try {
        const fileUri = vscode.Uri.joinPath(workspaceFolder.uri, file);
        const content = await vscode.workspace.fs.readFile(fileUri);
        const text = content.toString();

        if (parser) {
          dependencies.push(...parser(text));
        } else if (keys) {
          const json = JSON.parse(text);
          for (const key of keys) {
            if (json[key]) {
              dependencies.push(...Object.keys(json[key]));
            }
          }
        }
      } catch {
        // File doesn't exist or is invalid
      }
    }

    return [...new Set(dependencies)]; // Remove duplicates
  }

  private static parseRequirementsTxt(content: string): string[] {
    return content
      .split('\n')
      .map(line => line.trim())
      .filter(line => line && !line.startsWith('#'))
      .map(line => line.split(/[>=<]/)[0].trim())
      .filter(dep => dep);
  }

  private static parseCargoToml(content: string): string[] {
    const dependencies: string[] = [];
    const lines = content.split('\n');
    let inDependencies = false;

    for (const line of lines) {
      const trimmed = line.trim();
      
      if (trimmed === '[dependencies]' || trimmed === '[dev-dependencies]') {
        inDependencies = true;
        continue;
      }
      
      if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
        inDependencies = false;
        continue;
      }
      
      if (inDependencies && trimmed.includes('=')) {
        const depName = trimmed.split('=')[0].trim();
        if (depName) {
          dependencies.push(depName);
        }
      }
    }

    return dependencies;
  }

  private static parseGoMod(content: string): string[] {
    const dependencies: string[] = [];
    const lines = content.split('\n');

    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith('require ') || (trimmed.includes('/') && !trimmed.startsWith('//'))) {
        const parts = trimmed.replace('require ', '').split(' ');
        if (parts[0] && parts[0].includes('/')) {
          dependencies.push(parts[0]);
        }
      }
    }

    return dependencies;
  }

  private static parsePomXml(content: string): string[] {
    const dependencies: string[] = [];
    const artifactIdRegex = /<artifactId>([^<]+)<\/artifactId>/g;
    
    let match;
    while ((match = artifactIdRegex.exec(content)) !== null) {
      dependencies.push(match[1]);
    }

    return dependencies;
  }

  static getRelevantContext(
    document: vscode.TextDocument,
    position: vscode.Position,
    contextLines: number = 50
  ): string {
    const startLine = Math.max(0, position.line - Math.floor(contextLines / 2));
    const endLine = Math.min(document.lineCount - 1, position.line + Math.floor(contextLines / 2));
    
    return document.getText(new vscode.Range(startLine, 0, endLine, 0));
  }

  static getImportsAndExports(document: vscode.TextDocument): { imports: string[]; exports: string[] } {
    const text = document.getText();
    const language = document.languageId;
    const imports: string[] = [];
    const exports: string[] = [];

    switch (language) {
      case 'javascript':
      case 'typescript':
        // ES6 imports
        const importRegex = /import\s+(?:(?:\{[^}]*\}|\*\s+as\s+\w+|\w+)\s+from\s+)?['"]([^'"]+)['"]/g;
        let importMatch;
        while ((importMatch = importRegex.exec(text)) !== null) {
          imports.push(importMatch[1]);
        }

        // CommonJS requires
        const requireRegex = /require\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
        let requireMatch;
        while ((requireMatch = requireRegex.exec(text)) !== null) {
          imports.push(requireMatch[1]);
        }

        // Exports
        const exportRegex = /export\s+(?:default\s+)?(?:class|function|const|let|var)\s+(\w+)/g;
        let exportMatch;
        while ((exportMatch = exportRegex.exec(text)) !== null) {
          exports.push(exportMatch[1]);
        }
        break;

      case 'python':
        // Python imports
        const pythonImportRegex = /(?:from\s+(\S+)\s+)?import\s+([^#\n]+)/g;
        let pythonMatch;
        while ((pythonMatch = pythonImportRegex.exec(text)) !== null) {
          if (pythonMatch[1]) {
            imports.push(pythonMatch[1]);
          }
          const importedItems = pythonMatch[2].split(',').map(item => item.trim());
          imports.push(...importedItems);
        }
        break;

      case 'java':
        // Java imports
        const javaImportRegex = /import\s+(?:static\s+)?([^;]+);/g;
        let javaMatch;
        while ((javaMatch = javaImportRegex.exec(text)) !== null) {
          imports.push(javaMatch[1]);
        }
        break;
    }

    return { imports, exports };
  }

  static getFunctionSignatures(document: vscode.TextDocument): string[] {
    const text = document.getText();
    const language = document.languageId;
    const signatures: string[] = [];

    switch (language) {
      case 'javascript':
      case 'typescript':
        // Function declarations and expressions
        const jsRegex = /(?:function\s+(\w+)|(\w+)\s*[:=]\s*(?:async\s+)?function|(\w+)\s*[:=]\s*\([^)]*\)\s*=>)/g;
        let jsMatch;
        while ((jsMatch = jsRegex.exec(text)) !== null) {
          const funcName = jsMatch[1] || jsMatch[2] || jsMatch[3];
          if (funcName) {
            signatures.push(funcName);
          }
        }
        break;

      case 'python':
        // Python function definitions
        const pythonRegex = /def\s+(\w+)\s*\([^)]*\):/g;
        let pythonMatch;
        while ((pythonMatch = pythonRegex.exec(text)) !== null) {
          signatures.push(pythonMatch[1]);
        }
        break;

      case 'java':
      case 'cpp':
      case 'c':
        // Method/function signatures
        const cStyleRegex = /(?:public|private|protected|static)?\s*\w+\s+(\w+)\s*\([^)]*\)\s*[{;]/g;
        let cMatch;
        while ((cMatch = cStyleRegex.exec(text)) !== null) {
          signatures.push(cMatch[1]);
        }
        break;
    }

    return signatures;
  }
}
