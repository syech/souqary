'use strict';

/* FASE 19 — Pengaturan: ambang (DB overrides env), profil toko, buat staff. */
async function loadPengaturan() {
  if (!isOwner()) return;
  const el = $('#pengaturanList');
  const [rSet, rProf, rPrt] = await Promise.all([j('/api/settings'), j('/api/store-profile'), j('/api/printer')]);
  const prt = rPrt.ok ? rPrt.data : { mode: 'network', host: '', port: 9100, com: '', baud: 9600, paper: '58', autoPrint: false };
  if (!rSet.ok || !rProf.ok) { el.innerHTML = '<div class="empty">' + esc(rSet.data?.error || rProf.data?.error || 'gagal load pengaturan') + '</div>'; return; }
  const set = rSet.data, prof = rProf.data;
  el.innerHTML =
    '<p class="label"><b>Batas stok & pesanan</b></p>' +
    '<p class="sub">Ambang stok rendah: <input id="ambBaru" type="number" min="1" value="' + set.lowStockThreshold + '"> &middot; Order macet (&gt;N hari): <input id="macetBaru" type="number" min="1" value="' + set.orderMacetHari + '"></p>' +
    '<button class="primary" id="btnSimpanAmbang">Simpan ambang</button>' +
    '<p class="label" style="margin-top:16px"><b>Profil toko</b></p>' +
    '<p class="sub">Nama <input id="profNama" value="' + esc(prof.nama) + '"> &middot; Alamat <input id="profAlamat" value="' + esc(prof.alamat) + '"> &middot; No. WA <input id="profNoWa" value="' + esc(prof.no_wa) + '"></p>' +
    '<button class="primary" id="btnSimpanProf">Simpan profil</button>' +
    '<p class="label" style="margin-top:16px"><b>Printer thermal</b></p>' +
    '<p class="sub">Koneksi <select id="prtMode"><option value="browser"' + (!prt.configured ? ' selected' : '') + '>OS / USB / PDF</option><option value="network"' + (prt.configured && prt.mode !== 'bluetooth' ? ' selected' : '') + '>Jaringan (IP)</option><option value="bluetooth"' + (prt.mode === 'bluetooth' ? ' selected' : '') + '>Bluetooth (COM)</option></select> &middot; Kertas <select id="prtPaper"><option value="58"' + (String(prt.paper) !== '80' ? ' selected' : '') + '>58 mm</option><option value="80"' + (String(prt.paper) === '80' ? ' selected' : '') + '>80 mm</option></select></p>' +
    '<p class="sub prt-net">IP <input id="prtHost" size="14" placeholder="192.168.1.50" value="' + esc(prt.host || '') + '"> &middot; Port <input id="prtPort" type="number" min="1" max="65535" value="' + prt.port + '"> <small>(server mengirim ke IP ini - HP kasir cukup membuka POS)</small></p>' +
    '<p class="sub prt-bt"' + (prt.mode === 'bluetooth' ? '' : ' hidden') + '>COM <input id="prtCom" placeholder="COM3" value="' + esc(prt.com || '') + '"> &middot; Baud <select id="prtBaud">' + [9600, 19200, 38400, 57600, 115200].map(b => '<option value="' + b + '"' + (prt.baud === b ? ' selected' : '') + '>' + b + '</option>').join('') + '</select> <small>Pasangkan printer ESC/POS ke Windows pada komputer server, lalu pilih port COM keluar dan baud sesuai printer.</small></p>' +
    '<button class="primary" id="btnSimpanPrt">Simpan printer</button> <button class="ghost" id="btnTesPrt">Tes cetak</button>' +
    '<p class="label" style="margin-top:16px"><b>Buat staff</b></p>' +
    '<p class="sub">Username <input id="stUser"> &middot; Nama <input id="stNama"> &middot; Password <input id="stPass" type="password"> &middot; Role <select id="stRole"><option value="kasir">kasir</option><option value="owner">owner</option></select></p>' +
    '<button class="ghost" id="btnBuatStaff">Buat staff</button>';
  $('#btnSimpanAmbang').onclick = async () => {
    const r = await j('/api/settings', { lowStockThreshold: Number($('#ambBaru').value), orderMacetHari: Number($('#macetBaru').value) }, 'POST');
    if (r.ok) { toast('ambang disimpan', 'ok'); loadPengaturan(); } else toast(r.data?.error || 'gagal simpan ambang', 'err');
  };
  $('#btnSimpanProf').onclick = async () => {
    const r = await j('/api/store-profile', { nama: $('#profNama').value, alamat: $('#profAlamat').value, no_wa: $('#profNoWa').value }, 'POST');
    if (r.ok) { toast('profil disimpan', 'ok'); loadPengaturan(); } else toast(r.data?.error || 'gagal simpan profil', 'err');
  };
  const formPrinter = () => ({
    mode: $('#prtMode').value==='browser'?'network':$('#prtMode').value,
    host: $('#prtMode').value==='browser'?'':$('#prtHost').value.trim(),
    port: Number($('#prtPort').value || 9100),
    com: $('#prtCom').value.trim(),
    baud: Number($('#prtBaud').value || 9600),
    paper: $('#prtPaper').value,
  });
  $('#prtMode').onchange = () => {
    const bt = $('#prtMode').value === 'bluetooth';
    const browser=$('#prtMode').value==='browser';
    $('#btnTesPrt').hidden=browser;
    $$('.prt-net').forEach(e => { e.hidden = bt||browser; });
    $$('.prt-bt').forEach(e => { e.hidden = !bt; });
  };
  $('#prtMode').onchange();
  settingsPanels();
  $('#btnSimpanPrt').onclick = async () => {
    const r = await j('/api/printer', formPrinter(), 'PUT');
    if (r.ok) { printerCfg = r.data; toast('pengaturan printer disimpan', 'ok'); } else toast(r.data?.error || 'gagal simpan printer', 'err');
  };
  $('#btnTesPrt').onclick = async () => {
    const btn = $('#btnTesPrt');
    btn.disabled = true; btn.textContent = 'Mencetak.';
    try {
      const r = await j('/api/printer/test', formPrinter(), 'POST');
      if (r.ok) toast('teks tes terkirim ke printer', 'ok'); else toast(r.data?.error || 'gagal tes cetak', 'err');
    } finally {
      if (btn.isConnected) { btn.disabled = false; btn.textContent = 'Tes cetak'; }
    }
  };
  $('#btnBuatStaff').onclick = async () => {
    const r = await j('/api/staff', { username: $('#stUser').value, nama: $('#stNama').value, password: $('#stPass').value, role: $('#stRole').value }, 'POST');
    if (r.ok) toast('staff ' + r.data.username + ' dibuat', 'ok'); else toast(r.data?.error || 'gagal buat staff', 'err');
  };
}
