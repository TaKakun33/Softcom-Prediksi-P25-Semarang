/* =====================================================
   model.js · halaman model, aturan, dan clustering
   ===================================================== */
const konf = Bantu.muatKonfigurasi();
const kolom = konf.kolom;
const el = (id) => document.getElementById(id);

/* ---------- 1. Fungsi keanggotaan ---------- */
(async function () {
  try {
    const kurva = await (await fetch('/api/kurva')).json();
    kolom.forEach(function (k) { Bantu.grafikMF('grafikMF-' + k, kurva[k]); });
  } catch (e) { /* grafik opsional */ }
})();

/* ---------- 2. Plugin: panah pergeseran pusat FCM -> Hybrid & label titik ---------- */
Chart.register({
  id: 'pergeseran',
  afterDatasetsDraw(g) {
    if (g.canvas.id !== 'grafikPusat') return;
    const fcm = g.getDatasetMeta(0).data, hyb = g.getDatasetMeta(1).data;
    const ctx = g.ctx;
    ctx.save();
    fcm.forEach(function (a, i) {
      const b = hyb[i];
      ctx.strokeStyle = Bantu.warnaSeri(i); ctx.setLineDash([4, 4]); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.setLineDash([]); ctx.fillStyle = Bantu.css('--teks'); ctx.font = '600 12px ' + Bantu.css('--font');
      ctx.fillText('R' + (i + 1), b.x + 10, b.y - 8);
    });
    ctx.restore();
  },
});

/* ---------- 3. Sebaran pusat klaster ---------- */
let grafikPusat = null;
function gambarPusat(a, b) {
  const warna = konf.aturan.map(function (_x, i) { return Bantu.warnaSeri(i); });
  const titik = function (kunci) {
    return konf.aturan.map(function (r) { return { x: r[kunci][a], y: r[kunci][b] }; });
  };
  const data = {
    datasets: [
      { label: 'Pusat FCM', data: titik('pusat_fcm'), pointStyle: 'circle', pointRadius: 9, backgroundColor: warna.map(function (w) { return w + '55'; }), borderColor: warna, borderWidth: 2 },
      { label: 'Pusat Hybrid', data: titik('pusat'), pointStyle: 'triangle', pointRadius: 10, backgroundColor: warna, borderColor: Bantu.css('--kartu'), borderWidth: 2 },
    ],
  };
  const opsi = {
    responsive: true, maintainAspectRatio: false,
    scales: {
      x: { title: { display: true, text: konf.nama[kolom[a]] + ' (µg/m³)' } },
      y: { title: { display: true, text: konf.nama[kolom[b]] + ' (µg/m³)' } },
    },
    plugins: { legend: { display: false },
      tooltip: { callbacks: { label: function (c) { return c.dataset.label + ' R' + (c.dataIndex + 1) + ': (' + Bantu.fmt(c.parsed.x, 1) + '; ' + Bantu.fmt(c.parsed.y, 1) + ')'; } } } },
  };
  if (grafikPusat) { grafikPusat.data = data; grafikPusat.options = opsi; grafikPusat.update(); return; }
  grafikPusat = new Chart(el('grafikPusat'), { type: 'scatter', data: data, options: opsi });
}

const pilih = el('pilihPasangan');
if (pilih) {
  const baca = function () { return pilih.value.split(',').map(Number); };
  pilih.addEventListener('change', function () { const p = baca(); gambarPusat(p[0], p[1]); });
  const p = baca(); gambarPusat(p[0], p[1]);
}

/* ---------- 4. Jumlah hari per klaster ---------- */
const jumlah = konf.pendukung.jumlah_hari_klaster;
if (jumlah && el('grafikJumlah')) {
  new Chart(el('grafikJumlah'), {
    type: 'bar',
    data: { labels: konf.aturan.map(function (a) { return 'Klaster ' + a.nama.slice(1); }),
            datasets: [{ data: jumlah, borderRadius: 2, maxBarThickness: 70,
                         backgroundColor: konf.aturan.map(function (_a, i) { return Bantu.warnaSeri(i); }) }] },
    options: { responsive: true, maintainAspectRatio: false,
      scales: { y: { beginAtZero: true, title: { display: true, text: 'jumlah hari' } }, x: { grid: { display: false } } },
      plugins: { legend: { display: false } } },
  });
}
