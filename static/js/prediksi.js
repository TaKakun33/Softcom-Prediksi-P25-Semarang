/* =====================================================
   prediksi.js · halaman simulasi & inferensi
   Bagian: 1 Status · 2 Skala ISPU · 3 Pembacaan masukan
           4 Permintaan ke server · 5 Tampilan hasil
           6 Riwayat · 7 Inisialisasi
   ===================================================== */

/* ---------- 1. STATUS ---------- */
const konf = Bantu.muatKonfigurasi();
const kolom = konf.kolom;                       // ['pm25', 'o3', 'so2']
const KUNCI_RIWAYAT = 'riwayatPrediksiPM25';
const BATAS_SKALA = 100;                        // skala bar dipotong di 100 µg/m³

const el = (id) => document.getElementById(id);
const grafik = { bobot: null, klaster: null, mf: {} };
let nomorPermintaan = 0;

/* ---------- 2. SKALA ISPU ---------- */
function bangunSkala() {
  const bar = el('skalaBar');
  const label = el('skalaLabel');
  let awal = 0;
  konf.ispu.forEach(function (k) {
    if (awal >= BATAS_SKALA) return;
    const akhir = Math.min(k.batas === null ? BATAS_SKALA : k.batas, BATAS_SKALA);
    const seg = document.createElement('span');
    seg.style.width = ((akhir - awal) / BATAS_SKALA * 100) + '%';
    seg.style.background = k.warna;
    seg.title = k.nama;
    bar.appendChild(seg);
    if (akhir < BATAS_SKALA) {
      const t = document.createElement('span');
      t.textContent = Bantu.fmt(akhir, 1);
      t.style.left = (akhir / BATAS_SKALA * 100) + '%';
      label.appendChild(t);
    }
    awal = akhir;
  });
}

/* ---------- 3. PEMBACAAN MASUKAN ---------- */
function ambilMasukan() {
  const hasil = {};
  kolom.forEach(function (k) { hasil[k] = el('angka-' + k).value; });
  return hasil;
}

function setMasukan(nilai) {
  kolom.forEach(function (k, j) {
    el('angka-' + k).value = nilai[k];
    el('geser-' + k).value = nilai[k];
    isiGeser(el('geser-' + k));
  });
}

function isiGeser(geser) {
  const min = parseFloat(geser.min), maks = parseFloat(geser.max);
  const persen = Math.max(0, Math.min(100, (parseFloat(geser.value) - min) / (maks - min) * 100));
  geser.style.setProperty('--isi', persen + '%');
}

/* ---------- 4. PERMINTAAN KE SERVER ---------- */
async function hitung(simpanRiwayat) {
  const idIni = ++nomorPermintaan;
  const kotakGalat = el('galat');
  try {
    const resp = await fetch('/api/prediksi', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(ambilMasukan()),
    });
    const data = await resp.json();
    if (idIni !== nomorPermintaan) return;       // abaikan jawaban usang
    if (!resp.ok) { kotakGalat.textContent = data.galat || 'Terjadi kesalahan.'; kotakGalat.hidden = false; return; }
    kotakGalat.hidden = true;
    tampilkan(data);
    if (simpanRiwayat) tambahRiwayat(data);
  } catch (e) {
    kotakGalat.textContent = 'Tidak dapat menghubungi server. Pastikan aplikasi Flask masih berjalan.';
    kotakGalat.hidden = false;
  }
}

/* ---------- 5. TAMPILAN HASIL ---------- */
function tampilkan(d) {
  /* kartu hasil */
  el('hasilAngka').textContent = Bantu.fmt(d.prediksi, 1);
  const badge = el('lencanaKategori');
  badge.textContent = d.kategori.nama; badge.style.setProperty('--w', d.kategori.warna);
  el('saranKategori').textContent = d.kategori.saran;

  const sel = el('hasilSelisih');
  const tanda = d.selisih > 0 ? '▲ +' : d.selisih < 0 ? '▼ ' : '';
  sel.textContent = tanda + Bantu.fmt(d.selisih, 1) + ' µg/m³ dibanding hari ini';
  sel.className = 'hasil-selisih ' + (d.selisih > 0.5 ? 'naik' : d.selisih < -0.5 ? 'turun' : '');

  el('skalaPenanda').style.left = Math.min(Math.max(d.prediksi, 0), BATAS_SKALA) / BATAS_SKALA * 100 + '%';
  el('miniHariIni').textContent = Bantu.fmt(d.masukan.pm25, 1) + ' · ' + d.kategori_hari_ini.nama;
  el('miniDominan').textContent = 'R' + (d.aturan_dominan + 1) + ' (' + Math.round(d.w_norm[d.aturan_dominan] * 100) + '%)';

  /* peringatan ekstrapolasi */
  const kotak = el('peringatan');
  if (d.peringatan.length) { kotak.innerHTML = d.peringatan.join('<br>'); kotak.hidden = false; }
  else { kotak.hidden = true; }

  tampilkanTabel(d);
  tampilkanGrafik(d);
}

