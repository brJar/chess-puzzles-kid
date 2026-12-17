'use strict';
// Общий код серверных функций: хранилище (Vercel Blob, private), пароли (scrypt), сессии (HMAC-токен).
const crypto = require('crypto');
const { get, put } = require('@vercel/blob');
const P = require('../progress-merge.js');

const TOKEN_DAYS = 180;
const MAX_FAILED = 8;
const LOCK_MS = 5 * 60 * 1000;

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error('SESSION_SECRET is not configured');
  return s;
}

function normName(name) {
  return String(name || '').normalize('NFC').trim().replace(/\s+/g, ' ');
}
function validName(name) {
  return /^[0-9A-Za-zА-Яа-яЁё _.-]{2,24}$/.test(name);
}
function userKey(name) {
  return crypto.createHash('sha256').update(normName(name).toLowerCase()).digest('hex');
}
const userPath = (key) => 'users/' + key + '.json';

function scrypt(password, salt) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(String(password), salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (err, key) => err ? reject(err) : resolve(key));
  });
}
async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt);
  return { alg: 'scrypt-16384-8-1', salt: salt.toString('base64'), hash: key.toString('base64') };
}
async function checkPassword(password, rec) {
  if (!rec || !rec.salt || !rec.hash) return false;
  const key = await scrypt(password, Buffer.from(rec.salt, 'base64'));
  const want = Buffer.from(rec.hash, 'base64');
  return want.length === key.length && crypto.timingSafeEqual(want, key);
}

const b64u = (buf) => Buffer.from(buf).toString('base64url');
function signToken(key, name) {
  const now = Math.floor(Date.now() / 1000);
  const body = b64u(JSON.stringify({ k: key, n: name, iat: now, exp: now + TOKEN_DAYS * 86400 }));
  const sig = b64u(crypto.createHmac('sha256', secret()).update(body).digest());
  return body + '.' + sig;
}
function verifyToken(token) {
  if (typeof token !== 'string' || token.length > 2048) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const want = crypto.createHmac('sha256', secret()).update(body).digest();
  const got = Buffer.from(sig, 'base64url');
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null;
  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!data.k || !data.exp || data.exp < Date.now() / 1000) return null;
    return data;
  } catch (e) { return null; }
}
function authFromReq(req) {
  const h = req.headers['authorization'] || '';
  const m = /^Bearer\s+(.+)$/.exec(h);
  return m ? verifyToken(m[1]) : null;
}

async function readUser(key) {
  const r = await get(userPath(key), { access: 'private', useCache: false });
  if (!r || r.statusCode !== 200 || !r.stream) return null;
  const text = await new Response(r.stream).text();
  return { doc: JSON.parse(text), etag: r.blob.etag };
}
async function createUser(key, doc) {
  // allowOverwrite: false — если имя уже занято, Blob вернёт ошибку
  return put(userPath(key), JSON.stringify(doc), {
    access: 'private', addRandomSuffix: false, allowOverwrite: false, contentType: 'application/json', cacheControlMaxAge: 60
  });
}
async function writeUser(key, doc, etag) {
  return put(userPath(key), JSON.stringify(doc), {
    access: 'private', addRandomSuffix: false, allowOverwrite: true, ifMatch: etag, contentType: 'application/json', cacheControlMaxAge: 60
  });
}
// Обновление с оптимистичной блокировкой (ETag): fn(doc) -> новый doc
async function updateUser(key, fn) {
  for (let i = 0; i < 4; i++) {
    const cur = await readUser(key);
    if (!cur) return null;
    const next = fn(cur.doc);
    try { await writeUser(key, next, cur.etag); return next; }
    catch (e) { if (i === 3) throw e; await new Promise(r => setTimeout(r, 60 * (i + 1))); }
  }
}

function send(res, status, obj) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(obj));
}
async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch (e) { return {}; } }
  let data = '';
  for await (const chunk of req) { data += chunk; if (data.length > 256 * 1024) break; }
  try { return JSON.parse(data || '{}'); } catch (e) { return {}; }
}

module.exports = { P, normName, validName, userKey, hashPassword, checkPassword, signToken, verifyToken, authFromReq,
  readUser, createUser, updateUser, send, readBody, MAX_FAILED, LOCK_MS };
