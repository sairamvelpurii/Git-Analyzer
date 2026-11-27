import readline from 'node:readline';
import { GitAnalyzerApiClient } from './client.js';

export const MCP_PROTOCOL_VERSION = '2024-11-05';

export const MCP_TOOLS = [
  {
    name: 'list_repositories',
    description:
      'List connected GitHub repositories in Git-Analyzer along with their IDs, indexing status, and indexed branches.',
    inputSchema: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          description: 'Optional status filter (e.g. completed, indexing, failed, pending).',
        },
        limit: {
          type: 'integer',
          description: 'Maximum repositories to return (default 20).',
          default: 20,
        },
      },
    },
  },
  {
    name: 'search_codebase',
    description:
      'Ask a natural-language question about an indexed Git-Analyzer repository and receive a grounded answer with exact file paths and line citations.',
    inputSchema: {
      type: 'object',
      required: ['repositoryId', 'question'],
      properties: {
        repositoryId: {
          type: 'string',
          description: 'MongoDB ID of the connected repository.',
        },
        question: {
          type: 'string',
          description: 'Plain-English technical question about the repository.',
        },
        branch: {
          type: 'string',
          description: 'Optional Git branch name to scope retrieval (e.g. main or feature/sso).',
        },
        topK: {
          type: 'integer',
          description: 'Number of relevant code chunks to retrieve (1-20, default 6).',
          default: 6,
        },
      },
    },
  },
  {
    name: 'search_symbols',
    description:
      'Search AST-extracted functions, classes, and methods across an indexed repository and get exact line numbers.',
    inputSchema: {
      type: 'object',
      required: ['repositoryId'],
      properties: {
        repositoryId: {
          type: 'string',
          description: 'MongoDB ID of the connected repository.',
        },
        query: {
          type: 'string',
          description: 'Partial function, class, or file name to match.',
          default: '',
        },
        branch: {
          type: 'string',
          description: 'Optional branch filter.',
        },
        language: {
          type: 'string',
          description: 'Optional language filter (python, typescript, javascript, go).',
        },
        limit: {
          type: 'integer',
          description: 'Maximum symbols to return (default 30).',
          default: 30,
        },
      },
    },
  },
  {
    name: 'get_pull_request_reviews',
    description:
      'List analyzed Pull Requests for a repository or fetch detailed AI review findings for a specific pullRequestId.',
    inputSchema: {
      type: 'object',
      properties: {
        pullRequestId: {
          type: 'string',
          description: 'Optional MongoDB PullRequest ID to fetch detailed AI review findings.',
        },
        repositoryId: {
          type: 'string',
          description: 'Optional Repository ID filter when listing pull requests.',
        },
        state: {
          type: 'string',
          enum: ['all', 'open', 'closed', 'merged'],
          default: 'all',
        },
      },
    },
  },
];

function textResult(text, isError = false) {
  return {
    content: [{ type: 'text', text }],
    ...(isError ? { isError: true } : {}),
  };
}

/**
 * Creates a stateless JSON-RPC 2.0 MCP message handler backed by `GitAnalyzerApiClient`.
 */
