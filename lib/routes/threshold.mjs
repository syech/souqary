import prisma from '../db.mjs'

export async function dbAmbang(key, def) {
  const s = await prisma.setting.findUnique({ where: { key } });
  return s ? Number(s.value) : Number(process.env[key]) || def;
}
