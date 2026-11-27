import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppRoutes } from '@/App';
import { useAuthStore } from '@/stores/authStore';

function renderAtRoute(initialRoute: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialRoute]}>
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Git-Analyzer Frontend Phase 1 Smoke & Flow Tests', () => {
  beforeEach(() => {
    useAuthStore.getState().logout();
  });

  it('renders the public landing page with architectural hero and comparison table', () => {
    renderAtRoute('/');
    expect(
      screen.getByRole('heading', { name: /understand any codebase/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /try demo repo/i })).toBeInTheDocument();
    expect(screen.getByText(/reads whole functions/i)).toBeInTheDocument();
  });

  it('redirects unauthenticated visitors from /app/dashboard to /login', () => {
    renderAtRoute('/app/dashboard');
    expect(screen.getByRole('heading', { name: /welcome back/i })).toBeInTheDocument();
  });

  it('validates registration fields before allowing submission', () => {
    renderAtRoute('/register');
    fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: 'A' } });
    fireEvent.click(screen.getByRole('button', { name: /create account/i }));

    expect(screen.getByRole('alert')).toHaveTextContent(/at least 2 characters/i);
  });

  it('renders authenticated dashboard and repository pages when signed in', () => {
    useAuthStore.getState().demoLogin('maya.lin@example.edu', 'Maya Lin');
    renderAtRoute('/app/dashboard');

    expect(screen.getByRole('heading', { name: /welcome back, maya lin/i })).toBeInTheDocument();
    expect(screen.getAllByText(/maya-lin\/taskflow-api/i).length).toBeGreaterThan(0);
  });

  it('filters repositories on /app/repos and opens cited lines in File Explorer', () => {
    useAuthStore.getState().demoLogin('maya.lin@example.edu', 'Maya Lin');
    renderAtRoute('/app/repos');

    const searchInput = screen.getByLabelText(/search repositories/i);
    fireEvent.change(searchInput, { target: { value: 'rag-eval' } });
    expect(
      screen.getByRole('link', { name: /maya-lin\/rag-eval-engine/i }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/maya-lin\/taskflow-api/i)).not.toBeInTheDocument();
  });

  it('highlights cited line ranges when deep-linked into FileExplorerPage', () => {
    useAuthStore.getState().demoLogin('maya.lin@example.edu', 'Maya Lin');
    renderAtRoute('/app/repos/674a1d108e12ab0012c34001/files?path=src%2Fmiddleware%2FverifyWebhook.ts&start=6&end=26');

    expect(screen.getByText('L6–26')).toBeInTheDocument();
  });

  it('filters features cleanly on the /features page', () => {
    renderAtRoute('/features');
    expect(screen.getByText(/connect only the repos you choose/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /pr reviews/i }));
    expect(screen.getByText(/helpful pull request checks/i)).toBeInTheDocument();
    expect(screen.queryByText(/connect only the repos you choose/i)).not.toBeInTheDocument();
  });

  it('switches FileExplorerPage to AST Symbol Search and jumps to cited lines', () => {
    useAuthStore.getState().demoLogin('maya.lin@example.edu', 'Maya Lin');
    renderAtRoute('/app/repos/674a1d108e12ab0012c34001/files');

    fireEvent.click(screen.getByRole('button', { name: /^symbols$/i }));
    const symBtn = screen.getByRole('button', { name: /verifyGitHubWebhook/i });
    expect(symBtn).toBeInTheDocument();

    fireEvent.click(symBtn);
    expect(screen.getByText('L6–26')).toBeInTheDocument();
  });

  it('publishes completed AI PR review on GitHub from PRAnalysisPage', async () => {
    useAuthStore.getState().demoLogin('maya.lin@example.edu', 'Maya Lin');
    renderAtRoute('/app/repos/674a1d108e12ab0012c34001/pulls/14');

    const publishBtn = await screen.findByRole('button', { name: /post review to github/i });
    expect(screen.getByRole('button', { name: /export \.md/i })).toBeInTheDocument();
    fireEvent.click(publishBtn);

    expect(await screen.findByText(/posted on github/i)).toBeInTheDocument();
  });

  it('displays codebase architecture insights and auto-publish toggle on RepoDetailPage', async () => {
    useAuthStore.getState().demoLogin('maya.lin@example.edu', 'Maya Lin');
    renderAtRoute('/app/repos/674a1d108e12ab0012c34001');

    expect(
      await screen.findByText(/codebase architecture insights/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/functions: 148/i)).toBeInTheDocument();
    const toggleBtn = screen.getByRole('button', { name: /disabled/i });
    fireEvent.click(toggleBtn);
    expect(await screen.findByRole('button', { name: /enabled/i })).toBeInTheDocument();
  });

  it('allows pasting any public GitHub URL in Connect Repository modal', async () => {
    useAuthStore.getState().demoLogin('maya.lin@example.edu', 'Maya Lin');
    renderAtRoute('/app/repos');

    fireEvent.click(screen.getByRole('button', { name: /connect repository/i }));
    const urlInput = screen.getByLabelText(/public github repository url/i);
    fireEvent.change(urlInput, {
      target: { value: 'https://github.com/sairamvelpurii/Git-repo-intelligence' },
    });
    fireEvent.click(screen.getByRole('button', { name: /connect & scan/i }));

    expect(
      await screen.findByRole('link', { name: /sairamvelpurii\/Git-repo-intelligence/i }),
    ).toBeInTheDocument();
  });
});
