'use strict';
// POST /api/auth  { action: 'signup' | 'login', name, password, progress? } -> { token, name, progress }
const L = require('./_lib.js');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return L.send(res, 405, { error: 'method' });
  try {
    const body = await L.readBody(req);
    const action = body.action;
    const name = L.normName(body.name);
    const password = typeof body.password === 'string' ? body.password : '';
    if (!L.validName(name)) return L.send(res, 400, { error: 'bad_name' });
    if (password.length < 6 || password.length > 128) return L.send(res, 400, { error: 'bad_password' });
    const key = L.userKey(name);
    const local = L.P.normalize(body.progress);

    if (action === 'signup') {
      const existing = await L.readUser(key);
      if (existing) return L.send(res, 409, { error: 'name_taken' });
      const doc = { v: 1, name, password: await L.hashPassword(password), progress: local, createdAt: Date.now(), failed: 0, lockUntil: 0 };
      try { await L.createUser(key, doc); }
      catch (e) { return L.send(res, 409, { error: 'name_taken' }); }
      return L.send(res, 200, { token: L.signToken(key, name), name, progress: doc.progress });
    }

    if (action === 'login') {
      const cur = await L.readUser(key);
      if (!cur) { await L.hashPassword(password); return L.send(res, 401, { error: 'wrong_credentials' }); }
      if (cur.doc.lockUntil && cur.doc.lockUntil > Date.now()) return L.send(res, 429, { error: 'locked', retryAfter: Math.ceil((cur.doc.lockUntil - Date.now()) / 1000) });
      const ok = await L.checkPassword(password, cur.doc.password);
      if (!ok) {
        await L.updateUser(key, (d) => {
          d.failed = (d.failed || 0) + 1;
          if (d.failed >= L.MAX_FAILED) { d.failed = 0; d.lockUntil = Date.now() + L.LOCK_MS; }
          return d;
        });
        return L.send(res, 401, { error: 'wrong_credentials' });
      }
      const doc = await L.updateUser(key, (d) => {
        d.failed = 0; d.lockUntil = 0;
        d.progress = L.P.merge(d.progress, local);
        return d;
      });
      return L.send(res, 200, { token: L.signToken(key, doc.name), name: doc.name, progress: doc.progress });
    }
    return L.send(res, 400, { error: 'bad_action' });
  } catch (e) {
    console.error('auth error', e && e.message);
    return L.send(res, 500, { error: 'server' });
  }
};
