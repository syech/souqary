// FASE 0.5 — Auth staff: login per kasir (bukan akun bersama), role owner|kasir.
// Hash: scrypt (built-in, tanpa dep). Session: token acak di memori (cukup untuk skala 1 PC).
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import prisma from './db.mjs';

const sessions = new Map(); // token -> { staffId, username, role, exp }

export function hashPassword(plain, salt = randomBytes(16).toString('hex')) {
  const hash = scryptSync(plain, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(plain, stored) {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const check = scryptSync(plain, salt, 64).toString('hex');
  return timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(check, 'hex'));
}

export async function login(username, password) {
  const staff = await prisma.staff.findUnique({ where: { username } });
  if (!staff || !staff.active) throw new Error('username/password salah');
  if (!verifyPassword(password, staff.passwordHash)) throw new Error('username/password salah');

  await prisma.$transaction([
    prisma.auditLog.create({
      data: { staffId: staff.id, aksi: 'login', target: `staff:${staff.username}` },
    }),
    prisma.staff.update({ where: { id: staff.id }, data: { lastLoginAt: new Date() } }),
  ]);

  const token = randomBytes(32).toString('hex');
  sessions.set(token, { staffId: staff.id, username: staff.username, role: staff.role, exp: Date.now() + 8 * 3600_000 });
  return { token, staff: { id: staff.id, username: staff.username, nama: staff.nama, role: staff.role } };
}

export function getSession(token) {
  const s = sessions.get(token);
  if (!s) return null;
  if (Date.now() > s.exp) { sessions.delete(token); return null; }
  return s;
}

export function logout(token) {
  sessions.delete(token);
}

// buat staff baru (owner only) + audit
export async function createStaff({ actor, username, nama, password, role }) {
  if (actor?.role !== 'owner') throw new Error('hanya owner yang bisa membuat staff');
  const staff = await prisma.staff.create({
    data: { username, nama, role, passwordHash: hashPassword(password) },
  });
  await prisma.auditLog.create({
    data: { staffId: actor.id, aksi: 'create_staff', target: `staff:${username}`, detail: { role } },
  });
  return staff;
}
