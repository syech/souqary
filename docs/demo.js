const el = id => document.getElementById(id)
const prices = { ajwa: 90000, sukari: 60000 }
const money = amount => 'Rp ' + amount.toLocaleString('id-ID')
const nameOf = id => id === 'ajwa' ? 'Ajwa' : 'Sukari'
let choice, product, qty

function select(id) {
  choice = id
  for (const key of Object.keys(prices)) {
    el(key).setAttribute('aria-pressed', key === id)
  }
  el('reply').innerHTML = '<div class="customer">Kalau ' + nameOf(id) +
    ' tiga berapa?</div><div class="assistant">Satu kotak ' + money(prices[id]) +
    '. Jadi totalnya <b>' + money(3 * prices[id]) + '</b>.</div>'
}

function showSale(open) {
  el('chat').classList.toggle('away', open)
  el('sale').classList.toggle('away', !open)
}

function render(paid) {
  const receipt = paid !== undefined
  const total = qty * prices[product]
  const row = (label, value, cls = '') =>
    '<div class="row ' + cls + '">' + label + '<b>' + value + '</b></div>'
  el('title').innerHTML = receipt ? 'Struk <span>03 / Simulasi</span>' : 'Keranjang <span>02 / Pembayaran</span>'
  el('actions').replaceChildren()
  const action = (label, fn, primary) => {
    const btn = document.createElement('button')
    btn.textContent = label
    if (primary) btn.className = 'primary'
    btn.onclick = fn
    el('actions').append(btn)
  }
  if (!qty) {
    el('order').innerHTML = '<div class="empty"><b>Belum ada pesanan</b><br>Pilih kurma di chat, lalu masukkan ke keranjang.</div>'
    return
  }
  el('order').innerHTML = row('Kurma ' + nameOf(product), money(prices[product]) + ' / kotak') +
    row('Jumlah', receipt ? qty + ' kotak' :
      '<button id="minus" aria-label="Kurangi">−</button>　' + qty +
      '　<button id="plus" aria-label="Tambah">+</button>') +
    row('Total', money(total), 'total')
  if (receipt) {
    el('order').innerHTML += row('Dibayar', money(paid)) + row('Sisa piutang', money(total-paid))
    action('Coba lagi', reset, true)
  } else {
    el('minus').onclick = () => { qty--; render(); if (!qty) showSale(false) }
    el('plus').disabled = qty >= 99
    el('plus').onclick = () => { qty++; render() }
    action('Bayar lunas · ' + money(total), () => render(total), true)
    action('DP 50% · ' + money(total/2), () => render(total/2))
  }
}

function reset() {
  select('sukari')
  qty = 0
  render()
  showSale(false)
}
for (const id of Object.keys(prices)) el(id).onclick = () => select(id)
el('add').onclick = () => {
  product = choice
  qty = 3
  render()
  showSale(true)
}
el('back').onclick = () => showSale(false)
el('reset').onclick = reset
reset()
