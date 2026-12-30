import { login, logout } from '../auth.mjs';

export function registerAuth(app, authRequired) {
  app.post('/api/login', async (req, res) => {
    try {
      const { username, password } = req.body || {};
      const r = await login(username, password);
      res.cookie('token', r.token, { httpOnly: true, maxAge: 8 * 3600_000 });
      res.json({ staff: r.staff });
    } catch (e) {
      res.status(401).json({ error: e.message });
    }
  });
  app.post('/api/logout', (req, res) => {
    logout(req.cookies?.token);
    res.json({ ok: true });
  });
  app.get('/api/me', authRequired, (req, res) => res.json({ staff: req.staff }));
}
