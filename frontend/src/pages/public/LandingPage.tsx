import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Check, Minus } from 'lucide-react';
import { Badge, Button, CodeBlock, Input, SlashBadge } from '@/components/ui';
import { useAuthStore } from '@/stores/authStore';

/**
 * Public Landing Page
 *
 * Designed with Swiss-editorial clarity and written in plain, approachable language
 * so developers, students, and non-specialists immediately understand what the tool does.
 */
export const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const demoLogin = useAuthStore((s) => s.demoLogin);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const [repoInput, setRepoInput] = useState('maya-lin/taskflow-api');
  const [inputError, setInputError] = useState('');

  const handleLaunchPreview = (e: React.FormEvent): void => {
    e.preventDefault();
    const cleaned = repoInput.trim().replace(/^https?:\/\/github\.com\//i, '');
    if (!cleaned || !cleaned.includes('/')) {
      setInputError('Enter a repository like maya-lin/taskflow-api');
      return;
    }
    setInputError('');
    if (!isAuthenticated) {
      demoLogin();
    }
    navigate('/app/repos');
  };

  return (
    <div className="divide-y divide-[var(--ga-hairline)]">
      {/* ─── HERO SECTION ─────────────────────────────────────────────────── */}
      <section className="bg-drafting-grid">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-8 py-16 sm:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
            {/* Main Content Column */}
            <div className="lg:col-span-8 space-y-6">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center h-7 px-2.5 bg-ink text-surface font-mono text-xs font-medium uppercase tracking-[0.12em]">
                  AI CODE ASSISTANT
                </span>
                <span className="font-mono text-xs uppercase tracking-[0.08em] text-quiet">
                  READS YOUR REPOS &amp; PULL REQUESTS
                </span>
              </div>

              <h1 className="text-4xl sm:text-5xl lg:text-[58px] font-bold tracking-[-0.03em] leading-[1.06] text-ink">
                Understand any codebase.{' '}
                <span className="text-primary-700">Review every PR</span> with clear proof.
              </h1>

              {/* Interactive preview entry form */}
              <form onSubmit={handleLaunchPreview} className="pt-2 space-y-3 max-w-2xl">
                <div className="flex flex-col sm:flex-row gap-2.5 items-stretch">
                  <div className="flex-1">
                    <Input
                      leftAddon="github.com/"
                      value={repoInput}
                      onChange={(e) => {
                        setRepoInput(e.target.value);
                        if (inputError) setInputError('');
                      }}
                      placeholder="owner/repository"
                      aria-label="GitHub repository owner and name"
                      error={inputError}
                    />
                  </div>
                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    className="sm:w-52 shrink-0 h-10"
                    rightIcon={<ArrowRight className="h-4 w-4" />}
                  >
                    Try Demo Repo
                  </Button>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs text-quiet">
                  <span className="font-mono">Try:</span>
                  {['maya-lin/taskflow-api', 'maya-lin/rag-eval-engine'].map((slug) => (
                    <button
                      key={slug}
                      type="button"
                      onClick={() => {
                        setRepoInput(slug);
                        setInputError('');
                      }}
                      className="font-mono px-2 py-0.5 bg-surface border border-[var(--ga-hairline)] hover:border-ink text-ink rounded-[2px] cursor-pointer"
                    >
                      {slug}
                    </button>
                  ))}
                  <span className="hidden sm:inline">· Free to run locally. No paid keys needed.</span>
                </div>
              </form>
            </div>

            {/* Right Specification Rail */}
            <aside className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-[var(--ga-hairline)] pt-6 lg:pt-0 lg:pl-8 space-y-5">
              <p className="text-base text-body leading-relaxed">
                Ask questions about any GitHub project in plain English and get clear answers
                showing the exact file and line number. New pull requests are checked automatically
                for bugs and security mistakes.
              </p>

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[var(--ga-hairline)]">
                <div>
                  <span className="block font-mono text-[11px] uppercase tracking-[0.06em] text-quiet">
                    Real Code Proof
                  </span>
                  <span className="font-mono text-lg font-semibold text-ink">File + Line</span>
                  <span className="block font-mono text-[11px] text-quiet">Click to jump to code</span>
                </div>
                <div>
                  <span className="block font-mono text-[11px] uppercase tracking-[0.06em] text-quiet">
                    100% Free Option
                  </span>
                  <span className="font-mono text-lg font-semibold text-ink">Local AI</span>
                  <span className="block font-mono text-[11px] text-quiet">Ollama or free Groq</span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Link to="/architecture">
                  <SlashBadge prefix="/" label="how-it-works" />
                </Link>
                <Link to="/features">
                  <SlashBadge prefix="/" label="features" />
                </Link>
              </div>
            </aside>
          </div>
        </div>
      </section>

      {/* ─── SECTION 1: PRIORITY BANDS & CODE SCAN MATRIX ─────────────────── */}
      <section className="max-w-[1280px] mx-auto px-4 sm:px-8 py-16 sm:py-20 space-y-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 space-y-3">
            <p className="font-mono text-xs uppercase tracking-[0.08em] text-quiet">
              01 / PULL REQUEST REVIEWS
            </p>
            <h2 className="text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-ink">
              What every review gives you.
            </h2>
            <p className="text-base text-body leading-relaxed">
              Instead of dumping one giant confusing wall of text, every review sorts findings
              from most urgent to least urgent so you immediately know what to fix first.
            </p>
          </div>

          {/* Proportional priority bars */}
          <div className="lg:col-span-7 space-y-2">
            <div className="flex items-stretch gap-1 h-14">
              <div className="flex-1 bg-ink text-surface px-4 flex items-center justify-between">
                <span className="font-semibold text-base">Fix first — Security risks</span>
                <span className="font-mono text-xs text-primary-200">
                  highest urgency
                </span>
              </div>
              <div className="w-14 bg-danger-700 text-surface font-mono text-sm font-bold flex items-center justify-center">
                P0
              </div>
            </div>

            <div className="flex items-stretch gap-1 h-12 max-w-[90%]">
              <div className="flex-1 bg-ink/90 text-surface px-4 flex items-center justify-between">
                <span className="font-semibold text-sm">Fix soon — Likely bugs &amp; errors</span>
                <span className="font-mono text-xs text-white/70">check before merge</span>
              </div>
              <div className="w-12 bg-ink text-surface font-mono text-xs font-bold flex items-center justify-center">
                P1
              </div>
            </div>

            <div className="flex items-stretch gap-1 h-10 max-w-[78%]">
              <div className="flex-1 bg-surface border border-ink text-ink px-4 flex items-center justify-between">
                <span className="font-medium text-sm">Worth checking — Missing edge cases</span>
                <span className="font-mono text-xs text-quiet">your call</span>
              </div>
              <div className="w-10 border border-ink font-mono text-xs flex items-center justify-center">
                P2
              </div>
            </div>

            <div className="flex items-stretch gap-1 h-9 max-w-[65%]">
              <div className="flex-1 bg-stone border border-[var(--ga-border)] text-body px-4 flex items-center justify-between">
                <span className="font-medium text-xs">Nice to have — Extra tests &amp; cleanup</span>
                <span className="font-mono text-[11px] text-quiet">optional</span>
              </div>
            </div>
          </div>
        </div>

        {/* 4-column Code Scan Matrix */}
        <div className="pt-12 border-t border-[var(--ga-hairline)] space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1">
              <p className="font-mono text-xs uppercase tracking-[0.08em] text-quiet">
                02 / HOW YOUR CODE IS READ
              </p>
              <h3 className="text-2xl font-bold tracking-[-0.02em] text-ink">
                Reads whole functions, never broken half-lines.
              </h3>
            </div>
            <span className="font-mono text-xs text-quiet">
              Organized by function &amp; class
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {/* State 1: Ready */}
            <div className="space-y-2.5">
              <div className="h-9 px-3 bg-ink text-surface font-mono text-xs flex items-center justify-between">
                <span>ready to search</span>
                <span>412</span>
              </div>
              <div className="grid grid-cols-6 gap-1">
                {Array.from({ length: 12 }).map((_, i) => (
                  <div key={i} className="aspect-square bg-primary-600" />
                ))}
              </div>
              <p className="text-xs text-quiet">
                Complete functions and classes saved with their exact start and end line numbers.
              </p>
            </div>

            {/* State 2: Flagged */}
            <div className="space-y-2.5">
              <div className="h-9 px-3 bg-ink text-surface font-mono text-xs flex items-center justify-between">
                <span>needs attention</span>
                <span>3</span>
              </div>
              <div className="grid grid-cols-6 gap-1">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div
                    key={i}
                    className="aspect-square bg-ink flex items-center justify-center"
                  >
                    <span className="h-2 w-2 bg-danger-600" />
                  </div>
                ))}
              </div>
              <p className="text-xs text-quiet">
                Changed pull request lines checked alongside the files that call or depend on them.
              </p>
            </div>

            {/* State 3: Skipped */}
            <div className="space-y-2.5">
              <div className="h-9 px-3 border border-dashed border-ink text-ink font-mono text-xs flex items-center justify-between">
                <span>safely skipped</span>
                <span>19</span>
              </div>
              <div className="grid grid-cols-6 gap-1">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="aspect-square border border-dashed border-ink" />
                ))}
              </div>
              <p className="text-xs text-quiet">
                Images, lockfiles, and folders like <code className="font-mono">node_modules/</code> are ignored automatically.
              </p>
            </div>

            {/* State 4: Background */}
            <div className="space-y-2.5">
              <div className="h-9 px-3 border border-[var(--ga-border)] text-body font-mono text-xs flex items-center justify-between">
                <span>running in background</span>
                <span>1 job</span>
              </div>
              <div className="grid grid-cols-6 gap-1">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div
                    key={i}
                    className="aspect-square border border-[var(--ga-border)] bg-stone"
                  />
                ))}
              </div>
              <p className="text-xs text-quiet">
                Big scans run quietly in the background so your dashboard always stays fast.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ─── SECTION 2: GROUNDED PROOF / CITATIONS ────────────────────────── */}
      <section className="bg-surface">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-8 py-16 sm:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-5 space-y-4">
              <p className="font-mono text-xs uppercase tracking-[0.08em] text-quiet">
                03 / ANSWERS WITH PROOF
              </p>
              <h2 className="text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-ink">
                The exact file — and the lines behind it.
              </h2>
              <p className="text-base text-body leading-relaxed">
                You never have to guess whether the AI made something up. Every answer points back
                to real code inside your repository, and one click opens the file right on those
                highlighted lines.
              </p>
              <div className="pt-2">
                <Link
                  to="/features"
                  className="editorial-link font-mono text-xs uppercase tracking-[0.06em] text-ink pb-0.5"
                >
                  See all features →
                </Link>
              </div>
            </div>

            <div className="lg:col-span-7 space-y-3">
              <div className="border border-ink bg-paper p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="h-6 w-6 bg-ink text-surface font-mono text-xs flex items-center justify-center shrink-0">
                    Q
                  </span>
                  <span className="font-mono text-xs sm:text-sm text-ink truncate">
                    "How does this app check if a GitHub webhook is genuine?"
                  </span>
                </div>
                <Badge variant="success">92% match</Badge>
              </div>

              <CodeBlock
                filePath="src/middleware/verifyWebhook.ts"
                language="typescript"
                startLineOffset={6}
                highlightRange={{ start: 13, end: 18 }}
                code={`export function verifyGithubSignature(req: Request & { rawBody?: Buffer }, res: Response, next: NextFunction) {
  const signature = req.get('X-Hub-Signature-256');
  const secret = process.env.GITHUB_WEBHOOK_SECRET;

  if (!signature || !secret || !req.rawBody) {
    return res.status(401).json({ error: { code: 'UNAUTHORIZED' } });
  }

  const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(req.rawBody).digest('hex');
  const sigBuf = Buffer.from(signature, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return res.status(401).json({ error: { code: 'UNAUTHORIZED' } });
  }
  return next();
}`}
              />
            </div>
          </div>
        </div>
      </section>

      {/* ─── SECTION 3: COMPARISON TABLE ──────────────────────────────────── */}
      <section className="max-w-[1280px] mx-auto px-4 sm:px-8 py-16 sm:py-20 space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2">
            <p className="font-mono text-xs uppercase tracking-[0.08em] text-quiet">
              04 / WHY USE THIS
            </p>
            <h2 className="text-3xl font-bold tracking-[-0.03em] text-ink">
              Built for real projects, not guesswork.
            </h2>
          </div>
          <Link to="/register">
            <Button variant="accent" size="md" rightIcon={<ArrowRight className="h-4 w-4" />}>
              Try Demo Workspace
            </Button>
          </Link>
        </div>

        <div className="overflow-x-auto border-t border-b border-ink bg-surface">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-ink">
                <th className="py-4 px-4 font-mono text-xs uppercase tracking-[0.06em] text-quiet">
                  What you get
                </th>
                <th className="py-4 px-4 font-mono text-xs uppercase tracking-[0.06em] text-quiet">
                  <span className="inline-block px-2 py-0.5 border border-[var(--ga-border)]">
                    Regular AI Chat
                  </span>
                </th>
                <th className="py-4 px-4 font-mono text-xs uppercase tracking-[0.06em]">
                  <span className="inline-block px-2 py-0.5 bg-ink text-surface">
                    Git-Analyzer
                  </span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ga-hairline)] text-sm">
              {[
                {
                  cap: 'Understands your whole repository',
                  generic: 'You copy-paste one file at a time',
                  ours: 'Reads every code file by function and class automatically',
                },
                {
                  cap: 'Keeps your code private',
                  generic: 'Shared with cloud tools',
                  ours: 'Runs locally and locks each project strictly to your account',
                },
                {
                  cap: 'Checks new Pull Requests',
                  generic: 'Manual copy-paste',
                  ours: 'Reviews pull requests and suggests fixes line by line',
                },
                {
                  cap: 'Works without paid API bills',
                  generic: 'Monthly fee or API costs',
                  ours: 'Runs free on your computer using Ollama (plus optional Groq)',
                },
                {
                  cap: 'Links back to real files',
                  generic: 'Often guesses wrong file names',
                  ours: 'Clickable citations open the exact file and highlighted lines',
                },
              ].map((row) => (
                <tr key={row.cap}>
                  <td className="py-3.5 px-4 font-medium text-ink">{row.cap}</td>
                  <td className="py-3.5 px-4 font-mono text-xs text-quiet">
                    <span className="inline-flex items-center gap-1.5">
                      <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                      {row.generic}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-ink">
                    <span className="inline-flex items-center gap-2 font-medium">
                      <Check className="h-4 w-4 text-primary-700 shrink-0" aria-hidden="true" />
                      {row.ours}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
