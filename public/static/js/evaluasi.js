/* =====================================================
   evaluasi.js · grafik perbandingan model & pemilihan k
   ===================================================== */
const konf = Bantu.muatKonfigurasi();
const el = (id) => document.getElementById(id);

const namaModel = Object.keys(konf.metrik);
const singkat = {
  'Persistensi (besok = hari ini)': 'Persistensi',
  'Regresi Linear': 'Regresi linear',
  'Sugeno A: tanpa estimasi': 'Sugeno A',
  'Sugeno B: LSE': 'Sugeno B (LSE)',
  'Sugeno C: Hybrid (ANFIS)': 'Sugeno C (Hybrid)',
};
const warnaModel = ['#94a3b8', '#0ea5e9', '#c9822b', '#14b8a6', '#2f5f9e'];

/* ---------- 1. Perbandingan metrik ---------- */
let metrikAktif = 'RMSE';
const grafikMetrik = new Chart(el('grafikMetrik'), {
  type: 'bar',
  data: { labels: namaModel.map(function (n) { return singkat[n] || n; }),
          datasets: [{ data: [], backgroundColor: warnaModel, borderRadius: 2, maxBarThickness: 34 }] },
  options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false,
    scales: { x: { beginAtZero: true }, y: { grid: { display: false } } },
    plugins: { legend: { display: false },
      tooltip: { callbacks: { label: function (c) { return metrikAktif + ': ' + Bantu.fmt(c.parsed.x, 4); } } } } },
});

function perbaruiMetrik(nama) {
  metrikAktif = nama;
  grafikMetrik.data.datasets[0].data = namaModel.map(function (n) { return konf.metrik[n][nama]; });
  grafikMetrik.options.scales.x.title = {
    display: true,
    text: nama === 'R2' ? 'R² (makin besar makin baik)' : nama + ' µg/m³ (makin kecil makin baik)',
  };
  grafikMetrik.update();
}
document.querySelectorAll('[data-metrik]').forEach(function (tombol) {
  tombol.addEventListener('click', function () {
    document.querySelectorAll('[data-metrik]').forEach(function (t) { t.classList.remove('aktif'); });
    tombol.classList.add('aktif');
    perbaruiMetrik(tombol.dataset.metrik);
  });
});
perbaruiMetrik('RMSE');

/* ---------- 2. RMSE validasi per jumlah klaster ---------- */
const tabelK = konf.pendukung.tabel_pemilihan_k;
const kTerpilih = konf.aturan.length;
new Chart(el('grafikK'), {
  type: 'line',
  data: { labels: tabelK.map(function (b) { return 'k = ' + b.k; }),
          datasets: [{
            data: tabelK.map(function (b) { return b.rmse_valid; }),
            borderColor: '#2f5f9e', backgroundColor: '#2f5f9e18', fill: true, tension: 0.25, borderWidth: 2.5,
            pointRadius: tabelK.map(function (b) { return b.k === kTerpilih ? 9 : 5; }),
            pointBackgroundColor: tabelK.map(function (b) { return b.k === kTerpilih ? '#c9822b' : '#2f5f9e'; }),
            pointBorderColor: Bantu.css('--kartu'), pointBorderWidth: 2,
          }] },
  options: { responsive: true, maintainAspectRatio: false,
    scales: { y: { title: { display: true, text: 'RMSE validasi (sumbu dipotong)' } }, x: { grid: { display: false } } },
    plugins: { legend: { display: false },
      tooltip: { callbacks: { label: function (c) { return 'RMSE validasi: ' + Bantu.fmt(c.parsed.y, 4); } } } } },
});
