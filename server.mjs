import {fileURLToPath} from 'node:url'
import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import { getSession } from './lib/auth.mjs';
import { installStore } from './lib/store-v2.mjs';
import {operations,installStorage} from './lib/operations.mjs'
import {installInsights} from './lib/store-insights.mjs'
import {desk} from './lib/wa-desk.mjs'
import { registerAuth } from './lib/routes/auth.mjs';
import { registerCatalog } from './lib/routes/catalog.mjs';
import { registerUnits } from './lib/routes/units.mjs';
import { registerPrinter } from './lib/routes/printer.mjs';
import { registerOrders } from './lib/routes/orders.mjs';
import { registerInventory } from './lib/routes/inventory.mjs';
import { registerFunding } from './lib/routes/funding.mjs';
import { registerCustomers } from './lib/routes/customers.mjs';
import { registerStaff } from './lib/routes/staff.mjs';
import { registerLedger } from './lib/routes/ledger.mjs';
import { registerAccounts } from './lib/routes/accounts.mjs';
import { registerReceivables } from './lib/routes/receivables.mjs';
import { registerPurchaseOrders } from './lib/routes/purchaseOrders.mjs';
import { registerInvoices } from './lib/routes/invoices.mjs';
import { registerSettings } from './lib/routes/settings.mjs';
import { registerReports } from './lib/routes/reports.mjs';
import { registerOutreach } from './lib/routes/outreach.mjs';
import { registerProspects } from './lib/routes/prospects.mjs';
import { registerInstagram } from './lib/routes/instagram.mjs';

const app = express();
if(process.env.SOUQARY_DESKTOP_KEY) app.use((req,res,next)=>{
  if (req.headers['x-souqary-desktop']!==process.env.SOUQARY_DESKTOP_KEY) return res.sendStatus(403)
  next()
})
app.use(express.json());
app.use(cookieParser());

const PORT = Number(process.env.PORT || 3000);

function authRequired(req, res, next) {
  const s = getSession(req.cookies?.token);
  if (!s) return res.status(401).json({ error: 'belum login' });
  req.staff = { id: s.staffId, username: s.username, role: s.role };
  next();
}
function ownerOnly(req, res, next) {
  // defensive: tanpa authRequired di depan, req.staff belum ada → 401 (bukan 500 crash)
  if (!req.staff) return res.status(401).json({ error: 'belum login' });
  if (req.staff.role !== 'owner') return res.status(403).json({ error: 'owner only' });
  next();
}


await installStorage()
installInsights(app,authRequired,ownerOnly)
desk(app,authRequired,ownerOnly)
operations(app,authRequired,ownerOnly)
installStore(app,authRequired,ownerOnly);

registerAuth(app, authRequired);
registerCatalog(app, authRequired, ownerOnly);
registerUnits(app, authRequired, ownerOnly);
registerPrinter(app, authRequired, ownerOnly);
registerOrders(app, authRequired, ownerOnly);
registerInventory(app, authRequired, ownerOnly);
registerFunding(app, authRequired, ownerOnly);
registerCustomers(app, authRequired);
registerStaff(app, authRequired, ownerOnly);
registerLedger(app, authRequired, ownerOnly);
registerAccounts(app, authRequired, ownerOnly);
registerReceivables(app, authRequired, ownerOnly);
registerPurchaseOrders(app, authRequired, ownerOnly);
registerInvoices(app, authRequired, ownerOnly);
registerSettings(app, authRequired, ownerOnly);
registerReports(app, authRequired, ownerOnly);
await registerOutreach(app, authRequired, ownerOnly);
await registerProspects(app, authRequired, ownerOnly);
await registerInstagram(app, authRequired, ownerOnly);

app.use(express.static(fileURLToPath(new URL('./public',import.meta.url))));

app.listen(PORT, process.env.POS_BIND_ADDRESS || undefined, () => {
  console.log(`[pos] web kasir jalan di http://localhost:${PORT}`);
});
