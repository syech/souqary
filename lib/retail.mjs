// Calendar dates in the shop's reporting zone. Expiry remains valid through that day.
const zone = process.env.REPORT_TZ || 'Asia/Jakarta';
const local = new Intl.DateTimeFormat('sv-SE', {
  timeZone: zone, year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', hourCycle:'h23'
});
export function shopDay(now = new Date()) { return local.format(now).slice(0,10); }
export function expiryDate(value) {
  if (!value) return null;
  const d = new Date(value);
  if (!Number.isFinite(+d) || d.toISOString().slice(0,10) !== value) throw new Error('Tanggal EXP tidak valid');
  return d;
}
export function stockInfo({batches, ...p}, today) {
  const dated = batches.filter(b=>b.qty>0&&b.kadaluwarsa).map(b=>({...b, date:b.kadaluwarsa.toISOString().slice(0,10)}));
  const expired = dated.filter(b=>b.date<today).reduce((n,b)=>n+b.qty,0);
  const next = dated.map(b=>b.date).filter(d=>d>=today).sort()[0];
  return {...p, batches, expired, next, sellable:Math.max(0,p.stok-expired), today};
}
export function payment(total, mode, amount, customer) {
  if (mode === 'lunas') {
    if (amount != null && amount < total) throw new Error('Pembayaran kurang. Pilih DP atau utang.');
    return {paid:total, outstanding:0};
  }
  if (!customer?.nama || !customer.noWa) throw new Error('Nama pelanggan dan nomor WA wajib untuk piutang');
  if (mode==='utang' && amount===0 && total>0 || mode==='dp' && amount>0 && amount<total && Number.isInteger(amount)) {
    return {paid:amount,outstanding:total-amount};
  }
  throw new Error('DP harus lebih dari nol dan kurang dari total, atau pilih utang tanpa DP');
}

export function trend(period, orders, now=new Date()) {
  const clock = d => new Date(local.format(d).replace(' ','T')+':00:00Z');
  const end = clock(now);
  const buckets = Array.from({length:7},(_,i)=>{
    const d=new Date(end);
    if(period==='hour') d.setUTCHours(d.getUTCHours()+i-6);
    else {
      d.setUTCHours(0);
      if(period==='month') { d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth()+i-6); }
      else d.setUTCDate(d.getUTCDate()+(period==='week'?7*(i-6)-(d.getUTCDay()+6)%7:i-6));
    }
    const label=period==='hour'?d.toISOString().slice(11,13)+'.00':period==='month'?d.toLocaleString('id-ID',{timeZone:'UTC',month:'short'}):d.getUTCDate()+'/'+(d.getUTCMonth()+1);
    return {start:+d,label,total:0};
  });
  for(const o of orders){
    const t=+clock(o.tanggal);
    const bucket=buckets.findLast(b=>b.start<=t);
    if(bucket) bucket.total+=o.total;
  }
  return buckets;
}
