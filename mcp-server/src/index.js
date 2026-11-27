#!/usr/bin/env node
import { GitAnalyzerApiClient } from './client.js';
import { createMcpServer } from './server.js';

const client = new GitAnalyzerApiClient({
  baseUrl: process.env.GIT_ANALYZER_API_URL || 'http://localhost:3001/api',
  apiToken: process.env.GIT_ANALYZER_API_TOKEN || '',
});

const server = createMcpServer({ client });
server.startStdio();
