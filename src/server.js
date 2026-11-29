import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { InputError, Store } from './store.js';

const username = process.env.APP_USERNAME;
const password = process.env.APP_PASSWORD;
if (!username || !password) throw new Error('Set APP_USERNAME and APP_PASSWORD before starting');

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '127.0.0.1';
const origin = new URL(process.env.APP_ORIGIN ?? `http://localhost:${port}`);
if (!['http:', 'https:'].includes(origin.protocol) || origin.origin !== origin.href.replace(/\/$/, '')) {
  throw new Error('APP_ORIGIN must be an HTTP(S) origin without a path');
}
const database = resolve(process.env.DATABASE_PATH ?? 'data/app.sqlite');
mkdirSync(dirname(database), { recursive: true });
const store = new Store(database);
const publicDir = fileURLToPath(new URL('../public/', import.meta.url));
const files = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']]
]);
const sessions = new Map();
const attempts = [];
const sessionLifetime = 12 * 60 * 60 * 1000;
const cookieOptions = `Path=/; HttpOnly; SameSite=Strict${origin.protocol === 'https:' ? '; Secure' : ''}`;

function respond(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}

function credentialsMatch(actual, expected) {
  const hash = value => createHash('sha256').update(value).digest();
  return timingSafeEqual(hash(actual), hash(expected));
}

async function body(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) {
    throw new InputError('Content-Type must be application/json', 415);
  }
  let data = '';
  for await (const chunk of req) {
    data += chunk;
    if (Buffer.byteLength(data) > 32768) throw new InputError('Request body is too large', 413);
  }
  try {
    return JSON.parse(data);
  } catch {
    throw new InputError('Invalid JSON');
  }
}

function authenticated(req) {
  const token = (req.headers.cookie ?? '').split('; ').find(part => part.startsWith('session='))?.slice(8);
  const expires = sessions.get(token);
  if (!expires) return false;
  if (expires <= Date.now()) {
    sessions.delete(token);
    return false;
  }
  return true;
}

const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'self'; base-uri 'none'; frame-ancestors 'none'");
  try {
    if (req.headers.host !== origin.host) throw new InputError('Invalid host', 403);
    const url = new URL(req.url, origin);
    if (!['GET', 'HEAD'].includes(req.method) && req.headers.origin !== origin.origin) {
      throw new InputError('Invalid origin', 403);
    }
    if (req.method === 'GET' && files.has(url.pathname)) {
      const [name, contentType] = files.get(url.pathname);
      res.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'no-store' });
      res.end(readFileSync(resolve(publicDir, name)));
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/login') {
      const now = Date.now();
      while (attempts.length && attempts[0] <= now - 60_000) attempts.shift();
      if (attempts.length >= 10) throw new InputError('Too many login attempts; try again in a minute', 429);
      const input = await body(req);
      if (!input || typeof input.username !== 'string' || typeof input.password !== 'string' ||
          !credentialsMatch(input.username, username) || !credentialsMatch(input.password, password)) {
        attempts.push(now);
        throw new InputError('Invalid credentials', 401);
      }
      for (const [token, expires] of sessions) if (expires <= now) sessions.delete(token);
      const token = randomBytes(32).toString('hex');
      sessions.set(token, now + sessionLifetime);
      res.setHeader('Set-Cookie', `session=${token}; ${cookieOptions}; Max-Age=${sessionLifetime / 1000}`);
      respond(res, 200, { ok: true });
      return;
    }
    if (!authenticated(req)) throw new InputError('Sign in required', 401);
    if (req.method === 'POST' && url.pathname === '/api/logout') {
      const token = (req.headers.cookie ?? '').split('; ').find(part => part.startsWith('session='))?.slice(8);
      sessions.delete(token);
      res.setHeader('Set-Cookie', `session=; ${cookieOptions}; Max-Age=0`);
      respond(res, 200, { ok: true });
      return;
    }
    if (url.pathname === '/api/items' && req.method === 'GET') return respond(res, 200, store.list());
    if (url.pathname === '/api/items' && req.method === 'POST') return respond(res, 201, store.create(await body(req)));
    const match = /^\/api\/items\/([0-9a-f-]+)(\/dependencies)?$/.exec(url.pathname);
    if (match) {
      const [, id, dependencies] = match;
      if (!dependencies && req.method === 'GET') return respond(res, 200, store.get(id));
      if (!dependencies && req.method === 'PATCH') return respond(res, 200, store.update(id, await body(req)));
      if (!dependencies && req.method === 'DELETE') {
        store.delete(id);
        return respond(res, 200, { ok: true });
      }
      if (dependencies && req.method === 'PUT') {
        const input = await body(req);
        if (!input || typeof input !== 'object' || Array.isArray(input) ||
            Object.keys(input).some(key => key !== 'ids')) throw new InputError('Invalid dependency fields');
        return respond(res, 200, store.setDependencies(id, input.ids));
      }
    }
    throw new InputError('Not found', 404);
  } catch (error) {
    if (!(error instanceof InputError)) console.error('Request failed:', error);
    if (!res.headersSent) respond(res, error.status ?? 500, { error: error instanceof InputError ? error.message : 'Internal server error' });
    else res.destroy();
  }
});

server.listen(port, host, () => console.log(`Follow Your Dreams listening at ${origin.origin}`));
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => {
    store.close();
    process.exit(0);
  }));
}
