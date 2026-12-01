import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Check, Minus } from 'lucide-react';
import { Badge, Button, CodeBlock, Input, SlashBadge } from '@/components/ui';
import { useAuthStore } from '@/stores/authStore';

/**
 * Public Landing Page
 *
 * Preserves the crisp Swiss-editorial paper/ink aesthetic with Claude-inspired editorial
 * serif headings, drafting-grid hero, RAG pipeline breakdown, grounded CodeBlock showcase,
 * and comparison table tailored to GitAnalyzer's focused MVP scope.
 */
export const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const [repoInput, setRepoInput] = useState('expressjs/express');
  const [inputError, setInputError] = useState('');

  const handleLaunchPreview = (e: React.FormEvent): void => {
    e.preventDefault();
    const cleaned = repoInput.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/^\/+/, '');
    if (!cleaned || !cleaned.includes('/')) {
      setInputError('Enter a public repository like expressjs/express');
      return;
    }
    setInputError('');
    const fullUrl = `https://github.com/${cleaned}`;
    if (isAuthenticated) {
      navigate(`/app/repos?url=${encodeURIComponent(fullUrl)}`);
    } else {
      navigate(`/register?repo=${encodeURIComponent(fullUrl)}`);
    }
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
                  GITANALYZER · AI REPO ASSISTANT
                </span>
                <span className="font-mono text-xs uppercase tracking-[0.08em] text-quiet">
                  RAG-POWERED CODEBASE Q&amp;A
                </span>
              </div>

              <h1 className="text-4xl sm:text-5xl lg:text-[58px] font-semibold leading-[1.06] text-ink">
                Understand any GitHub codebase{' '}
                <span className="text-primary-700 italic font-medium">through natural language</span>.
              </h1>

              {/* Interactive public repo entry form */}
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
                      aria-label="Public GitHub repository owner and name"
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
                    {isAuthenticated ? 'Index Repository' : 'Start Exploring'}
                  </Button>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs text-quiet">
                  <span className="font-mono">Try:</span>
                  {['expressjs/express', 'pallets/flask', 'tiangolo/fastapi'].map((slug) => (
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
                  <span className="hidden sm:inline">· Works with any public GitHub repo.</span>
                </div>
              </form>
            </div>

            {/* Right Specification Rail */}
            <aside className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-[var(--ga-hairline)] pt-6 lg:pt-0 lg:pl-8 space-y-5">
              <p className="text-base text-body leading-relaxed">
                Paste any public GitHub repository URL, index its source files into semantic vector
                embeddings, and ask plain-English questions with clickable file and line proof.
              </p>

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[var(--ga-hairline)]">
                <div>
                  <span className="block font-mono text-[11px] uppercase tracking-[0.06em] text-quiet">
                    Real Code Proof
                  </span>
                  <span className="font-mono text-lg font-semibold text-ink">File + Line</span>
                  <span className="block font-mono text-[11px] text-quiet">
                    Opens exact GitHub lines
                  </span>
                </div>
                <div>
                  <span className="block font-mono text-[11px] uppercase tracking-[0.06em] text-quiet">
                    Free-Tier Ready
                  </span>
                  <span className="font-mono text-lg font-semibold text-ink">RAG Stack</span>
                  <span className="block font-mono text-[11px] text-quiet">
                    Local embeddings + OpenRouter
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <a href="#how-it-works">
                  <SlashBadge prefix="/" label="how-it-works" />
                </a>
                <a href="#why-gitanalyzer">
                  <SlashBadge prefix="/" label="why-gitanalyzer" />
                </a>
              </div>
            </aside>
          </div>
        </div>
      </section>

      {/* ─── SECTION 1: RAG PIPELINE & CODE SCAN MATRIX ───────────────────── */}
      <section id="how-it-works" className="max-w-[1280px] mx-auto px-4 sm:px-8 py-16 sm:py-20 space-y-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 space-y-3">
            <p className="font-mono text-xs uppercase tracking-[0.08em] text-quiet">
              01 / HOW GITANALYZER ANSWERS
            </p>
            <h2 className="text-3xl sm:text-4xl font-semibold text-ink">
              Four clear steps from URL to grounded answer.
            </h2>
            <p className="text-base text-body leading-relaxed">
              Instead of guessing from memory, GitAnalyzer retrieves the most relevant functions
              and classes from the repository first, then explains them step by step.
            </p>
          </div>

          {/* Proportional pipeline bars */}
          <div className="lg:col-span-7 space-y-2">
            <div className="flex items-stretch gap-1 h-14">
              <div className="flex-1 bg-ink text-surface px-4 flex items-center justify-between">
                <span className="font-semibold text-base">
                  1. Fetch &amp; filter public GitHub source files
                </span>
                <span className="font-mono text-xs text-primary-200">GitHub REST API</span>
              </div>
              <div className="w-14 bg-primary-600 text-surface font-mono text-sm font-bold flex items-center justify-center">
                01
              </div>
            </div>

            <div className="flex items-stretch gap-1 h-12 max-w-[90%]">
              <div className="flex-1 bg-ink/90 text-surface px-4 flex items-center justify-between">
                <span className="font-semibold text-sm">
                  2. Chunk functions, classes &amp; line ranges
                </span>
                <span className="font-mono text-xs text-white/70">Code-aware splitter</span>
              </div>
              <div className="w-12 bg-ink text-surface font-mono text-xs font-bold flex items-center justify-center">
                02
              </div>
            </div>

            <div className="flex items-stretch gap-1 h-10 max-w-[78%]">
              <div className="flex-1 bg-surface border border-ink text-ink px-4 flex items-center justify-between">
                <span className="font-medium text-sm">
                  3. Store semantic vectors &amp; retrieve top matches
                </span>
                <span className="font-mono text-xs text-quiet">Qdrant DB</span>
              </div>
              <div className="w-10 border border-ink font-mono text-xs flex items-center justify-center">
                03
              </div>
            </div>

            <div className="flex items-stretch gap-1 h-9 max-w-[68%]">
              <div className="flex-1 bg-stone border border-[var(--ga-border)] text-body px-4 flex items-center justify-between">
                <span className="font-medium text-xs">
                  4. Generate answer + clickable file citations
                </span>
                <span className="font-mono text-[11px] text-quiet">Grounded LLM</span>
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
              <h3 className="text-2xl font-semibold text-ink">
                Reads whole functions, never broken half-lines.
              </h3>
            </div>
            <span className="font-mono text-xs text-quiet">
              Organized by function &amp; class
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <div className="space-y-2.5">
              <div className="h-9 px-3 bg-ink text-surface font-mono text-xs flex items-center justify-between">
                <span>ready to search</span>
                <span>384-d</span>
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

            <div className="space-y-2.5">
              <div className="h-9 px-3 bg-ink text-surface font-mono text-xs flex items-center justify-between">
                <span>source languages</span>
                <span>12+</span>
              </div>
              <div className="grid grid-cols-6 gap-1">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="aspect-square bg-ink" />
                ))}
              </div>
              <p className="text-xs text-quiet">
                Supports <code className="font-mono">.js .ts .py .java .c .cpp .html .css</code>{' '}
                and docs out of the box.
              </p>
            </div>

            <div className="space-y-2.5">
              <div className="h-9 px-3 border border-dashed border-ink text-ink font-mono text-xs flex items-center justify-between">
                <span>safely skipped</span>
                <span>noise</span>
              </div>
              <div className="grid grid-cols-6 gap-1">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="aspect-square border border-dashed border-ink" />
                ))}
              </div>
              <p className="text-xs text-quiet">
                Binaries, lockfiles, and folders like <code className="font-mono">node_modules/</code>{' '}
                are excluded automatically.
              </p>
            </div>

            <div className="space-y-2.5">
              <div className="h-9 px-3 border border-[var(--ga-border)] text-body font-mono text-xs flex items-center justify-between">
                <span>saved threads</span>
                <span>history</span>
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
                Every Q&amp;A conversation is saved per repository in MongoDB so you can revisit it
                anytime.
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
              <h2 className="text-3xl sm:text-4xl font-semibold text-ink">
                The exact file — and the lines behind it.
              </h2>
              <p className="text-base text-body leading-relaxed">
                You never have to guess whether the AI made something up. Every answer points back
                to real code inside the indexed repository, and one click opens those exact lines
                directly on GitHub.
              </p>
              <div className="pt-2">
                <Link
                  to={isAuthenticated ? '/app/chat' : '/register'}
                  className="editorial-link font-mono text-xs uppercase tracking-[0.06em] text-ink pb-0.5"
                >
                  Ask a codebase question →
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
                    "Where is JWT authentication verified before protected routes run?"
                  </span>
                </div>
                <Badge variant="success">94% match</Badge>
              </div>

              <CodeBlock
                filePath="backend/src/middleware/authenticate.js"
                language="javascript"
                startLineOffset={12}
                highlightRange={{ start: 18, end: 25 }}
                code={`export async function requireAuth(req, res, next) {
  const header = req.get('Authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;

  if (!token) {
    return next(new ApiError(401, ERROR_CODES.UNAUTHORIZED, 'Missing access token'));
  }

  const decoded = jwt.verify(token, config.jwtSecret);
  req.user = await User.findById(decoded.sub).select('-passwordHash');
  return next();
}`}
              />
            </div>
          </div>
        </div>
      </section>

      {/* ─── SECTION 3: COMPARISON TABLE ──────────────────────────────────── */}
      <section id="why-gitanalyzer" className="max-w-[1280px] mx-auto px-4 sm:px-8 py-16 sm:py-20 space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2">
            <p className="font-mono text-xs uppercase tracking-[0.08em] text-quiet">
              04 / WHY USE GITANALYZER
            </p>
            <h2 className="text-3xl font-semibold text-ink">
              Built for real repositories, not guesswork.
            </h2>
          </div>
          <Link to={isAuthenticated ? '/app' : '/register'}>
            <Button variant="accent" size="md" rightIcon={<ArrowRight className="h-4 w-4" />}>
              {isAuthenticated ? 'Open Workspace' : 'Create Free Account'}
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
                  <span className="inline-block px-2 py-0.5 bg-ink text-surface">GitAnalyzer</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ga-hairline)] text-sm">
              {[
                {
                  cap: 'Understands the whole repository',
                  generic: 'You copy-paste one file at a time',
                  ours: 'Indexes functions, classes, and docs automatically',
                },
                {
                  cap: 'Honest about missing evidence',
                  generic: 'Often invents plausible-sounding code',
                  ours: 'Clearly states when indexed files lack sufficient evidence',
                },
                {
                  cap: 'Organized chat history per repo',
                  generic: 'One long messy thread',
                  ours: 'Saved conversations scoped per repository in MongoDB',
                },
                {
                  cap: 'Clean 2-service student-friendly stack',
                  generic: 'Complex microservices or paid SaaS',
                  ours: 'React + Node/Express RAG + Qdrant + MongoDB',
                },
                {
                  cap: 'Links directly to source lines',
                  generic: 'Often guesses wrong line numbers',
                  ours: 'Clickable citations open the exact #Lstart-Lend lines on GitHub',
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
