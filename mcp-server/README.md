# Git-Analyzer MCP Server

A standalone stdio **Model Context Protocol (MCP)** server (`Node.js >= 20`, zero external dependencies) that exposes your Git-Analyzer repositories, AST symbols, RAG codebase Q&A, and automated PR reviews directly to IDE coding assistants (Antigravity, Cursor, Claude Desktop, VS Code).

## Exposed MCP Tools

1. `list_repositories` — Lists connected repositories, indexing status, and indexed branches.
2. `search_codebase` — Queries indexed code embeddings via RAG with optional branch scoping and returns grounded citations (`file:start-end`).
3. `search_symbols` — Searches AST-extracted functions, classes, and methods to jump directly to definitions.
4. `get_pull_request_reviews` — Inspects synced Pull Requests and AI review risk summaries/findings.

## Configuration

Add the snippet below to your AI assistant's MCP settings (`mcp_config.json` / `claude_desktop_config.json`), replacing `<YOUR_JWT_TOKEN>` with a user JWT from `/api/auth/login` or `Settings`:

```json
{
  "mcpServers": {
    "git-analyzer": {
      "command": "node",
      "args": ["c:/Users/saira/OneDrive/Desktop/Git-Analyzer/mcp-server/src/index.js"],
      "env": {
        "GIT_ANALYZER_API_URL": "http://localhost:3001/api",
        "GIT_ANALYZER_API_TOKEN": "<YOUR_JWT_TOKEN>"
      }
    }
  }
}
```

## Run Tests

```bash
cd mcp-server
npm test
```
