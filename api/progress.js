'use strict';
// GET /api/progress -> { name, progress }
// PUT /api/progress { progress } -> { name, progress }  (сервер сливает присланное с сохранённым)
const L = require('./_lib.js');

module.exports = async (req, res) => {
  try {
    const auth = L.authFromReq(req);
    if (!auth) return L.send(res, 401, { error: 'unauthorized' });
    if (req.method === 'GET') {
      const cur = await L.readUser(auth.k);
      if (!cur) return L.send(res, 401, { error: 'unauthorized' });
      return L.send(res, 200, { name: cur.doc.name, progress: L.P.normalize(cur.doc.progress) });
    }
    if (req.method === 'PUT' || req.method === 'POST') {
      const body = await L.readBody(req);
      const incoming = L.P.normalize(body.progress);
      const doc = await L.updateUser(auth.k, (d) => { d.progress = L.P.merge(d.progress, incoming); return d; });
      if (!doc) return L.send(res, 401, { error: 'unauthorized' });
      return L.send(res, 200, { name: doc.name, progress: doc.progress });
    }
    return L.send(res, 405, { error: 'method' });
  } catch (e) {
    console.error('progress error', e && e.message);
    return L.send(res, 500, { error: 'server' });
  }
};
