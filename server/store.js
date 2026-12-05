import { randomBytes } from 'node:crypto';
import { MongoClient } from 'mongodb';

export const ownerId = 'personal';

export function mongoStore(env) {
  let connection;
  let signingKey;

  async function collection(name) {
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
    return (await connection).db(env.MONGODB_DB || 'studyos').collection(name);
  }

  async function loadSessionKey() {
    const settings = await collection('app_settings');
    const filter = { _id: 'session_signing' };
    const options = { upsert: true, returnDocument: 'after' };
    try {
      const record = await settings.findOneAndUpdate(
        filter,
        { $setOnInsert: { key: randomBytes(32).toString('base64url') } },
        options,
      );
      return record.key;
    } catch (error) {
      if (error.code !== 11000) throw error;
      return (await settings.findOne(filter)).key;
    }
  }

  return {
    sessionKey() {
      signingKey ||= loadSessionKey().catch((error) => {
        signingKey = undefined;
        throw error;
      });
      return signingKey;
    },
    async read(id) {
      return (await collection('trackers')).findOne({ _id: id }, { projection: { _id: 0 } });
    },
    async write(id, state, expectedRevision) {
      const trackers = await collection('trackers');
      if (expectedRevision === 0) {
        try {
          await trackers.insertOne({ _id: id, state, revision: 1 });
          return true;
        } catch (error) {
          if (error.code === 11000) return false;
          throw error;
        }
      }
      const result = await trackers.updateOne(
        { _id: id, revision: expectedRevision },
        { $set: { state }, $inc: { revision: 1 } },
      );
      return result.matchedCount === 1;
    },
    async profile(id) {
      return (await collection('profiles')).findOne({ _id: id });
    },
    async profileByCode(codeHash) {
      return (await collection('profiles')).findOne({ codeHash, revokedAt: null });
    },
    async listProfiles() {
      return (await collection('profiles'))
        .find({ revokedAt: null }, { projection: { id: 1, name: 1, sharing: 1, _id: 0 } })
        .sort({ name: 1, id: 1 })
        .toArray();
    },
    async createProfile(profile) {
      await (await collection('profiles')).insertOne({ _id: profile.id, ...profile });
    },
    async updateProfile(id, details) {
      return (await collection('profiles')).findOneAndUpdate(
        { _id: id, revokedAt: null },
        { $set: { id, ...details } },
        { returnDocument: 'after', upsert: id === ownerId },
      );
    },
    async revokeProfile(id) {
      const result = await (
        await collection('profiles')
      ).updateOne(
        { _id: id, revokedAt: null },
        { $set: { revokedAt: new Date() }, $unset: { codeHash: 1 } },
      );
      return result.modifiedCount === 1;
    },
  };
}