export function createMcpServer({ client = new GitAnalyzerApiClient() } = {}) {
  async function executeTool(name, args = {}) {
    if (name === 'list_repositories') {
      const data = await client.listRepositories({
        limit: args.limit ?? 20,
        status: args.status,
      });
      const repos = data?.repositories ?? [];
      if (repos.length === 0) {
        return textResult('No connected repositories found.');
      }
      const lines = repos.map((r) => {
        const branches = (r.indexedBranches || [r.defaultBranch]).join(', ');
        return `- ${r.fullName} (id: ${r.id}) | status: ${r.indexingStatus} | branches: [${branches}] | chunks: ${r.totalChunks}`;
      });
      return textResult(lines.join('\n'));
    }

    if (name === 'search_codebase') {
      if (!args.repositoryId || !args.question) {
        return textResult('Both repositoryId and question are required.', true);
      }
      const res = await client.askCodebase({
        repositoryId: args.repositoryId,
        question: args.question,
        branch: args.branch,
        topK: args.topK ?? 6,
      });
      const msg = res?.assistantMessage;
      if (!msg) {
        return textResult('No answer returned by Git-Analyzer AI service.', true);
      }
      const citationLines = (msg.citations || []).map(
        (c) =>
          `- ${c.filePath}:${c.startLine}-${c.endLine}${c.symbolName ? ` (${c.symbolName})` : ''}`,
      );
      const output = [
        msg.content,
        '',
        ...(citationLines.length > 0 ? ['### Citations', ...citationLines] : []),
      ].join('\n');
      return textResult(output);
    }

    if (name === 'search_symbols') {
      if (!args.repositoryId) {
        return textResult('repositoryId is required.', true);
      }
      const res = await client.searchSymbols({
        repositoryId: args.repositoryId,
        query: args.query || '',
        branch: args.branch,
        language: args.language,
        limit: args.limit ?? 30,
      });
      const symbols = res?.symbols ?? [];
      if (symbols.length === 0) {
        return textResult('No matching AST symbols found.');
      }
      const lines = symbols.map(
        (s) =>
          `- [${s.chunkType}] ${s.symbolName} -> ${s.filePath}:${s.startLine}-${s.endLine} (${s.branch})`,
      );
      return textResult(lines.join('\n'));
    }

    if (name === 'get_pull_request_reviews') {
      if (args.pullRequestId) {
        const detail = await client.getPullRequestDetail(args.pullRequestId);
        const pr = detail?.pullRequest;
        const reviews = detail?.reviews ?? [];
        if (!pr) {
          return textResult('Pull request not found.', true);
        }
        const latest = reviews[0];
        if (!latest) {
          return textResult(`PR #${pr.githubPrNumber}: ${pr.title} (no AI review run yet)`);
        }
        const findingsText = (latest.findings || [])
          .map(
            (f) =>
              `- [${f.severity.toUpperCase()}] ${f.file}:${f.line} — ${f.title}: ${f.description}`,
          )
          .join('\n');
        return textResult(
          `PR #${pr.githubPrNumber}: ${pr.title}\nRisk: ${latest.overallRisk.toUpperCase()}\n\n${latest.summary}\n\n${findingsText || 'No issues flagged.'}`,
        );
      }

      const listData = await client.listPullRequests({
        repositoryId: args.repositoryId,
        state: args.state || 'all',
      });
      const prs = listData?.pullRequests ?? [];
      if (prs.length === 0) {
        return textResult('No pull requests found.');
      }
      const lines = prs.map(
        (p) =>
          `- PR #${p.githubPrNumber} (${p.id}) | ${p.state} | status: ${p.analysisStatus} | risk: ${p.latestRiskLevel || 'n/a'} | ${p.title}`,
      );
      return textResult(lines.join('\n'));
    }

    throw Object.assign(new Error(`Unknown MCP tool: ${name}`), { code: -32601 });
  }

  async function handleMessage(msg) {
    if (!msg || typeof msg !== 'object') {
      return {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32600, message: 'Invalid Request' },
      };
    }

    // JSON-RPC notifications have no id and expect no reply
    if (msg.id === undefined || msg.id === null) {
      return null;
    }

    const { id, method, params = {} } = msg;

    try {
      if (method === 'initialize') {
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: MCP_PROTOCOL_VERSION,
            capabilities: { tools: {} },
            serverInfo: {
              name: 'git-analyzer-mcp',
              version: '0.1.0',
            },
          },
        };
      }

      if (method === 'ping') {
        return { jsonrpc: '2.0', id, result: {} };
      }

      if (method === 'tools/list') {
        return {
          jsonrpc: '2.0',
          id,
          result: { tools: MCP_TOOLS },
        };
      }

      if (method === 'tools/call') {
        const result = await executeTool(params.name, params.arguments || {});
        return { jsonrpc: '2.0', id, result };
      }

      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Method not found: ${method}` },
      };
    } catch (err) {
      if (err?.code === -32601) {
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32601, message: err.message },
        };
      }
      return {
        jsonrpc: '2.0',
        id,
        result: textResult(err instanceof Error ? err.message : 'Unexpected tool error', true),
      };
    }
  }

  function startStdio({ input = process.stdin, output = process.stdout } = {}) {
    const rl = readline.createInterface({ input, crlfDelay: Infinity });
    rl.on('line', async (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      let parsed;
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        output.write(
          `${JSON.stringify({
            jsonrpc: '2.0',
            id: null,
            error: { code: -32700, message: 'Parse error' },
          })}\n`,
        );
        return;
      }

      const reply = await handleMessage(parsed);
      if (reply) {
        output.write(`${JSON.stringify(reply)}\n`);
      }
    });
    return rl;
  }

  return {
    handleMessage,
    startStdio,
  };
}
