import assert from 'node:assert/strict';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import { createApp } from '../server/app.js';
import { addDays, fresh, today } from '../src/model.js';

const password = 'a-test-password-of-at-least-24-characters';

async function setup(t, configuredPassword = password) {
  const trackers = new Map();
  const profiles = new Map();
  const signingKey = randomBytes(32);
  const store = {
    sessionKey: async () => signingKey,
    read: async (id) => trackers.get(id),
    write: async (id, state, revision) => {
      if ((trackers.get(id)?.revision || 0) !== revision) return false;
      trackers.set(id, { state, revision: revision + 1 });
      return true;
    },
    profile: async (id) => profiles.get(id),
    profileByCode: async (codeHash) =>
      [...profiles.values()].find((entry) => entry.codeHash === codeHash && !entry.revokedAt),
    listProfiles: async () => [...profiles.values()].filter((entry) => !entry.revokedAt),
    createProfile: async (profile) => profiles.set(profile.id, profile),
    updateProfile: async (id, details) => {
      const existing = profiles.get(id);
      if (existing?.revokedAt || (!existing && id !== 'personal')) return null;
      const next = { ...existing, ...details, id };
      profiles.set(id, next);
      return next;
    },
    revokeProfile: async (id) => {
      const profile = profiles.get(id);
      if (!profile || profile.revokedAt) return false;
      profile.revokedAt = new Date();
      return true;
    },
  };
  const server = createApp({ env: { STUDYOS_PASSWORD: configuredPassword }, store }).listen(
    0,
    '127.0.0.1',
  );
  t.after(() => server.close());
  await new Promise((resolve) => server.once('listening', resolve));
  const url = 'http://127.0.0.1:' + server.address().port + '/api/tracker';
  const request = (method, body, cookie, query = '') =>
    fetch(url + query, {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) },
    });
  const login = async (password, profileId) => {
    const response = await request('POST', { password, profileId });
    assert.equal(response.status, 200);
    const session = response.headers.get('set-cookie');
    assert.match(session, /HttpOnly/);
    assert.match(session, /SameSite=Strict/);
    return { ...(await response.json()), cookie: session.split(';')[0] };
  };
  return { request, login, profiles };
}

test('accepts a short configured password and requires a password to be set', async (t) => {
  const short = await setup(t, 'my-plan');
  assert.equal((await short.request('POST', { password: 'wrong' })).status, 401);
  const { cookie } = await short.login('my-plan');
  assert.match(cookie, /^studyos_session=v2\./);
  assert.equal((await short.request('GET', undefined, cookie)).status, 200);

  const missing = await setup(t, '');
  assert.equal((await missing.request('POST', { password: '' })).status, 503);
});

test('requires a session and refuses stale, cross-profile or invalid progress writes', async (t) => {
  const { request, login } = await setup(t);
  assert.equal((await request('GET')).status, 401);
  assert.equal((await request('POST', { password: 'wrong' })).status, 401);
  const { cookie, profileId } = await login(password);
  assert.equal(profileId, 'personal');
  const {
    state: firstState,
    revision,
    profile,
  } = await (await request('GET', undefined, cookie)).json();
  assert.deepEqual(
    { firstState, revision, isOwner: profile.isOwner },
    { firstState: null, revision: 0, isOwner: true },
  );
  assert.equal((await request('PUT', { state: {}, revision: 0, profileId }, cookie)).status, 400);
  const state = fresh('2026-12-06');
  const changes = { state, revision: 0, profileId };
  assert.equal((await request('PUT', { ...changes, profileId: 'wrong-profile' }, cookie)).status, 409);
  assert.equal((await request('PUT', changes, cookie)).status, 200);
  assert.equal((await request('PUT', changes, cookie)).status, 409);
  const saved = await (await request('GET', undefined, cookie)).json();
  assert.deepEqual(saved.state, state);
  assert.equal(saved.revision, 1);
  assert.equal((await request('DELETE', { profileId }, cookie)).status, 200);
});

test('previous owner sessions still open the existing personal plan', async (t) => {
  const { request, login } = await setup(t);
  const owner = await login(password);
  const state = fresh('2026-12-06');
  state.settings.title = 'Existing owner plan';
  const save = await request('PUT', { state, revision: 0, profileId: owner.profileId }, owner.cookie);
  assert.equal(save.status, 200);
  const payload = Math.floor(Date.now() / 1000 + 60) + '.' + randomUUID();
  const key = createHash('sha256').update(password).digest();
  const mac = createHmac('sha256', key)
    .update('studyos:' + payload)
    .digest('base64url');
  const response = await request('GET', undefined, 'studyos_session=' + payload + '.' + mac);
  assert.equal(response.status, 200);
  const existing = await response.json();
  assert.equal(existing.profile.id, 'personal');
  assert.equal(existing.state.settings.title, 'Existing owner plan');
});

