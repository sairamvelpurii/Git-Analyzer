import React, { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Card, CodeBlock, Tabs } from '@/components/ui';

type FlowTabId = 'overview' | 'indexing' | 'rag' | 'webhooks';

interface FlowStep {
  step: string;
  actor: string;
  action: string;
  detail: string;
}

const FLOW_STEPS: Record<FlowTabId, FlowStep[]> = {
  overview: [
    {
      step: '01',
      actor: 'React SPA (:5173)',
      action: 'REST + Bearer JWT',
      detail: 'Renders workspace, manages TanStack Query cache, never touches databases or AI directly.',
    },
    {
      step: '02',
      actor: 'Express API (:3001)',
      action: 'Auth, GitHub App & MongoDB',
      detail: 'Verifies JWT & userId ownership, handles Octokit calls, enqueues BullMQ jobs in Redis.',
    },
    {
      step: '03',
      actor: 'FastAPI AI Service (:8000)',
      action: 'Chunking, Qdrant & Ollama/Groq',
      detail: 'Stateless Python compute engine running all-MiniLM-L6-v2 embeddings and LLM synthesis.',
    },
  ],
  indexing: [
    {
      step: '01',
      actor: 'Express Controller',
      action: 'POST /api/repositories/:id/index -> 202',
      detail: 'Creates IndexingJob in MongoDB and pushes a job to BullMQ repo-indexing queue.',
    },
    {
      step: '02',
      actor: 'BullMQ Worker',
      action: 'Octokit Git Tree + File Filter',
      detail: 'Excludes binaries, lockfiles, and node_modules/, then batches source files to FastAPI.',
    },
    {
      step: '03',
      actor: 'FastAPI + Qdrant',
      action: 'Code-Aware Chunking -> 384d Vectors',
      detail: 'Splits functions/classes preserving startLine..endLine and upserts into code_embeddings.',
    },
  ],
  rag: [
    {
      step: '01',
      actor: 'Query Embedding',
      action: 'all-MiniLM-L6-v2 (384 dims)',
      detail: 'Embeds user question with the identical model used during repository indexing.',
    },
    {
      step: '02',
      actor: 'Qdrant Filtered Search',
      action: 'Filter by repositoryId & userId',
      detail: 'Retrieves top-k semantically matching code chunks with strict tenant isolation.',
    },
    {
      step: '03',
      actor: 'Grounded LLM Synthesis',
      action: 'Ollama (Primary) / Groq (Optional)',
      detail: 'Wraps code chunks in untrusted delimiters and returns citations with exact file:line links.',
    },
  ],
  webhooks: [
    {
      step: '01',
      actor: 'GitHub Webhook',
      action: 'POST /api/webhooks/github',
      detail: 'Preserves raw body via express.raw() and verifies X-Hub-Signature-256 with timingSafeEqual.',
    },
    {
      step: '02',
      actor: 'prAnalysisWorker',
      action: 'Diff + Qdrant Codebase Context',
      detail: 'Fetches changed files via Octokit and enriches PR patches with caller/import context from Qdrant.',
    },
    {
      step: '03',
      actor: 'Structured Review',
      action: 'MongoDB reviews collection',
      detail: 'Stores summary, riskLevel, and severity-ranked findings (critical/high/medium/low).',
    },
  ],
};

const SAMPLE_PAYLOADS: Record<FlowTabId, { title: string; json: string }> = {
  overview: {
    title: 'Service Boundary Topology',
    json: `{
  "frontend": "http://localhost:5173 (React + TypeScript + TanStack Query)",
  "backend": "http://localhost:3001/api (Express + MongoDB + Redis/BullMQ)",
  "ai_service": "http://localhost:8000/api/v1 (FastAPI + Qdrant + Ollama/Groq)"
}`,
  },
  indexing: {
    title: 'POST /internal/index (Express Worker -> FastAPI)',
    json: `{
  "repository_id": "674a1d108e12ab0012c34001",
  "commit_sha": "a94a8fe5ccb19ba61c4c0873d391e987982fbbd3",
  "files": [
    { "path": "src/middleware/verifyWebhook.ts", "language": "typescript", "content": "..." }
  ]
}`,
  },
  rag: {
    title: 'POST /api/conversations/:id/messages Response',
    json: `{
  "answer": "Incoming webhooks are verified via HMAC-SHA256 in verifyGithubSignature...",
  "citations": [
    { "filePath": "src/middleware/verifyWebhook.ts", "startLine": 6, "endLine": 26, "score": 0.92 }
  ],
  "model": "ollama/qwen2.5-coder:7b"
}`,
  },
  webhooks: {
    title: 'Structured PR Review Output (MongoDB reviews)',
    json: `{
  "overallRisk": "high",
  "findings": [
    {
      "severity": "high",
      "category": "security",
      "file": "src/middleware/rateLimit.ts",
      "line": 7,
      "title": "Unconfigured trust proxy collapses rate-limit buckets"
    }
  ]
}`,
  },
};

export const ArchitectureFlow: React.FC = () => {
  const [activeTab, setActiveTab] = useState<FlowTabId>('overview');

  return (
    <div className="space-y-6">
      <Tabs
        variant="pill"
        activeTab={activeTab}
        onChange={(id) => setActiveTab(id as FlowTabId)}
        tabs={[
          { id: 'overview', label: 'System Overview' },
          { id: 'indexing', label: 'Repo Indexing' },
          { id: 'rag', label: 'RAG Q&A Flow' },
          { id: 'webhooks', label: 'PR Webhook Flow' },
        ]}
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {FLOW_STEPS[activeTab].map((item, idx) => (
          <Card key={item.step} variant="default" className="relative space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs px-2 py-0.5 bg-ink text-surface rounded-[2px]">
                STEP {item.step}
              </span>
              {idx < FLOW_STEPS[activeTab].length - 1 && (
                <ArrowRight className="hidden md:block h-4 w-4 text-quiet" aria-hidden="true" />
              )}
            </div>
            <p className="font-mono text-xs text-primary-700 font-medium">{item.actor}</p>
            <h3 className="text-base font-semibold text-ink">{item.action}</h3>
            <p className="text-sm text-body">{item.detail}</p>
          </Card>
        ))}
      </div>

      <CodeBlock
        code={SAMPLE_PAYLOADS[activeTab].json}
        language="json"
        filePath={SAMPLE_PAYLOADS[activeTab].title}
        showLineNumbers={false}
      />
    </div>
  );
};
