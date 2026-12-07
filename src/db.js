// IndexedDB storage: accounts (with salted PBKDF2 password hashes) and one save per account.
// Everything stays in this browser. There is no server.

const DB_NAME = 'spacestar';
const DB_VERSION = 1;
let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) { reject(new Error('IndexedDB is not available in this browser.')); return; }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('accounts')) db.createObjectStore('accounts', { keyPath: 'username' });
      if (!db.objectStoreNames.contains('saves')) db.createObjectStore('saves', { keyPath: 'username' });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function tx(store, mode, fn) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    let result;
    const r = fn(s);
    if (r && 'onsuccess' in r) r.onsuccess = () => { result = r.result; };
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

const get = (store, key) => tx(store, 'readonly', (s) => s.get(key));
const put = (store, value) => tx(store, 'readwrite', (s) => s.put(value));
const del = (store, key) => tx(store, 'readwrite', (s) => s.delete(key));
const all = (store) => tx(store, 'readonly', (s) => s.getAll());

function toHex(buf) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function hashPassword(password, saltHex) {
  const enc = new TextEncoder();
  const salt = saltHex ? new Uint8Array(saltHex.match(/.{2}/g).map((h) => parseInt(h, 16))) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 120000, hash: 'SHA-256' }, key, 256);
  return { salt: toHex(salt), hash: toHex(bits) };
}

function cleanName(name) {
  return String(name || '').trim().slice(0, 20);
}

export const GUEST = 'Guest';

export async function createAccount(username, password) {
  const name = cleanName(username);
  if (!/^[A-Za-z0-9_\- ]{3,20}$/.test(name)) throw new Error('Name must be 3–20 letters, numbers, spaces, - or _.');
  if (name.toLowerCase() === GUEST.toLowerCase()) throw new Error('That name is reserved.');
  if (String(password).length < 4) throw new Error('Password must be at least 4 characters.');
  const existing = await get('accounts', name.toLowerCase());
  if (existing) throw new Error('That commander name is already taken on this device.');
  const { salt, hash } = await hashPassword(password);
  await put('accounts', { username: name.toLowerCase(), display: name, salt, hash, created: Date.now() });
  await setSession(name.toLowerCase());
  return { username: name.toLowerCase(), display: name };
}

export async function login(username, password) {
  const name = cleanName(username).toLowerCase();
  const acc = await get('accounts', name);
  if (!acc) throw new Error('No commander with that name on this device.');
  const { hash } = await hashPassword(password, acc.salt);
  if (hash !== acc.hash) throw new Error('Wrong password.');
  await setSession(name);
  return { username: acc.username, display: acc.display };
}

export async function guest() {
  await setSession('guest');
  return { username: 'guest', display: GUEST };
}

export async function listAccounts() {
  const list = await all('accounts');
  return list.map((a) => ({ username: a.username, display: a.display }));
}

export async function deleteAccount(username) {
  await del('accounts', username);
  await del('saves', username);
}

export async function setSession(username) {
  await put('meta', { key: 'session', username });
}

export async function getSession() {
  const s = await get('meta', 'session');
  if (!s || !s.username) return null;
  if (s.username === 'guest') return { username: 'guest', display: GUEST };
  const acc = await get('accounts', s.username);
  return acc ? { username: acc.username, display: acc.display } : null;
}

export async function logout() {
  await del('meta', 'session');
}

export async function loadSave(username) {
  const s = await get('saves', username);
  return s ? s.data : null;
}

export async function writeSave(username, data) {
  await put('saves', { username, data, savedAt: Date.now() });
}

export async function deleteSave(username) {
  await del('saves', username);
}

export async function getSetting(key, fallback) {
  try {
    const s = await get('meta', 'setting:' + key);
    return s ? s.value : fallback;
  } catch {
    return fallback;
  }
}

export async function setSetting(key, value) {
  try { await put('meta', { key: 'setting:' + key, value }); } catch { /* ignore */ }
}
