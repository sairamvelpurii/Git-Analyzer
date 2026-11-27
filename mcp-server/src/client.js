/**
 * Lightweight REST API client connecting the Git-Analyzer MCP Server to the
 * Node.js Express backend (`http://localhost:3001/api`).
 */
export class GitAnalyzerApiClient {
  constructor({
    baseUrl = process.env.GIT_ANALYZER_API_URL || 'http://localhost:3001/api',
    apiToken = process.env.GIT_ANALYZER_API_TOKEN || '',
    fetchImpl = fetch,
  } = {}) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.apiToken = apiToken;
    this.fetch = fetchImpl;
  }

  async request(path, { method = 'GET', body } = {}) {
    if (!this.apiToken) {
      throw new Error(
        'GIT_ANALYZER_API_TOKEN environment variable is required to authenticate MCP requests.',
      );
    }

    const res = await this.fetch(`${this.baseUrl}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiToken}`,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

    const json = await res.json().catch(() => null);
    if (!res.ok) {
      const msg = json?.error?.message || json?.message || `HTTP ${res.status}`;
      throw new Error(`Git-Analyzer API error (${res.status}): ${msg}`);
    }

    return json?.data ?? json;
  }

  async listRepositories({ limit = 20, status } = {}) {
    const qs = new URLSearchParams({ limit: String(limit) });
    if (status) qs.set('status', status);
    return this.request(`/repositories?${qs.toString()}`);
  }

  async askCodebase({ repositoryId, question, branch, topK = 6, conversationId }) {
    return this.request('/ai/chat', {
      method: 'POST',
      body: {
        repositoryId,
        message: question,
        topK,
        ...(branch ? { branch } : {}),
        ...(conversationId ? { conversationId } : {}),
      },
    });
  }

  async searchSymbols({ repositoryId, query = '', branch, language, limit = 30 }) {
    const qs = new URLSearchParams({ limit: String(limit) });
    if (query) qs.set('q', query);
    if (branch) qs.set('branch', branch);
    if (language) qs.set('language', language);
    return this.request(`/repositories/${encodeURIComponent(repositoryId)}/symbols?${qs.toString()}`);
  }

  async listPullRequests({ repositoryId, state = 'all', limit = 15 } = {}) {
    const qs = new URLSearchParams({ state, limit: String(limit) });
    if (repositoryId) qs.set('repositoryId', repositoryId);
    return this.request(`/pulls?${qs.toString()}`);
  }

  async getPullRequestDetail(pullRequestId) {
    return this.request(`/pulls/${encodeURIComponent(pullRequestId)}`);
  }
}
