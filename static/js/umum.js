/* =====================================================
   umum.js · fungsi bersama semua halaman
   Bagian: 1 Tema · 2 Menu seluler · 3 Pembantu grafik
   ===================================================== */

/* ---------- 1. TEMA TERANG / GELAP ---------- */
(function () {
  const akar = document.documentElement;
  const tombol = document.getElementById('tombolTema');
  if (!tombol) return;
  tombol.addEventListener('click', function () {
    const gelap = akar.getAttribute('data-tema') !== 'gelap';
    akar.setAttribute('data-tema', gelap ? 'gelap' : 'terang');
    try { localStorage.setItem('tema', gelap ? 'gelap' : 'terang'); } catch (e) {}
    Bantu.terapkanTemaGrafik();
  });
})();

/* ---------- 2. MENU SELULER ---------- */
(function () {
  const tombol = document.getElementById('tombolMenu');
  const menu = document.getElementById('menu');
  if (!tombol || !menu) return;
  tombol.addEventListener('click', function () {
    const buka = menu.classList.toggle('terbuka');
    tombol.setAttribute('aria-expanded', buka ? 'true' : 'false');
  });
})();

/* ---------- 3. PEMBANTU GRAFIK ---------- */
const Bantu = {
  /** Membaca <script id="konfigurasi"> yang diisi Flask. */
  muatKonfigurasi() {
    const el = document.getElementById('konfigurasi');
    return el ? JSON.parse(el.textContent) : {};
  },

  /** Nilai variabel CSS (mis. '--seri-0'). */
  css(nama) {
    return getComputedStyle(document.documentElement).getPropertyValue(nama).trim();
  },

  warnaSeri(i) { return Bantu.css('--seri-' + (i % 6)); },

  /** Format angka gaya Indonesia (koma desimal). */
  fmt(n, desimal = 1) {
    if (n === null || n === undefined || Number.isNaN(n)) return '–';
    return Number(n).toLocaleString('id-ID', { minimumFractionDigits: desimal, maximumFractionDigits: desimal });
  },

  /** Warna teks & garis grafik mengikuti tema. */
  terapkanTemaGrafik() {
    Chart.defaults.color = Bantu.css('--teks-redup');
    Chart.defaults.borderColor = Bantu.css('--garis');
    Chart.defaults.font.family = Bantu.css('--font') || 'system-ui, sans-serif';
    Object.values(Chart.instances).forEach(function (g) { g.update('none'); });
  },

  /** Grafik fungsi keanggotaan satu variabel (kurva Gaussian tiap aturan). */
  grafikMF(idKanvas, dataVariabel) {
    const kanvas = document.getElementById(idKanvas);
    if (!kanvas) return null;
    return new Chart(kanvas, {
      type: 'line',
      data: {
        datasets: dataVariabel.kurva.map(function (k, i) {
          return {
            label: k.aturan + ': ' + k.label,
            data: k.x.map(function (x, n) { return { x: x, y: k.y[n] }; }),
            borderColor: Bantu.warnaSeri(i),
            fill: false, borderWidth: 2, pointRadius: 0, tension: 0.35,
          };
        }),
      },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        interaction: { mode: 'nearest', intersect: false, axis: 'x' },
        scales: {
          x: { type: 'linear', min: dataVariabel.min, max: dataVariabel.maks,
               title: { display: true, text: 'µg/m³' }, grid: { display: false } },
          y: { min: 0, max: 1.05, title: { display: true, text: 'μ' },
               ticks: { callback: function (v) { return Bantu.fmt(v, v % 1 === 0 ? 0 : 2); } },
               afterBuildTicks: function (skala) { skala.ticks = [0, 0.25, 0.5, 0.75, 1].map(function (v) { return { value: v }; }); } },
        },
        plugins: {
          legend: { position: 'bottom', labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true } },
          tooltip: { callbacks: { title: function (i) { return Bantu.fmt(i[0].parsed.x, 1) + ' µg/m³'; },
                                  label: function (c) { return c.dataset.label + ': ' + Bantu.fmt(c.parsed.y, 3); } } },
          penanda: {},
        },
      },
    });
  },
};

/* Plugin: garis vertikal + titik μ pada posisi masukan pengguna */
Chart.register({
  id: 'penanda',
  afterDatasetsDraw(grafik, _args, opsi) {
    if (!opsi || opsi.x === undefined || opsi.x === null) return;
    const { ctx, chartArea: area, scales } = grafik;
    if (!scales.x || opsi.x < scales.x.min || opsi.x > scales.x.max) return;
    const px = scales.x.getPixelForValue(opsi.x);
    ctx.save();
    ctx.strokeStyle = Bantu.css('--teks-redup');
    ctx.setLineDash([4, 4]); ctx.lineWidth = 1; ctx.globalAlpha = 1;
    ctx.beginPath(); ctx.moveTo(px, area.top); ctx.lineTo(px, area.bottom); ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
    (opsi.titik || []).forEach(function (t) {
      const py = scales.y.getPixelForValue(t.y);
      ctx.beginPath(); ctx.arc(px, py, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = t.warna; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = Bantu.css('--kartu'); ctx.stroke();
    });
    ctx.restore();
  },
});

Bantu.terapkanTemaGrafik();