function angkaKecil(n) {
  if (n === 0) return '0';
  if (n < 0.001) { const [a, b] = n.toExponential(1).split('e'); return a.replace('.', ',') + '×10<sup>' + b.replace('-', '−') + '</sup>'; }
  return Bantu.fmt(n, 3);
}

function tampilkanTabel(d) {
  const badan = document.querySelector('#tabelInferensi tbody');
  badan.innerHTML = '';
  konf.aturan.forEach(function (a, i) {
    const tr = document.createElement('tr');
    if (i === d.aturan_dominan) tr.className = 'dominan';
    const kondisi = a.syarat.map(function (s) { return s.label; }).join(' · ');
    const lebar = Math.round(d.w_norm[i] * 70);
    tr.innerHTML =
      '<td><span class="titik" style="background:' + Bantu.warnaSeri(i) + '"></span>' + a.nama + '</td>' +
      '<td>' + kondisi + '</td>' +
      d.keanggotaan[i].map(function (m) { return '<td class="num">' + Bantu.fmt(m, 3) + '</td>'; }).join('') +
      '<td class="num">' + angkaKecil(d.w[i]) + '</td>' +
      '<td class="num"><span class="bar-mini" style="width:' + lebar + 'px;background:' + Bantu.warnaSeri(i) + '"></span>' + Bantu.fmt(d.w_norm[i], 3) + '</td>' +
      '<td class="num">' + Bantu.fmt(d.y_aturan[i], 2) + '</td>';
    badan.appendChild(tr);
  });
}

function tampilkanGrafik(d) {
  /* kontribusi aturan */
  if (grafik.bobot) {
    grafik.bobot.data.datasets[0].data = d.w_norm;
    grafik.bobot.update();
  }
  /* keanggotaan klaster FCM */
  if (grafik.klaster && d.klaster_fcm) {
    grafik.klaster.data.datasets[0].data = d.klaster_fcm;
    grafik.klaster.update();
  }
  /* penanda pada fungsi keanggotaan */
  kolom.forEach(function (k, j) {
    const g = grafik.mf[k];
    if (!g) return;
    g.options.plugins.penanda = {
      x: d.masukan[k],
      titik: konf.aturan.map(function (_a, i) { return { y: d.keanggotaan[i][j], warna: Bantu.warnaSeri(i) }; }),
    };
    g.update('none');
  });
}

function buatGrafikAwal() {
  const nama = konf.aturan.map(function (a) { return a.nama; });
  const warna = konf.aturan.map(function (_a, i) { return Bantu.warnaSeri(i); });

  grafik.bobot = new Chart(el('grafikBobot'), {
    type: 'bar',
    data: { labels: nama.map(function (n, i) { return n + ' · ' + konf.aturan[i].syarat[0].label; }),
            datasets: [{ data: nama.map(function () { return 0; }), backgroundColor: warna, borderRadius: 2, maxBarThickness: 56 }] },
    options: { responsive: true, maintainAspectRatio: false,
      scales: { y: { min: 0, max: 1, ticks: { callback: function (v) { return Math.round(v * 100) + '%'; } } }, x: { grid: { display: false } } },
      plugins: { legend: { display: false },
        tooltip: { callbacks: { label: function (c) { return 'w̄ = ' + Bantu.fmt(c.parsed.y, 3) + ' (' + Bantu.fmt(c.parsed.y * 100, 1) + '%)'; } } } } },
  });

  if (konf.pendukung && konf.pendukung.pusat_fcm_asli) {
    grafik.klaster = new Chart(el('grafikKlaster'), {
      type: 'doughnut',
      data: { labels: nama.map(function (n) { return 'Klaster ' + n.slice(1); }),
              datasets: [{ data: nama.map(function () { return 0; }), backgroundColor: warna, borderColor: Bantu.css('--kartu'), borderWidth: 3 }] },
      options: { responsive: true, maintainAspectRatio: false, cutout: '62%',
        plugins: { legend: { position: 'right', labels: { usePointStyle: true, boxWidth: 10 } },
          tooltip: { callbacks: { label: function (c) { return c.label + ': ' + Bantu.fmt(c.parsed * 100, 1) + '%'; } } } } },
    });
  }
}

