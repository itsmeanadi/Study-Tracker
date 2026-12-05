import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import express from 'express';
import { importProgress } from '../src/model.js';
import { codeDigest, codeFormat, friendActions, publicProfile } from './friends.js';
import { mongoStore, ownerId } from './store.js';

const cookieName = 'studyos_session';
const sessionSeconds = 7 * 24 * 60 * 60;
const hash = (value) => createHash('sha256').update(value).digest();
const now = () => Math.floor(Date.now() / 1000);
const profileChanged =
  'The active profile changed. Sign in to the original profile or reload your tracker.';

function sessions(secret, secure, store) {
  const passwordHash = hash(secret);
  const signature = async (payload) =>
    createHmac('sha256', await store.sessionKey())
      .update('studyos:v2:')
      .update(passwordHash)
      .update(payload)
      .digest('base64url');
  const legacySignature = (payload) =>
    createHmac('sha256', passwordHash)
      .update('studyos:' + payload)
      .digest('base64url');
  const options = { httpOnly: true, sameSite: 'strict', secure, path: '/api/tracker' };

  return {
    options,
    async validatePassword(password) {
      if (typeof password !== 'string') return null;
      if (timingSafeEqual(hash(password), passwordHash)) return ownerId;
      if (!codeFormat.test(password)) return null;
      const profile = await store.profileByCode(codeDigest(password));
      return profile?.id ?? null;
    },
    async set(res, id) {
      const payload = [now() + sessionSeconds, id, randomUUID()].join('.');
      res.cookie(cookieName, 'v2.' + payload + '.' + (await signature(payload)), {
        ...options,
        maxAge: sessionSeconds * 1000,
      });
    },
    async read(req) {
      const token = req.headers.cookie
        ?.split(';')
        .map((part) => part.trim())
        .find((part) => part.startsWith(cookieName + '='))
        ?.slice(cookieName.length + 1);
      if (!token) return null;
      const modern = token.startsWith('v2.');
      const signed = modern ? token.slice(3) : token;
      // Earlier versions only issued cookies for passwords at least 24 characters long.
      if (
        (!modern && secret.length < 24) ||
        !/^\d{10}\.(?:(?:personal|[0-9a-f-]{36})\.)?[0-9a-f-]{36}\.[\w-]{43}$/.test(signed)
      )
        return null;
      const parts = signed.split('.');
      const mac = parts.pop();
      if (Number(parts[0]) < now()) return null;
      const payload = parts.join('.');
      const expected = modern ? await signature(payload) : legacySignature(payload);
      if (!timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
      const id = parts.length === 3 ? parts[1] : ownerId;
      const details = await store.profile(id);
      if (id !== ownerId && (!details || details.revokedAt)) return null;
      return publicProfile(id, details);
    },
  };
}

export function createApp({ env = process.env, store = mongoStore(env) } = {}) {
  const app = express();
  const api = express.Router();
  app.disable('x-powered-by');
  app.use('/api/tracker', api);

  const secret = env.STUDYOS_PASSWORD || '';
  const session = sessions(secret, !!env.VERCEL, store);
  const actions = friendActions(store);

  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!secret.trim()) {
      return res
        .status(503)
        .json({ error: 'Set STUDYOS_PASSWORD to the password you want to sign in with.' });
    }
    if (
      ['POST', 'PUT', 'DELETE'].includes(req.method) &&
      (!req.is('application/json') || req.get('sec-fetch-site') === 'cross-site')
    ) {
      return res.status(415).json({ error: 'This request must come from StudyOS as JSON.' });
    }
    next();
  });
  api.use(express.json({ limit: '3mb' }));

  api.post('/', async (req, res, next) => {
    if (req.query.action !== undefined) return next();
    const id = await session.validatePassword(req.body?.password);
    if (!id) return res.status(401).json({ error: 'Incorrect password or invite code.' });
    if (req.body.profileId !== undefined && req.body.profileId !== id) {
      return res.status(409).json({ error: profileChanged });
    }
    await session.set(res, id);
    res.json({ ok: true, profileId: id });
  });

  api.use(async (req, res, next) => {
    const profile = await session.read(req);
    if (!profile) return res.status(401).json({ error: 'Sign in to access the tracker.' });
    req.profile = profile;
    next();
  });

  api.all('/', async (req, res, next) => {
    const action = req.query.action;
    if (action === undefined) return next();
    const route = req.method + ' ' + action;
    if (typeof action !== 'string' || !Object.hasOwn(actions, route)) {
      return res.status(404).json({ error: 'This tracker action is unavailable.' });
    }
    if (req.method !== 'GET' && req.body?.profileId !== req.profile.id) {
      return res.status(409).json({ error: profileChanged });
    }
    return actions[route](req, res);
  });

  api.get('/', async (req, res) => {
    const tracker = await store.read(req.profile.id);
    res.json({ state: tracker?.state ?? null, revision: tracker?.revision ?? 0, profile: req.profile });
  });

  api.put('/', async (req, res) => {
    const { state, revision, profileId } = req.body || {};
    if (profileId !== req.profile.id) return res.status(409).json({ error: profileChanged });
    if (!Number.isSafeInteger(revision) || revision < 0) {
      return res.status(400).json({ error: 'A valid revision is required.' });
    }
    let clean;
    try {
      clean = importProgress(state);
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }
    if (!(await store.write(req.profile.id, clean, revision))) {
      return res.status(409).json({
        error:
          'The saved plan changed elsewhere. Download this version before reloading the latest plan.',
      });
    }
    res.json({ revision: revision + 1 });
  });

  api.delete('/', (req, res) => {
    if (req.body?.profileId !== undefined && req.body.profileId !== req.profile.id) {
      return res.status(409).json({ error: profileChanged });
    }
    res.clearCookie(cookieName, session.options);
    res.json({ ok: true });
  });

  api.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.status === 413)
      return res.status(413).json({ error: 'Progress exceeds the 3 MB storage limit.' });
    if (error.status === 400) return res.status(400).json({ error: 'Invalid request JSON.' });
    console.error('StudyOS API request failed:', error.name);
    res.status(503).json({
      error:
        'Could not reach the progress database. Check the MongoDB configuration and network access.',
    });
  });
  return app;
}
