import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { GitAnalyzerApiClient } from '../src/client.js';
import { createMcpServer, MCP_TOOLS } from '../src/server.js';

describe('Git-Analyzer MCP Server', () => {
  it('completes initialize handshake and exposes all 4 code intelligence tools', async () => {
    const server = createMcpServer();
    const init = await server.handleMessage({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2024-11-05' },
    });
    assert.equal(init.result.serverInfo.name, 'git-analyzer-mcp');
    assert.ok(init.result.capabilities.tools);

    const listed = await server.handleMessage({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/list',
    });
    const names = listed.result.tools.map((t) => t.name);
    assert.deepEqual(
      names,
      MCP_TOOLS.map((t) => t.name),
    );
    assert.ok(names.includes('search_codebase'));
    assert.ok(names.includes('search_symbols'));
  });

  it('calls backend REST APIs cleanly with Bearer token for tools/call', async () => {
    const requests = [];
    const mockFetch = async (url, init) => {
      requests.push({ url, method: init.method, body: init.body ? JSON.parse(init.body) : null });
      if (url.endsWith('/ai/chat')) {
        return {
          ok: true,
          status: 201,
          json: async () => ({
            success: true,
            data: {
              assistantMessage: {
                content: 'Webhooks use HMAC SHA-256.',
                citations: [
                  {
                    filePath: 'src/middleware/verifyWebhook.js',
                    symbolName: 'verifyWebhook',
                    startLine: 10,
                    endLine: 32,
                  },
                ],
              },
            },
          }),
        };
      }
      if (url.includes('/symbols')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: {
              symbols: [
                {
                  chunkType: 'function',
                  symbolName: 'verifyWebhook',
                  filePath: 'src/middleware/verifyWebhook.js',
                  startLine: 10,
                  endLine: 32,
                  branch: 'main',
                },
              ],
            },
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ success: true, data: { repositories: [] } }),
      };
    };

    const client = new GitAnalyzerApiClient({
      baseUrl: 'http://localhost:3001/api',
      apiToken: 'test-jwt-token',
      fetchImpl: mockFetch,
    });
    const server = createMcpServer({ client });

    const qaRes = await server.handleMessage({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'search_codebase',
        arguments: {
          repositoryId: '665f1a9c2e8b4d0012ab3456',
          question: 'How are webhooks verified?',
          branch: 'feature/sso',
        },
      },
    });
    assert.match(qaRes.result.content[0].text, /HMAC SHA-256/);
    assert.match(qaRes.result.content[0].text, /src\/middleware\/verifyWebhook\.js:10-32/);
    assert.equal(requests[0].body.branch, 'feature/sso');

    const symRes = await server.handleMessage({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: {
        name: 'search_symbols',
        arguments: {
          repositoryId: '665f1a9c2e8b4d0012ab3456',
          query: 'verifyWebhook',
        },
      },
    });
    assert.match(symRes.result.content[0].text, /\[function\] verifyWebhook/);
  });

  it('returns clear actionable error when GIT_ANALYZER_API_TOKEN is missing', async () => {
    const client = new GitAnalyzerApiClient({ apiToken: '' });
    const server = createMcpServer({ client });
    const res = await server.handleMessage({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: { name: 'list_repositories', arguments: {} },
    });
    assert.equal(res.result.isError, true);
    assert.match(res.result.content[0].text, /GIT_ANALYZER_API_TOKEN/);
  });
});
