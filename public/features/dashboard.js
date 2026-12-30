'use strict';

/* ============================================================
   RINGKASAN — angka hari + antrean pending (endpoint existing saja)
   ============================================================ */
async function loadRingkasan() {
  const wrap = $('#kpiWrap');
  wrap.innerHTML = '<div class="kpis"><div class="kpi"><span class="label">Memuat…</span></div></div>';
  const note = $('#ringkasanNote');

  const jobs = [
    j('/api/outreach?status=pending'),
    j('/api/ig/content?status=pending'),
    j('/api/ig/inbox?status=pending'),
  ];
  if (isOwner()) jobs.push(j('/api/reports?periode=day&n=1'), j('/api/rekonsiliasi'), j('/api/products'));
  const [ro, rc, ri, rep, rk, rp] = await Promise.all(jobs);

  let cards = '';
  // KPI keuangan — owner only
  if (isOwner()) {
    if (rep?.ok) {
      const s = rep.data.ringkasan;
      cards +=
        '<div class="kpi accent"><span class="label">Omzet hari</span><div class="value">' + money(s.omzet) +
        '</div><div class="note">net ' + money(s.net) + ' · keluar ' + money(s.pengeluaran) + '</div></div>' +
        '<div class="kpi"><span class="label">Order hari</span><div class="value">' + s.jumlahOrder +
        '</div><div class="note">selesai ' + s.jumlahOrderSelesai + ' · batal ' + s.jumlahOrderDibatalkan + '</div></div>';
    } else {
      // jangan tunjukkan "owner only" untuk owner — katakan gagal + tawarkan muat ulang
      cards += '<div class="kpi"><span class="label">Omzet hari</span><div class="value muted">—</div>' +
        '<div class="note">laporan gagal dimuat (' + esc(rep?.data?.error || 'HTTP ' + (rep?.status ?? 'gagal')) +
        ') — <a href="#" style="color:var(--blue);text-decoration:underline;font-weight:600" onclick="loadRingkasan();return false">muat ulang</a></div></div>';
    }
    if (rk?.ok) {
      cards +=
        '<div class="kpi"><span class="label">Order macet</span><div class="value">' + rk.data.orderMacet.length +
        '</div><div class="note">order WA &gt;' + rk.data.ambangHari + ' hari belum dicatat kas</div></div>';
    }
    if (rp?.ok) {
      const habis = rp.data.filter(p => p.stok <= 0).length;
      const rendah = rp.data.filter(p => p.rendah).length;
      cards +=
        '<div class="kpi"><span class="label">Stok rendah</span><div class="value">' + rendah +
        '</div><div class="note">' + habis + ' produk habis</div></div>';
    }
  }
  // Antrean draft — semua staff
  const outPend = ro.ok ? ro.data.items.length : 0;
  const cPend = rc.ok ? rc.data.items.length : 0;
  const iPend = ri.ok ? ri.data.items.length : 0;
  const outq = ro.ok ? ro.data.kuota : null;
  const igq = rc.ok ? rc.data.kuota : null;
  cards +=
    '<div class="kpi"><span class="label">Outreach menunggu</span><div class="value">' + outPend +
    '</div><div class="note">WA pelanggan lama</div></div>' +
    '<div class="kpi"><span class="label">IG menunggu</span><div class="value">' + (cPend + iPend) +
    '</div><div class="note">konten ' + cPend + ' · inbox ' + iPend + '</div></div>';
  if (outq) cards +=
    '<div class="kpi"><span class="label">Kuota WA hari</span><div class="value">' + outq.terpakai + '<small style="font-size:15px;color:var(--muted)">/' + outq.cap + '</small>' +
    '</div><div class="note">' + (outq.penuh ? 'penuh — approve ditolak' : 'sisa ' + outq.sisa) + '</div></div>';
  if (igq) cards +=
    '<div class="kpi"><span class="label">Kuota IG hari</span><div class="value">' + igq.terpakai + '<small style="font-size:15px;color:var(--muted)">/' + igq.cap + '</small>' +
    '</div><div class="note">' + (igq.penuh ? 'penuh — approve ditolak' : 'sisa ' + igq.sisa) + '</div></div>';

  wrap.innerHTML = '<div class="kpis">' + cards + '</div>';
  note.textContent = isOwner()
    ? 'Semua angka dihitung deterministik dari DB. Draft AI wajib di-approve manusia sebelum terkirim.'
    : 'Angka omzet & laporan khusus owner. Anda bisa review/approve draft antrean di tab Outreach dan Instagram.';
  dashboardActions({rep,rp,outq,igq,cPend});
  renderRekon(rk);
  if(isOwner()){loadDashboardPanels();await storeDashboard(rep,rp)}
}

// FASE 18 — daftar order macet + tombol catat kas (owner only; seksi Ringkasan).
function renderRekon(rk) {
  const wrap = $('#rekonWrap');
  if (!isOwner() || !rk?.ok) { wrap.innerHTML = ''; return; }
  const list = rk.data.orderMacet || [];
  if (!list.length) {
    wrap.innerHTML = '<div class="muted" style="margin-top:10px;font-size:13px">Tidak ada order macet — semua order WA sudah rekonsiliasi kas.</div>';
    return;
  }
  wrap.innerHTML =
    '<div class="card" style="margin-top:14px"><h3>Order macet — catat kas</h3>' +
    '<p class="muted" style="font-size:13px;margin-top:0">Order WA lebih tua ' + rk.data.ambangHari + ' hari tanpa kas di ledger. ' +
    'Catat kas untuk menghilangkan dari daftar (sama dengan alert grup WA).</p>' +
    list.map(o =>
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:8px;padding:8px 12px;border:1px solid var(--tan-soft)">' +
      '<div>#' + o.id + ' · ' + money(o.total) + ' · ' + o.umurHari + ' hari' +
      (o.catatan ? ' · <span class="muted">' + esc(o.catatan) + '</span>' : '') + '</div>' +
      '<button class="sm" type="button" data-kas="' + o.id + '" data-total="' + o.total + '">Catat kas</button></div>'
    ).join('') +
    '</div>';
  wrap.querySelectorAll('button[data-kas]').forEach(b => { b.onclick = () => catatKas(b.dataset.kas, b.dataset.total); });
}

let savingKas = false;
async function catatKas(orderId, total) {
  if (savingKas) return;
  savingKas = true;
  try {
    const r = await j('/api/orders/' + orderId + '/kas', { jumlah: total }, 'POST');
    if (r.ok) { toast('Kas order #' + orderId + ' tercatat', 'ok'); loadRingkasan(); }
    else toast('gagal catat kas: ' + (r.data?.error || 'HTTP ' + r.status), 'err');
  } catch (e) {
    toast('gagal catat kas: ' + (e.message || e), 'err');
  } finally {
    savingKas = false;
  }
}
