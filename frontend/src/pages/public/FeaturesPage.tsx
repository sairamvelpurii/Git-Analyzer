import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Badge, Button, Card, CodeBlock, Tabs } from '@/components/ui';

type FeatureCategory = 'all' | 'rag' | 'pr' | 'infra';

interface FeatureItem {
  id: string;
  category: Exclude<FeatureCategory, 'all'>;
  tag: string;
  title: string;
  description: string;
  specRef: string;
}

const FEATURES: FeatureItem[] = [
  {
    id: 'f-github-app',
    category: 'infra',
    tag: 'Safe GitHub Access',
    title: 'Connect Only the Repos You Choose',
    description:
      'Pick exact repositories to share using read-only GitHub App access. Your tokens stay encrypted on the server and are never exposed in the browser.',
    specRef: 'docs/06-GITHUB-INTEGRATION.md',
  },
  {
    id: 'f-ast-chunking',
    category: 'rag',
    tag: 'Smart Code Reading',
    title: 'Reads Functions & Classes Intact',
    description:
      'Instead of chopping code mid-sentence, Git-Analyzer saves complete functions and classes along with their exact line numbers.',
    specRef: 'docs/07-AI-RAG-ARCHITECTURE.md',
  },
  {
    id: 'f-qdrant-isolation',
    category: 'rag',
    tag: 'Fast Search',
    title: 'Private Search Per Repository',
    description:
      'Your questions only search inside the repository you selected and verified under your account—your code never mixes with anyone else’s.',
    specRef: 'docs/05-DATABASE-DESIGN.md',
  },
  {
    id: 'f-bullmq',
    category: 'infra',
    tag: 'Smooth Experience',
    title: 'Fast Background Scanning',
    description:
      'Large projects scan quietly in the background with live progress tracking, so you never get stuck waiting on a frozen loading screen.',
    specRef: 'docs/09-BACKGROUND-JOBS.md',
  },
  {
    id: 'f-pr-audit',
    category: 'pr',
    tag: 'PR Reviews',
    title: 'Helpful Pull Request Checks',
    description:
      'Combines changed pull request lines with related files from your project to spot potential security risks, logic bugs, and missing tests.',
    specRef: 'docs/08-PULL-REQUEST-ANALYSIS.md',
  },
  {
    id: 'f-llm-swap',
    category: 'rag',
    tag: 'Free & Flexible AI',
    title: 'Run Locally With Ollama or Use Groq',
    description:
      'Run completely free on your own laptop with Ollama, or switch to Groq’s fast free tier by changing a single setting.',
    specRef: 'docs/15-ARCHITECTURE-DECISIONS.md',
  },
];

export const FeaturesPage: React.FC = () => {
  const [category, setCategory] = useState<FeatureCategory>('all');

  const visibleFeatures =
    category === 'all'
      ? FEATURES
      : FEATURES.filter((item) => item.category === category);

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-8 py-14 sm:py-20 space-y-12">
      <header className="max-w-3xl space-y-3">
        <p className="font-mono text-xs uppercase tracking-[0.1em] text-primary-700 font-medium">
          / features
        </p>
        <h1 className="text-3xl sm:text-5xl font-bold tracking-[-0.03em] text-ink">
          Everything Git-Analyzer does for you.
        </h1>
        <p className="text-base sm:text-lg text-body">
          Understand unfamiliar code faster, trace real files instead of guesses, and catch bugs
          before merging pull requests.
        </p>
      </header>

      <Tabs
        variant="pill"
        activeTab={category}
        onChange={(id) => setCategory(id as FeatureCategory)}
        tabs={[
          { id: 'all', label: 'All Features', count: FEATURES.length },
          { id: 'rag', label: 'Ask Questions', count: 3 },
          { id: 'pr', label: 'PR Reviews', count: 1 },
          { id: 'infra', label: 'Setup & Speed', count: 2 },
        ]}
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {visibleFeatures.map((feat) => (
          <Card key={feat.id} variant="interactive" className="flex flex-col justify-between gap-4">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <Badge variant="ink">{feat.tag}</Badge>
                <span className="font-mono text-[11px] text-quiet">{feat.specRef}</span>
              </div>
              <h2 className="text-xl font-bold tracking-tight text-ink">{feat.title}</h2>
              <p className="text-sm text-body leading-relaxed">{feat.description}</p>
            </div>
          </Card>
        ))}
      </div>

      {/* Example structured output */}
      <div className="pt-8 border-t border-[var(--ga-hairline)] grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5 space-y-3">
          <h2 className="text-2xl font-bold tracking-tight text-ink">
            Clear, Organized PR Feedback
          </h2>
          <p className="text-sm text-body leading-relaxed">
            Every pull request review returns a quick summary, an overall risk level, and a list
            of specific suggestions pointing to the file and line number to inspect.
          </p>
          <Link to="/register">
            <Button variant="primary" size="md" rightIcon={<ArrowRight className="h-4 w-4" />}>
              Try Interactive Demo
            </Button>
          </Link>
        </div>

        <div className="lg:col-span-7">
          <CodeBlock
            language="json"
            filePath="Example review output"
            showLineNumbers={false}
            code={`{
  "summary": "Adds login rate limiting; proxy IP setting needs attention.",
  "overallRisk": "high",
  "findings": [
    {
      "severity": "high",
      "category": "security",
      "file": "src/middleware/rateLimit.ts",
      "line": 7,
      "title": "Trust proxy is not enabled behind Nginx"
    }
  ]
}`}
          />
        </div>
      </div>
    </div>
  );
};