test('invited friends have separate plans and opt-in projections without private fields', async (t) => {
  const { request, login, profiles } = await setup(t);
  const owner = await login(password);
  const invite = await request(
    'POST',
    { name: 'Asha', profileId: owner.profileId },
    owner.cookie,
    '?action=invite',
  );
  assert.equal(invite.status, 201);
  const { code } = await invite.json();
  assert.match(code, /^studyos_[A-Za-z0-9_-]{43}$/);
  const friend = await login(code);
  assert.notEqual(friend.profileId, owner.profileId);
  assert.notEqual(profiles.get(friend.profileId).codeHash, code);
  assert.equal((await request('POST', { password: code, profileId: owner.profileId })).status, 409);
  assert.equal(
    (
      await request(
        'POST',
        { name: 'Another', profileId: friend.profileId },
        friend.cookie,
        '?action=invite',
      )
    ).status,
    403,
  );
  const ownerState = fresh('2026-12-06');
  ownerState.settings.title = 'Owner-only plan title';
  const friendState = fresh('2026-12-06');
  friendState.settings.title = 'Private plan title';
  friendState.topics[0].status = 'Practiced';
  friendState.topics[1].status = 'Learning';
  friendState.topics[1].notes = 'Private evidence notes';
  friendState.topics[1].resource = 'Private resource name';
  friendState.settings.targets = [
    { id: 'dsa', title: 'DSA drills', minutes: 30, repeat: 'daily', startDate: addDays(today(), -1) },
    {
      id: 'python',
      title: 'Python drills',
      minutes: 45,
      repeat: 'weekdays',
      weekdays: [2, 4],
      startDate: addDays(today(), -7),
      endDate: addDays(today(), 30),
    },
  ];
  for (const [who, state] of [
    [owner, ownerState],
    [friend, friendState],
  ]) {
    assert.equal(
      (await request('PUT', { state, revision: 0, profileId: who.profileId }, who.cookie)).status,
      200,
    );
    const tracker = await (await request('GET', undefined, who.cookie)).json();
    assert.equal(tracker.state.settings.title, state.settings.title);
  }
  const detailQuery = '?action=friend&id=' + friend.profileId;
  assert.equal((await request('GET', undefined, owner.cookie, detailQuery)).status, 404);
  assert.equal((await request('GET', undefined, undefined, detailQuery)).status, 401);
  const change = { name: 'Asha', sharing: true };
  assert.equal(
    (await request('PUT', { ...change, profileId: owner.profileId }, friend.cookie, '?action=profile'))
      .status,
    409,
  );
  assert.equal(
    (await request('PUT', { ...change, profileId: friend.profileId }, friend.cookie, '?action=profile'))
      .status,
    200,
  );
  const directory = await (await request('GET', undefined, owner.cookie, '?action=friends')).json();
  assert.deepEqual(directory.friends, [{ id: friend.profileId, name: 'Asha' }]);
  assert.deepEqual(directory.invitations, [{ id: friend.profileId, name: 'Asha', sharing: true }]);
  const friendDirectory = await (
    await request('GET', undefined, friend.cookie, '?action=friends')
  ).json();
  assert.deepEqual(friendDirectory.invitations, []);
  assert.deepEqual(friendDirectory.friends, []);
  const summary = await (await request('GET', undefined, owner.cookie, detailQuery)).json();
  assert.equal(summary.completed, 1);
  assert.equal(summary.total, 144);
  const sharedTargets = summary.tasks.filter((task) => task.title === 'DSA drills');
  assert.deepEqual(sharedTargets, [
    { id: 'target:dsa', title: 'DSA drills', minutes: 30, repeat: 'daily', status: 'Carried over' },
  ]);
  assert.deepEqual(
    summary.tasks.find((task) => task.id === 'target:python'),
    {
      id: 'target:python',
      title: 'Python drills',
      minutes: 45,
      repeat: 'weekdays',
      weekdays: [2, 4],
      endDate: addDays(today(), 30),
      status: 'Carried over',
    },
  );
  assert(summary.tasks.some((task) => task.title === friendState.topics[1].title));
  assert(!JSON.stringify(summary).match(/Private|codeHash|logs/));
  assert.equal(
    (
      await request(
        'PUT',
        { ...change, sharing: false, profileId: friend.profileId },
        friend.cookie,
        '?action=profile',
      )
    ).status,
    200,
  );
  assert.equal((await request('GET', undefined, owner.cookie, detailQuery)).status, 404);
  assert.equal(
    (
      await request(
        'DELETE',
        { id: friend.profileId, profileId: owner.profileId },
        owner.cookie,
        '?action=invite',
      )
    ).status,
    200,
  );
  assert.equal((await request('GET', undefined, friend.cookie)).status, 401);
  assert.equal((await request('POST', { password: code })).status, 401);
});
