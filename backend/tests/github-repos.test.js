import { afterAll, afterEach, beforeAll, describe, expect, it } from '@jest/globals';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { Repository } from '../src/models/Repository.js';
import { User } from '../src/models/User.js';
import * as githubService from '../src/services/github.service.js';
import * as repositoryService from '../src/services/repository.service.js';
import { decryptToken, encryptToken } from '../src/utils/crypto.js';
import { buildFileTree, isIndexableFile, isSafeRepoPath } from '../src/utils/fileFilter.js';

process.env.NODE_ENV = 'test';

let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await connectDatabase(mongoServer.getUri());
  await Promise.all([User.init(), Repository.init()]);
});

afterEach(async () => {
  for (const collection of Object.values(mongoose.connection.collections)) {
    await collection.deleteMany({});
  }
});

afterAll(async () => {
  await disconnectDatabase();
  if (mongoServer) {
    await mongoServer.stop();
  }
});

describe('Phase 3 Crypto, File Filters, & Repository Isolation', () => {
  it('encrypts and decrypts GitHub tokens with AES-256-GCM and detects tampering', () => {
    const token = 'ghu_exampleSecretToken123456';
    const encrypted = encryptToken(token);

    expect(encrypted.startsWith('v1:')).toBe(true);
    expect(encrypted).not.toContain(token);
    expect(decryptToken(encrypted)).toBe(token);

    // Flip last character of ciphertext to verify GCM authTag rejects tampering
    const tampered = encrypted.slice(0, -1) + (encrypted.endsWith('0') ? '1' : '0');
    expect(() => decryptToken(tampered)).toThrow();
  });

  it('filters non-source files, lockfiles, binaries, oversized files, and traversal paths', () => {
    expect(isIndexableFile('src/middleware/auth.ts', 1200)).toBe(true);
    expect(isIndexableFile('Dockerfile', 420)).toBe(true);
    expect(isIndexableFile('node_modules/express/index.js', 500)).toBe(false);
    expect(isIndexableFile('package-lock.json', 500)).toBe(false);
    expect(isIndexableFile('dist/bundle.min.js', 500)).toBe(false);
    expect(isIndexableFile('src/huge.ts', 300 * 1024)).toBe(false);
    expect(isSafeRepoPath('../../etc/passwd')).toBe(false);

    const tree = buildFileTree([
      { path: 'README.md', type: 'blob', size: 200 },
      { path: 'src/app.ts', type: 'blob', size: 800 },
    ]);
    // Directories sort before root files
    expect(tree[0].name).toBe('src');
    expect(tree[0].type).toBe('directory');
    expect(tree[1].name).toBe('README.md');
  });

  it('prevents open redirects and enforces single-use OAuth state nonces', () => {
    const state = githubService.issueOAuthState('user123', 'https://evil.example.com');
    const consumed = githubService.consumeOAuthState(state);

    expect(consumed.userId).toBe('user123');
    // Malicious external redirect was sanitized back to `/app/repos`
    expect(consumed.redirectTo).toBe('/app/repos');
    // Reusing the same single-use state fails
    expect(() => githubService.consumeOAuthState(state)).toThrow();
  });

  it('connects repositories via mocked GitHub client and isolates access strictly by userId', async () => {
    const regA = await request(app).post('/api/auth/register').send({
      name: 'User A',
      email: 'usera@example.com',
      password: 'Password123',
    });
    const regB = await request(app).post('/api/auth/register').send({
      name: 'User B',
      email: 'userb@example.com',
      password: 'Password123',
    });

    const userA = await User.findByIdAndUpdate(
      regA.body.data.user.id,
      { $set: { installationId: 555001 } },
      { returnDocument: 'after' },
    );

    const mockGhClient = {
      listInstallationRepositories: async () => [
        {
          githubId: 9001,
          name: 'demo-repo',
          owner: 'user-a',
          fullName: 'user-a/demo-repo',
        },
      ],
      getRepositoryDetails: async () => ({
        githubId: 9001,
        fullName: 'user-a/demo-repo',
        name: 'demo-repo',
        owner: 'user-a',
        description: 'Sample repo',
        defaultBranch: 'main',
        language: 'TypeScript',
        languages: ['TypeScript'],
        isPrivate: true,
        headCommitSha: 'a94a8fe5ccb19ba61c4c0873d391e987982fbbd3',
      }),
    };

    const connected = await repositoryService.connectRepository(
      userA,
      { githubId: 9001, fullName: 'user-a/demo-repo' },
      mockGhClient,
    );

    // User A sees their repository
    const listA = await request(app)
      .get('/api/repositories')
      .set('Authorization', `Bearer ${regA.body.data.token}`);
    expect(listA.status).toBe(200);
    expect(listA.body.data.repositories).toHaveLength(1);

    // User B cannot view or delete User A's repository (IDOR prevention)
    const getByB = await request(app)
      .get(`/api/repositories/${connected.id}`)
      .set('Authorization', `Bearer ${regB.body.data.token}`);
    expect(getByB.status).toBe(404);

    const delByB = await request(app)
      .delete(`/api/repositories/${connected.id}`)
      .set('Authorization', `Bearer ${regB.body.data.token}`);
    expect(delByB.status).toBe(404);
  });

  it('connects any public GitHub repository by URL without GitHub App installation and blocks unauthenticated private repos', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Public Explorer',
      email: 'pub@example.com',
      password: 'Password123',
    });
    const user = await User.findById(reg.body.data.user.id);

    const { parseRepoInput } = await import('../src/services/github.service.js');
    expect(parseRepoInput('https://github.com/sairamvelpurii/Git-repo-intelligence')).toEqual({
      owner: 'sairamvelpurii',
      repo: 'Git-repo-intelligence',
      fullName: 'sairamvelpurii/Git-repo-intelligence',
    });

    const connected = await repositoryService.connectRepository(
      user,
      { repoUrl: 'https://github.com/sairamvelpurii/Git-repo-intelligence' },
      {
        parseRepoInput,
        getRepositoryDetails: async (instId, owner, repo) => {
          expect(instId).toBeNull();
          return {
            githubId: 777009,
            fullName: `${owner}/${repo}`,
            name: repo,
            owner,
            description: 'Public code intelligence platform',
            defaultBranch: 'main',
            language: 'TypeScript',
            languages: ['TypeScript', 'Python', 'JavaScript'],
            isPrivate: false,
            headCommitSha: 'b'.repeat(40),
          };
        },
      },
    );

    expect(connected.fullName).toBe('sairamvelpurii/Git-repo-intelligence');
    expect(connected.installationId).toBeNull();

    await expect(
      repositoryService.connectRepository(
        user,
        { repoUrl: 'https://github.com/acme/secret-repo' },
        {
          parseRepoInput,
          getRepositoryDetails: async () => ({
            githubId: 777010,
            fullName: 'acme/secret-repo',
            name: 'secret-repo',
            owner: 'acme',
            defaultBranch: 'main',
            isPrivate: true,
          }),
        },
      ),
    ).rejects.toThrow(/private/i);
  });
});
