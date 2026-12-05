import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../server/app.js';
import { fresh } from '../src/model.js';

test('requires a session and refuses stale or invalid progress writes', async (t) => {
  const password = 'a-test-password-of-at-least-24-characters';
  let saved;
  const store = {
    read: async () => saved,
    write: async (state, revision) => {
      if ((saved?.revision || 0) !== revision) return false;
      saved = { state, revision: revision + 1 };
      return true;
    },
  };
  const server = createApp({ env: { STUDYOS_PASSWORD: password }, store }).listen(0, '127.0.0.1');
  t.after(() => server.close());
  await new Promise((resolve) => server.once('listening', resolve));
  const url = 'http://127.0.0.1:' + server.address().port + '/api/tracker';
  const request = (method, body, cookie) =>
    fetch(url, {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) },
    });
  assert.equal((await request('GET')).status, 401);
  assert.equal((await request('POST', { password: 'wrong' })).status, 401);
  const login = await request('POST', { password });
  assert.equal(login.status, 200);
  const session = login.headers.get('set-cookie');
  assert.match(session, /HttpOnly/);
  assert.match(session, /SameSite=Strict/);
  const cookie = session.split(';')[0];
  assert.deepEqual(await (await request('GET', undefined, cookie)).json(), { state: null, revision: 0 });
  assert.equal((await request('PUT', { state: {}, revision: 0 }, cookie)).status, 400);
  const state = fresh('2026-12-06');
  assert.equal((await request('PUT', { state, revision: 0 }, cookie)).status, 200);
  assert.equal((await request('PUT', { state, revision: 0 }, cookie)).status, 409);
  assert.deepEqual(await (await request('GET', undefined, cookie)).json(), { state, revision: 1 });
  assert.equal((await request('DELETE', {}, cookie)).status, 200);
});
