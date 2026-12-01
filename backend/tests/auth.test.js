import { afterAll, afterEach, beforeAll, describe, expect, it } from '@jest/globals';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { clearRevokedTokens } from '../src/utils/tokenRevocation.js';

process.env.NODE_ENV = 'test';

let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await connectDatabase(mongoServer.getUri());
});

afterEach(async () => {
  clearRevokedTokens();
  const collections = mongoose.connection.collections;
  for (const collection of Object.values(collections)) {
    await collection.deleteMany({});
  }
});

afterAll(async () => {
  await disconnectDatabase();
  if (mongoServer) {
    await mongoServer.stop();
  }
});

describe('Phase 2 Backend Health & Authentication API', () => {
  const sampleUser = {
    name: 'Maya Lin',
    email: 'maya.lin@example.edu',
    password: 'DevPassword2026',
  };

  it('GET / and GET /api/health return 200 and connected database status', async () => {
    const rootRes = await request(app).get('/');
    expect(rootRes.status).toBe(200);
    expect(rootRes.body.service).toBe('GitAnalyzer API');

    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.database).toBe('connected');
  });

  it('POST /api/auth/register creates user, returns JWT, and strips passwordHash', async () => {
    const res = await request(app).post('/api/auth/register').send(sampleUser);

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.token).toEqual(expect.any(String));
    expect(res.body.data.user.email).toBe('maya.lin@example.edu');
    expect(res.body.data.user.passwordHash).toBeUndefined();
  });

  it('POST /api/auth/register rejects duplicate email with 409 and weak passwords with 400', async () => {
    await request(app).post('/api/auth/register').send(sampleUser);

    const dupRes = await request(app).post('/api/auth/register').send(sampleUser);
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('EMAIL_ALREADY_EXISTS');

    const weakRes = await request(app).post('/api/auth/register').send({
      name: 'Maya Lin',
      email: 'other@example.edu',
      password: 'weak',
    });
    expect(weakRes.status).toBe(400);
    expect(weakRes.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('POST /api/auth/login validates credentials and returns identical 401 for bad password or unknown email', async () => {
    await request(app).post('/api/auth/register').send(sampleUser);

    const okRes = await request(app).post('/api/auth/login').send({
      email: sampleUser.email,
      password: sampleUser.password,
    });
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.token).toEqual(expect.any(String));

    const wrongPass = await request(app).post('/api/auth/login').send({
      email: sampleUser.email,
      password: 'WrongPassword1',
    });
    expect(wrongPass.status).toBe(401);
    expect(wrongPass.body.error.code).toBe('INVALID_CREDENTIALS');

    const unknownEmail = await request(app).post('/api/auth/login').send({
      email: 'nobody@example.edu',
      password: sampleUser.password,
    });
    expect(unknownEmail.status).toBe(401);
    expect(unknownEmail.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('GET /api/auth/me requires Bearer token and PATCH /api/auth/me updates profile', async () => {
    const noAuth = await request(app).get('/api/auth/me');
    expect(noAuth.status).toBe(401);

    const reg = await request(app).post('/api/auth/register').send(sampleUser);
    const token = reg.body.data.token;

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.email).toBe('maya.lin@example.edu');

    const patchRes = await request(app)
      .patch('/api/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ preferredLlmProvider: 'groq', preferredLlmModel: 'llama-3.1-8b-instant' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.user.preferredLlmProvider).toBe('groq');

    const openRouterPatch = await request(app)
      .patch('/api/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ preferredLlmProvider: 'openrouter', preferredLlmModel: 'openrouter/free' });
    expect(openRouterPatch.status).toBe(200);
    expect(openRouterPatch.body.data.user.preferredLlmProvider).toBe('openrouter');
  });

  it('POST /api/auth/logout revokes the current JWT so reuse returns 401', async () => {
    const reg = await request(app).post('/api/auth/register').send(sampleUser);
    const token = reg.body.data.token;

    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${token}`);
    expect(logoutRes.status).toBe(200);

    const reusedRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(reusedRes.status).toBe(401);
  });

  it('returns 404 NOT_FOUND for unknown API routes', async () => {
    const res = await request(app).get('/api/unknown-endpoint-check');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
