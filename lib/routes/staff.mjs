import { createStaff } from '../auth.mjs';

export function registerStaff(app, authRequired, ownerOnly) {
  // ---- STAFF (owner only) ----
  app.post('/api/staff', authRequired, ownerOnly, async (req, res) => {
    try {
      const s = await createStaff({ actor: req.staff, ...req.body });
      res.status(201).json({ id: s.id, username: s.username, role: s.role });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
}
