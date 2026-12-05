import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import express from 'express';
import { MongoClient } from 'mongodb';
import { importProgress } from '../src/model.js';

const cookieName = 'studyos_session';
const sessionSeconds = 7 * 24 * 60 * 60;
const hash = (value) => createHash('sha256').update(value).digest();

function mongoStore(env) {
  let connection;
  async function collection() {
    if (!env.MONGODB_URI) throw Error('MONGODB_URI is missing.');
    if (!connection) {
      const client = new MongoClient(env.MONGODB_URI, {
        maxPoolSize: 5,
        serverSelectionTimeoutMS: 5000,
      });
      connection = client.connect().catch(async (error) => {
        connection = undefined;
        await client.close().catch(() => {});
        throw error;
      });
    }
    return (await connection).db(env.MONGODB_DB || 'studyos').collection('trackers');
  }
  return {
    async read() {
      return (await collection()).findOne({ _id: 'personal' }, { projection: { _id: 0 } });
    },
    async write(state, expectedRevision) {
      const trackers = await collection();
      if (expectedRevision === 0) {
        try {
          await trackers.insertOne({ _id: 'personal', state, revision: 1 });
          return true;
        } catch (error) {
          if (error.code === 11000) return false;
          throw error;
        }
      }
      const result = await trackers.updateOne(
        { _id: 'personal', revision: expectedRevision },
        { $set: { state }, $inc: { revision: 1 } },
      );
      return result.matchedCount === 1;
    },
  };
}

export function createApp({ env = process.env, store = mongoStore(env) } = {}) {
  const app = express();
  const api = express.Router();
  app.disable('x-powered-by');
  app.use('/api/tracker', api);

  const secret = env.STUDYOS_PASSWORD || '';
  const key = hash(secret);
  const expiresAt = () => Math.floor(Date.now() / 1000) + sessionSeconds;
  const signature = (payload) =>
    createHmac('sha256', key)
      .update('studyos:' + payload)
      .digest('base64url');
  const cookieOptions = {
    httpOnly: true,
    sameSite: 'strict',
    secure: !!env.VERCEL,
    path: '/api/tracker',
  };
  function authenticated(req) {
    const token = req.headers.cookie
      ?.split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(cookieName + '='))
      ?.slice(cookieName.length + 1);
    if (!token || !/^\d{10}\.[0-9a-f-]{36}\.[\w-]{43}$/.test(token)) return false;
    const [expiry, nonce, mac] = token.split('.');
    return (
      Number(expiry) >= Math.floor(Date.now() / 1000) &&
      timingSafeEqual(Buffer.from(mac), Buffer.from(signature(expiry + '.' + nonce)))
    );
  }

  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (secret.length < 24)
      return res.status(503).json({ error: 'Configure STUDYOS_PASSWORD with at least 24 characters.' });
    if (
      ['POST', 'PUT', 'DELETE'].includes(req.method) &&
      (!req.is('application/json') || req.get('sec-fetch-site') === 'cross-site')
    ) {
      return res.status(415).json({ error: 'This request must come from StudyOS as JSON.' });
    }
    next();
  });
  api.use(express.json({ limit: '3mb' }));

  api.post('/', (req, res) => {
    const password = req.body?.password;
    if (typeof password !== 'string' || !timingSafeEqual(hash(password), key)) {
      return res.status(401).json({ error: 'Incorrect password.' });
    }
    const payload = expiresAt() + '.' + randomUUID();
    res.cookie(cookieName, payload + '.' + signature(payload), {
      ...cookieOptions,
      maxAge: sessionSeconds * 1000,
    });
    res.status(200).json({ ok: true });
  });

  api.use((req, res, next) => {
    if (!authenticated(req)) return res.status(401).json({ error: 'Sign in to access the tracker.' });
    next();
  });

  api.get('/', async (req, res) => {
    const tracker = await store.read();
    res.json(tracker || { state: null, revision: 0 });
  });

  api.put('/', async (req, res) => {
    const { state, revision } = req.body || {};
    if (!Number.isSafeInteger(revision) || revision < 0) {
      return res.status(400).json({ error: 'A valid revision is required.' });
    }
    let clean;
    try {
      clean = importProgress(state);
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }
    if (!(await store.write(clean, revision))) {
      return res
        .status(409)
        .json({
          error:
            'The saved plan changed elsewhere. Download this version before reloading the latest plan.',
        });
    }
    res.json({ revision: revision + 1 });
  });

  api.delete('/', (req, res) => {
    res.clearCookie(cookieName, cookieOptions);
    res.json({ ok: true });
  });

  api.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.status === 413)
      return res.status(413).json({ error: 'Progress exceeds the 3 MB storage limit.' });
    if (error.status === 400) return res.status(400).json({ error: 'Invalid request JSON.' });
    console.error('StudyOS API request failed:', error.name);
    res
      .status(503)
      .json({
        error:
          'Could not reach the progress database. Check the MongoDB configuration and network access.',
      });
  });
  return app;
}
