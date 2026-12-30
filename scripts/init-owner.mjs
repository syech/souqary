import 'dotenv/config'
import db from '../lib/db.mjs'
import { hashPassword } from '../lib/auth.mjs'
const password = process.env.INITIAL_OWNER_PASSWORD
if (!password || password.trim().length < 16) throw Error('Isi INITIAL_OWNER_PASSWORD minimal 16 karakter.')
try {
  await db.$transaction(async tx => {
    if (await tx.staff.count()) throw Error('Akun sudah ada. Inisialisasi dibatalkan.')
    await tx.staff.create({data:{username:'owner',nama:'Owner',role:'owner',passwordHash:hashPassword(password)}})
  }, {isolationLevel:'Serializable'})
  console.log('Akun owner dibuat. Hapus INITIAL_OWNER_PASSWORD dari .env.')
} finally { await db.$disconnect() }
