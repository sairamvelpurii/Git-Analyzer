import React from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, Card } from '@/components/ui';

export const AboutPage: React.FC = () => {
  const stack = [
    { layer: 'Website (UI)', tech: 'React, TypeScript, Vite, Tailwind CSS' },
    { layer: 'Main Server', tech: 'Node.js, Express, JWT Login, GitHub App' },
    { layer: 'AI Brain', tech: 'Python, FastAPI, Ollama (local) or Groq' },
    { layer: 'Databases', tech: 'MongoDB (app data), Qdrant (code search), Redis (queues)' },
    { layer: 'Containers', tech: 'Docker Compose, Nginx, GitHub Actions' },
  ];

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-8 py-14 sm:py-20 space-y-12">
      <header className="max-w-3xl space-y-3">
        <p className="font-mono text-xs uppercase tracking-[0.1em] text-primary-700 font-medium">
          / about
        </p>
        <h1 className="text-3xl sm:text-5xl font-bold tracking-[-0.03em] text-ink">
          A practical AI engineering project — free for everyone.
        </h1>
        <p className="text-base sm:text-lg text-body leading-relaxed">
          Git-Analyzer makes it easy for students and developers to explore unfamiliar GitHub
          repositories and review pull requests locally with zero mandatory paid API keys.
        </p>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card className="space-y-3">
          <Badge variant="success">Why We Built It</Badge>
          <h2 className="text-xl font-bold text-ink">Learn Real Full-Stack + AI Engineering</h2>
          <ul className="space-y-2 text-sm text-body list-disc pl-5">
            <li>Connects a real React web app to a Node.js API and a Python AI service.</li>
            <li>Integrates directly with GitHub repositories and pull request webhooks.</li>
            <li>Answers questions using actual repository files and exact line numbers.</li>
            <li>Runs heavy scanning tasks cleanly in background queues.</li>
            <li>Works completely free on your laptop using local Ollama models.</li>
          </ul>
        </Card>

        <Card className="space-y-3">
          <Badge variant="ink">Safety First</Badge>
          <h2 className="text-xl font-bold text-ink">Built to Keep Your Code Safe</h2>
          <ul className="space-y-2 text-sm text-body list-disc pl-5">
            <li>Code read from repositories is treated as untrusted text, never executed.</li>
            <li>Every query checks your account ID so repositories stay completely private.</li>
            <li>GitHub tokens stay encrypted on the server and never reach the browser.</li>
            <li>AI suggestions highlight potential issues for you to verify—never blind auto-merges.</li>
          </ul>
        </Card>
      </div>

      <Card padding="none" className="overflow-hidden">
        <div className="px-5 py-3.5 bg-paper border-b border-[var(--ga-hairline)]">
          <h2 className="font-mono text-xs uppercase tracking-[0.06em] font-semibold text-ink">
            Tools Used Under the Hood
          </h2>
        </div>
        <div className="divide-y divide-[var(--ga-hairline)]">
          {stack.map((item) => (
            <div
              key={item.layer}
              className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <span className="font-mono text-xs uppercase tracking-[0.06em] text-quiet w-36 shrink-0">
                {item.layer}
              </span>
              <span className="text-sm font-medium text-ink flex-1">{item.tech}</span>
            </div>
          ))}
        </div>
      </Card>

      <div className="flex flex-wrap items-center gap-3">
        <Link to="/register">
          <Button variant="primary" size="lg">
            Try Interactive Workspace
          </Button>
        </Link>
        <Link to="/architecture">
          <Button variant="outline" size="lg">
            See How It Works
          </Button>
        </Link>
      </div>
    </div>
  );
};
