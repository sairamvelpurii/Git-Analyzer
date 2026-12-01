import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from '@/App';
import { CitationList } from '@/components/features/chat/CitationList';

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('GitAnalyzer Frontend Smoke & UI Tests', () => {
  beforeEach(() => {
    window.history.pushState({}, '', '/');
  });

  it('renders GitAnalyzer landing page headline, author footer details, and public URL CTA', () => {
    renderWithQuery(<App />);

    expect(
      screen.getByText(/Understand any GitHub codebase/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Four clear steps from URL to grounded answer/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Public GitHub repository owner and name/i)).toBeInTheDocument();
    expect(screen.getByText(/SairamVelpuri/i)).toBeInTheDocument();
    expect(screen.getByText(/velpurisairam\.dev@gmail\.com/i)).toBeInTheDocument();
  });

  it('renders clean Login and Register pages without legacy demo fallbacks', () => {
    window.history.pushState({}, '', '/login');
    renderWithQuery(<App />);

    expect(screen.getByText(/Sign in to GitAnalyzer/i)).toBeInTheDocument();
    expect(screen.queryByText(/Try Demo Workspace/i)).not.toBeInTheDocument();
  });

  it('redirects unauthenticated visitors away from /app workspace to /login', () => {
    window.history.pushState({}, '', '/app');
    renderWithQuery(<App />);

    expect(screen.getByText(/Sign in to GitAnalyzer/i)).toBeInTheDocument();
  });

  it('renders clickable GitHub source citations and toggles inline code snippet preview', () => {
    render(
      <CitationList
        repositoryFullName="expressjs/express"
        defaultBranch="master"
        citations={[
          {
            filePath: 'lib/application.js',
            symbolName: 'handle',
            language: 'javascript',
            startLine: 165,
            endLine: 190,
            snippet: 'app.handle = function handle(req, res, callback) { return router(req, res, done); };',
            score: 0.94,
            githubUrl: 'https://github.com/expressjs/express/blob/master/lib/application.js#L165-L190',
          },
        ]}
      />,
    );

    const githubLink = screen.getByRole('link', { name: /GitHub/i });
    expect(githubLink).toHaveAttribute(
      'href',
      'https://github.com/expressjs/express/blob/master/lib/application.js#L165-L190',
    );
    expect(screen.getByText(/#L165-L190/i)).toBeInTheDocument();
    expect(screen.getByText(/94% match/i)).toBeInTheDocument();

    // Expand snippet preview on click
    fireEvent.click(screen.getByText('lib/application.js'));
    expect(screen.getByText(/app\.handle = function handle/i)).toBeInTheDocument();
  });
});
