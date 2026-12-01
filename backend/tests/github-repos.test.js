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

describe('GitAnalyzer Public GitHub Input, Filtering, & Repository Isolation', () => {
  it('parses valid GitHub URLs and rejects invalid or SSRF hosts', () => {
    expect(githubService.parseRepoInput('https://github.com/expressjs/express')).toEqual({
      owner: 'expressjs',
      name: 'express',
      fullName: 'expressjs/express',
    });

    expect(githubService.parseRepoInput('https://github.com/vercel/next.js.git')).toEqual({
      owner: 'vercel',
      name: 'next.js',
      fullName: 'vercel/next.js',
    });

    expect(githubService.parseRepoInput('facebook/react')).toEqual({
      owner: 'facebook',
      name: 'react',
      fullName: 'facebook/react',
    });

    expect(() => githubService.parseRepoInput('')).toThrow(/required/i);
    expect(() => githubService.parseRepoInput('https://evil.internal/owner/repo')).toThrow(
      /github\.com/i,
    );
    expect(() => githubService.parseRepoInput('https://github.com/onlyowner')).toThrow();
    expect(() => githubService.parseRepoInput('../secret/repo')).toThrow();
  });

  it('filters supported source files (.js/.ts/.py/.html/.css) and blocks ignored/oversized files', () => {
    expect(isIndexableFile('src/middleware/auth.ts', 1200)).toBe(true);
    expect(isIndexableFile('public/index.html', 850)).toBe(true);
    expect(isIndexableFile('styles/main.css', 650)).toBe(true);
    expect(isIndexableFile('app/main.py', 900)).toBe(true);
    expect(isIndexableFile('node_modules/express/index.js', 500)).toBe(false);
    expect(isIndexableFile('package-lock.json', 500)).toBe(false);
    expect(isIndexableFile('dist/bundle.min.js', 500)).toBe(false);
    expect(isIndexableFile('assets/logo.png', 500)).toBe(false);
    expect(isIndexableFile('src/huge.ts', 300 * 1024)).toBe(false);
    expect(isSafeRepoPath('../../etc/passwd')).toBe(false);

    const tree = buildFileTree([
      { path: 'README.md', type: 'blob', size: 200 },
      { path: 'src/app.ts', type: 'blob', size: 800 },
    ]);
    expect(tree[0].name).toBe('src');
    expect(tree[0].type).toBe('directory');
    expect(tree[1].name).toBe('README.md');
  });

  it('connects public repositories, prevents duplicates, blocks private repos, and isolates by userId', async () => {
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
    expect(regA.status).toBe(201);

    const userA = await User.findById(regA.body.data.user.id);
    const mockGh = {
      getRepositoryDetails: async (owner, name) => ({
        githubId: 777009,
        fullName: `${owner}/${name}`,
        name,
        owner,
        description: 'Public React + Express app',
        defaultBranch: 'main',
        language: 'TypeScript',
        stars: 128,
        isPrivate: false,
        htmlUrl: `https://github.com/${owner}/${name}`,
        headCommitSha: 'b'.repeat(40),
      }),
    };

    const connected = await repositoryService.connectRepository(
      userA,
      { repoUrl: 'https://github.com/acme/public-starter' },
      mockGh,
    );
    expect(connected.fullName).toBe('acme/public-starter');
    expect(connected.stars).toBe(128);
    expect(connected.htmlUrl).toBe('https://github.com/acme/public-starter');

    // Duplicate connection by same user fails with 409 CONFLICT
    await expect(
      repositoryService.connectRepository(
        userA,
        { repoUrl: 'https://github.com/acme/public-starter' },
        mockGh,
      ),
    ).rejects.toThrow(/already connected/i);

    // Private repositories are rejected cleanly
    await expect(
      repositoryService.connectRepository(
        userA,
        { repoUrl: 'https://github.com/acme/private-repo' },
        {
          getRepositoryDetails: async () => {
            throw Object.assign(new Error('Private repositories are not supported'), {
              statusCode: 403,
            });
          },
        },
      ),
    ).rejects.toThrow(/private/i);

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

  it('rejects malformed URLs on POST /api/github/validate', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Validator Dev',
      email: 'val@example.com',
      password: 'Password123',
    });

    const badHost = await request(app)
      .post('/api/github/validate')
      .set('Authorization', `Bearer ${reg.body.data.token}`)
      .send({ url: 'https://notgithub.com/foo/bar' });

    expect(badHost.status).toBe(400);
    expect(badHost.body.error.code).toBe('VALIDATION_ERROR');
  });
});
