export const supportsFileLink = () =>
  typeof window.showOpenFilePicker === 'function' && typeof window.showSaveFilePicker === 'function';

const types = [{ description: 'StudyOS progress JSON', accept: { 'application/json': ['.json'] } }];

async function withBackupStore(mode, operation) {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('studyos-backups', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('files');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction('files', mode);
      const request = operation(transaction.objectStore('files'));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
      transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

const backupKey = (profileId) => (profileId === 'personal' ? 'progress' : 'progress:' + profileId);

export const restoreLink = (profileId) =>
  withBackupStore('readonly', (store) => store.get(backupKey(profileId))).catch(() => null);
export const rememberLink = (handle, profileId) =>
  withBackupStore('readwrite', (store) => store.put(handle, backupKey(profileId))).catch(() => {});
export const openBackup = async () => (await window.showOpenFilePicker({ types }))[0];
export const createBackup = () =>
  window.showSaveFilePicker({ suggestedName: 'StudyOS-progress.json', types });

export async function checkPermission(handle, mode) {
  const options = { mode };
  if (
    (await handle.queryPermission(options)) !== 'granted' &&
    (await handle.requestPermission(options)) !== 'granted'
  ) {
    throw Error('Allow file access to use this backup.');
  }
}

export async function writeBackup(handle, contents) {
  await checkPermission(handle, 'readwrite');
  const writer = await handle.createWritable();
  try {
    await writer.write(contents);
    await writer.close();
  } catch (error) {
    await writer.abort().catch(() => {});
    throw error;
  }
}
