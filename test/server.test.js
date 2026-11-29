import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';

test('API authenticates, enforces origin, and persists the hierarchy', async t => {
  const probe = createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const dir = mkdtempSync(join(tmpdir(), 'followyourdreams-test-'));
  const envFile = join(dir, 'test.env');
  writeFileSync(envFile, 'APP_USERNAME=test-user\nAPP_PASSWORD=test-password\n');
  const origin = `http://127.0.0.1:${port}`;
  let server;
  async function start() {
    const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), APP_ORIGIN: origin,
      DATABASE_PATH: join(dir, 'app.sqlite') };
    delete env.APP_USERNAME;
    delete env.APP_PASSWORD;
    server = spawn(process.execPath, [`--env-file-if-exists=${envFile}`, 'src/server.js'], {
      env,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    const ready = once(server.stdout, 'data');
    const failed = once(server, 'exit').then(() => { throw new Error('Server exited before starting'); });
    await Promise.race([ready, failed]);
  }
  async function stop() {
    const exited = once(server, 'exit');
    server.kill('SIGTERM');
    await exited;
  }
  t.after(async () => {
    if (server && server.exitCode === null && server.signalCode === null) await stop();
    rmSync(dir, { recursive: true, force: true });
  });
  await start();
  const call = (path, options = {}) => fetch(origin + path, options);
  assert.equal((await call('/api/items')).status, 401);
  assert.equal((await call('/api/login', { method: 'POST' })).status, 403);
  const login = await call('/api/login', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'test-user', password: 'test-password' }) });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const headers = { Origin: origin, Cookie: cookie, 'Content-Type': 'application/json' };
  const create = await call('/api/items', { method: 'POST', headers, body: JSON.stringify({ type: 'dream', title: 'My dream' }) });
  assert.equal(create.status, 201);
  const dream = await create.json();
  assert.equal(dream.status, 'draft');
  assert.equal((await call(`/api/items/${dream.id}`, { method: 'DELETE', headers: { ...headers, Origin: 'https://evil.example' } })).status, 403);
  await stop();
  await start();
  assert.equal((await call('/api/items', { headers: { Cookie: cookie } })).status, 401);
  const relogin = await call('/api/login', { method: 'POST', headers, body: JSON.stringify({ username: 'test-user', password: 'test-password' }) });
  const newCookie = relogin.headers.get('set-cookie').split(';')[0];
  const list = await call('/api/items', { headers: { Cookie: newCookie } });
  assert.equal((await list.json())[0].title, 'My dream');
});