async function buatGrafikMF() {
  try {
    const kurva = await (await fetch('/api/kurva')).json();
    kolom.forEach(function (k) { grafik.mf[k] = Bantu.grafikMF('grafikMF-' + k, kurva[k]); });
  } catch (e) { /* grafik opsional */ }
}

/* ---------- 6. RIWAYAT (localStorage) ---------- */
function bacaRiwayat() {
  try { return JSON.parse(localStorage.getItem(KUNCI_RIWAYAT)) || []; } catch (e) { return []; }
}
function tulisRiwayat(daftar) {
  try { localStorage.setItem(KUNCI_RIWAYAT, JSON.stringify(daftar)); } catch (e) {}
}

function tambahRiwayat(d) {
  const daftar = bacaRiwayat();
  const baris = { t: Date.now(), m: d.masukan, p: d.prediksi, k: d.kategori.nama, w: d.kategori.warna };
  const sebelumnya = daftar[0];
  if (sebelumnya && JSON.stringify(sebelumnya.m) === JSON.stringify(baris.m)) return;  // hindari duplikat
  daftar.unshift(baris);
  tulisRiwayat(daftar.slice(0, 8));
  gambarRiwayat();
}

function gambarRiwayat() {
  const daftar = bacaRiwayat();
  const badan = document.querySelector('#tabelRiwayat tbody');
  badan.innerHTML = '';
  daftar.forEach(function (b) {
    const tr = document.createElement('tr');
    const waktu = new Date(b.t).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    tr.innerHTML = '<td>' + waktu + '</td>' +
      kolom.map(function (k) { return '<td class="num">' + Bantu.fmt(b.m[k], 1) + '</td>'; }).join('') +
      '<td class="num"><b>' + Bantu.fmt(b.p, 1) + '</b></td>' +
      '<td><span class="titik" style="background:' + b.w + '"></span>' + b.k + '</td>';
    badan.appendChild(tr);
  });
  el('riwayatKosong').hidden = daftar.length > 0;
  el('tabelRiwayat').parentElement.hidden = daftar.length === 0;
}

/* ---------- 7. INISIALISASI ---------- */
function sambungkanEvent() {
  /* slider & kolom angka hanya mengubah nilai masukan; hasil diperbarui saat tombol diklik */
  kolom.forEach(function (k) {
    const angka = el('angka-' + k), geser = el('geser-' + k);
    geser.addEventListener('input', function () { angka.value = geser.value; isiGeser(geser); });
    angka.addEventListener('input', function () { geser.value = angka.value; isiGeser(geser); });
    angka.addEventListener('keydown', function (e) { if (e.key === 'Enter') hitung(true); });
  });

  document.querySelectorAll('[data-skenario]').forEach(function (tombol) {
    tombol.addEventListener('click', function () {
      document.querySelectorAll('[data-skenario]').forEach(function (t) { t.classList.remove('aktif'); });
      tombol.classList.add('aktif');
      setMasukan(konf.skenario[Number(tombol.dataset.skenario)].nilai);
    });
  });

  el('tombolHitung').addEventListener('click', function () { hitung(true); });
  el('tombolHapusRiwayat').addEventListener('click', function () { tulisRiwayat([]); gambarRiwayat(); });
}

(async function mulai() {
  bangunSkala();
  buatGrafikAwal();
  sambungkanEvent();
  gambarRiwayat();
  setMasukan(konf.skenario[1].nilai);
  document.querySelector('[data-skenario="1"]').classList.add('aktif');
  await buatGrafikMF();
  hitung(false);
})();
