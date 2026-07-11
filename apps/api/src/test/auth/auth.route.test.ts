import { describe, test, expect, beforeAll } from 'bun:test';
import app from '../../app.js';

const BASE = '/api/auth';

async function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  return app.request(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

async function get(path: string, token: string) {
  return app.request(`${BASE}${path}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
}

async function registerUser(email = 'route1@example.com') {
  return post('/register', { email, password: 'Password1!', first_name: 'Route' });
}

async function loginUser(email = 'route1@example.com') {
  return post('/login', { email, password: 'Password1!' });
}

// ── POST /register ────────────────────────────────────────────────────
describe('POST /api/auth/register', () => {
  test('201 with account data', async () => {
    const res = await registerUser('rr1@example.com');
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.status).toBe('success');
    expect(body.data.account.email).toBe('rr1@example.com');
  });

  test('422 on invalid body', async () => {
    const res = await post('/register', { email: 'bad' });
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe('ValidationError');
    expect(Array.isArray(body.details)).toBe(true);
  });

  test('409 on duplicate email', async () => {
    await registerUser('dup-route@example.com');
    const res = await registerUser('dup-route@example.com');
    expect(res.status).toBe(409);
  });
});

// ── POST /login ───────────────────────────────────────────────────────
describe('POST /api/auth/login', () => {
  test('200 with tokens and Set-Cookie header', async () => {
    await registerUser('login-r@example.com');
    const res = await post('/login', { email: 'login-r@example.com', password: 'Password1!' });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.accessToken).toMatch(/^v3\.local\./);
    expect(body.data.refreshToken).toMatch(/^v3\.local\./);

    const cookie = res.headers.get('set-cookie') ?? '';
    expect(cookie).toContain('REFRESH-TOKEN=');
    expect(cookie.toLowerCase()).toContain('httponly');
    expect(cookie.toLowerCase()).toContain('samesite=strict');
  });

  test('401 on wrong password', async () => {
    await registerUser('login-w@example.com');
    const res = await post('/login', { email: 'login-w@example.com', password: 'WrongPass2@' });
    expect(res.status).toBe(401);
  });

  test('422 on missing body fields', async () => {
    const res = await post('/login', {});
    expect(res.status).toBe(422);
  });
});

// ── POST /refresh ─────────────────────────────────────────────────────
describe('POST /api/auth/refresh', () => {
  test('200 with new token pair', async () => {
    await registerUser('ref-r@example.com');
    const loginRes = await post('/login', { email: 'ref-r@example.com', password: 'Password1!' });
    const loginBody = await loginRes.json();
    const { refreshToken } = loginBody.data;

    const res = await post('/refresh', { refreshToken });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.accessToken).toMatch(/^v3\.local\./);
    expect(body.data.refreshToken).not.toBe(refreshToken);
  });

  test('401 without token in body or cookie', async () => {
    const res = await post('/refresh', {});
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe('UnauthorizedError');
  });
});

// ── POST /logout ──────────────────────────────────────────────────────
describe('POST /api/auth/logout', () => {
  test('200 ok and clears cookie', async () => {
    await registerUser('lo-r@example.com');
    const loginRes = await post('/login', { email: 'lo-r@example.com', password: 'Password1!' });
    const { refreshToken } = (await loginRes.json()).data;

    const res = await post('/logout', { refreshToken });
    expect(res.status).toBe(200);
    expect((await res.json()).data.ok).toBe(true);

    // Token should be revoked — refresh should now fail
    const retryRes = await post('/refresh', { refreshToken });
    expect(retryRes.status).toBe(401);
  });

  test('200 idempotent — no token provided', async () => {
    const res = await post('/logout', {});
    expect(res.status).toBe(200);
  });
});

// ── GET /me ───────────────────────────────────────────────────────────
describe('GET /api/auth/me', () => {
  test('200 with account data', async () => {
    await registerUser('me-r@example.com');
    const loginRes = await post('/login', { email: 'me-r@example.com', password: 'Password1!' });
    const { accessToken } = (await loginRes.json()).data;

    const res = await get('/me', accessToken);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.account.email).toBe('me-r@example.com');
  });

  test('401 without Authorization header', async () => {
    const res = await app.request(`${BASE}/me`, { method: 'GET' });
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe('UnauthorizedError');
  });

  test('401 with invalid token', async () => {
    const res = await get('/me', 'v3.local.invalid');
    expect(res.status).toBe(401);
  });
});
