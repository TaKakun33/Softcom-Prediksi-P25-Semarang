/* app.js · satu halaman: masukan, clustering, fungsi keanggotaan, inferensi, keputusan */
(function () {
  'use strict';

  var konf = JSON.parse(document.getElementById('konfigurasi').textContent);
  var kolom = konf.kolom;                // ['pm25', 'o3', 'so2']
  var aturan = konf.aturan;              // satu aturan per pola
  var NAMA_PENDEK = { pm25: 'PM2.5', o3: 'O₃', so2: 'SO₂' };

  function el(id) { return document.getElementById(id); }
  function css(n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }
  function fmt(n, d) {
    if (d === undefined) d = 1;
    return Number(n).toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function kecil(n) {                    // angka sangat kecil → notasi ilmiah singkat
    if (n === 0) return '0';
    return n < 0.001 ? n.toExponential(1).replace('.', ',').replace('e', '×10^') : fmt(n, 3);
  }

  /* urutan tampil pola: dari PM2.5 terendah ke tertinggi (berdasarkan pusat FCM) */
  var urut = aturan.map(function (_a, i) { return i; }).sort(function (a, b) {
    var pa = aturan[a].pusat_fcm ? aturan[a].pusat_fcm[0] : aturan[a].pusat[0];
    var pb = aturan[b].pusat_fcm ? aturan[b].pusat_fcm[0] : aturan[b].pusat[0];
    return pa - pb;
  });

  var grafik = { donat: null, pusat: null, mf: {} };
  var terakhir = null;                   // hasil inferensi terakhir
  var nomor = 0;

  /* ---------- tema untuk Chart.js ---------- */
  function aturTemaGrafik() {
    Chart.defaults.color = css('--redup');
    Chart.defaults.borderColor = css('--garis');
    Chart.defaults.font.family = css('--font');
    Chart.defaults.font.size = 12;
  }
  aturTemaGrafik();
  /* ---------- plugin: penanda masukan pada kurva & label pusat pola ---------- */
  Chart.register({
    id: 'penanda',
    afterDatasetsDraw: function (g) {
      var p = g.$penanda;
      if (!p) return;
      var sx = g.scales.x, sy = g.scales.y, c = g.ctx;
      var px = sx.getPixelForValue(p.x);
      if (px < sx.left || px > sx.right) return;
      c.save();
      c.strokeStyle = css('--teks'); c.globalAlpha = .45; c.setLineDash([4, 4]); c.lineWidth = 1;
      c.beginPath(); c.moveTo(px, sy.top); c.lineTo(px, sy.bottom); c.stroke();
      c.setLineDash([]); c.globalAlpha = 1;
      p.titik.forEach(function (t) {
        c.beginPath(); c.arc(px, sy.getPixelForValue(t.y), 5, 0, Math.PI * 2);
        c.fillStyle = t.warna; c.fill(); c.lineWidth = 2; c.strokeStyle = css('--kartu'); c.stroke();
      });
      c.restore();
    }
  });
  Chart.register({
    id: 'labelPola',
    afterDatasetsDraw: function (g) {
      if (g.canvas.id !== 'grafikPusat') return;
      var meta = g.getDatasetMeta(0), c = g.ctx;
      c.save(); c.fillStyle = css('--teks'); c.font = '600 12px ' + css('--font');
      meta.data.forEach(function (pt, i) { c.fillText(aturan[i].pola, pt.x + 13, pt.y + 4); });
      c.restore();
    }
  });

  /* ---------- 1. MASUKAN ---------- */
  function ambilMasukan() {
    var h = {};
    kolom.forEach(function (k) { h[k] = el('angka-' + k).value; });
    return h;
  }
  function setMasukan(nilai) {
    kolom.forEach(function (k) { el('angka-' + k).value = nilai[k]; el('geser-' + k).value = nilai[k]; });
  }

  function sambungkan() {
    /* slider & kolom angka hanya mengubah nilai masukan; hasil diperbarui saat tombol diklik atau Enter */
    kolom.forEach(function (k) {
      var a = el('angka-' + k), g = el('geser-' + k);
      g.addEventListener('input', function () { a.value = g.value; lepasChip(); });
      a.addEventListener('input', function () { g.value = a.value; lepasChip(); });
      a.addEventListener('keydown', function (e) { if (e.key === 'Enter') hitung(); });
    });
    document.querySelectorAll('[data-skenario]').forEach(function (b) {
      b.addEventListener('click', function () {
        lepasChip(); b.classList.add('aktif');
        setMasukan(konf.skenario[Number(b.dataset.skenario)].nilai);
      });
    });
    el('tombolHitung').addEventListener('click', hitung);
    el('pilihPasangan').addEventListener('change', function () { gambarPusat(); });
  }
  function lepasChip() {
    document.querySelectorAll('[data-skenario]').forEach(function (b) { b.classList.remove('aktif'); });
  }

  /* ---------- permintaan ke server ---------- */
  function hitung() {
    var id = ++nomor, kg = el('galat');
    fetch('/api/prediksi', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(ambilMasukan()) })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (h) {
        if (id !== nomor) return;                       // abaikan jawaban usang
        if (!h.ok) { kg.textContent = h.d.galat || 'Ada yang kurang pas dengan angkanya.'; kg.hidden = false; return; }
        kg.hidden = true; terakhir = h.d; tampilkan(h.d);
      })
      .catch(function () {
        kg.textContent = 'Belum bisa menghubungi server. Pastikan aplikasi Flask masih berjalan.'; kg.hidden = false;
      });
  }

  /* ---------- tampilan ---------- */
  function tampilkan(d) {
    keputusan(d); klaster(d); tandaiKurva(d); inferensi(d); gambarPusat();
    var w = el('peringatan');
    if (d.peringatan.length) {
      w.textContent = 'Perhatian: ada angka di luar rentang yang pernah dilihat model, jadi hasilnya kurang bisa diandalkan. ' + d.peringatan.join(' ');
      w.hidden = false;
    } else { w.hidden = true; }
  }

  function keputusan(d) {
    el('hasilAngka').textContent = fmt(d.prediksi, 1);
    var l = el('lencana'); l.textContent = d.kategori.nama; l.style.setProperty('--w', d.kategori.warna);
    var s = d.selisih;
    var arah = s > 0.5 ? 'naik ' + fmt(s, 1) + ' µg/m³' : s < -0.5 ? 'turun ' + fmt(-s, 1) + ' µg/m³' : 'hampir sama';
    el('kalimat').textContent = 'Dibanding hari ini (' + fmt(d.masukan.pm25, 1) + ' µg/m³, ' + d.kategori_hari_ini.nama +
      '), PM2.5 besok diperkirakan ' + arah + '.';
    el('saran').textContent = d.kategori.saran;
    if (konf.mae != null) el('mae').textContent = fmt(konf.mae, 1);
  }

  /* 2. clustering */
  function titikWarna(w) { return '<span class="titik" style="background:' + w + '"></span>'; }

  function bangunDonat() {
    grafik.donat = new Chart(el('grafikKlaster'), {
      type: 'doughnut',
      data: { labels: urut.map(function (i) { return aturan[i].pola; }),
        datasets: [{ data: urut.map(function () { return 0; }), backgroundColor: urut.map(function (i) { return aturan[i].warna; }),
          borderColor: css('--kartu'), borderWidth: 3 }] },
      options: { responsive: true, maintainAspectRatio: false, cutout: '62%',
        plugins: { legend: { display: false },
          tooltip: { callbacks: { label: function (c) { return c.label + ': ' + fmt(c.parsed * 100, 1) + '%'; } } } } }
    });
  }

  function klaster(d) {
    var u = d.klaster_fcm, leg = el('legendaPola');
    leg.innerHTML = '';
    if (!u) return;
    grafik.donat.data.datasets[0].data = urut.map(function (i) { return u[i]; });
    grafik.donat.update();
    urut.forEach(function (i) {
      var li = document.createElement('li');
      li.innerHTML = titikWarna(aturan[i].warna) + aturan[i].pola + ' <b>' + fmt(u[i] * 100, 1) + '%</b>';
      leg.appendChild(li);
    });
  }

  function isiTabelPusat() {
    var tb = document.querySelector('#tabelPusat tbody'); tb.innerHTML = '';
    urut.forEach(function (i) {
      var a = aturan[i], pusat = a.pusat_fcm || a.pusat;
      var tr = document.createElement('tr');
      tr.innerHTML = '<td><span class="sel-pola">' + titikWarna(a.warna) + a.pola + '</span></td>' +
        pusat.map(function (v) { return '<td class="num">' + fmt(v, 1) + '</td>'; }).join('') +
        '<td class="num">' + (a.jumlah_hari != null ? a.jumlah_hari : '–') + '</td>';
      tb.appendChild(tr);
    });
  }

  function gambarPusat() {
    var p = el('pilihPasangan').value.split(',').map(Number), a = p[0], b = p[1];
    var pusat = aturan.map(function (r) { var c = r.pusat_fcm || r.pusat; return { x: c[a], y: c[b] }; });
    var warna = aturan.map(function (r) { return r.warna; });
    var ds = [{
      label: 'Pusat pola', order: 1, data: pusat, pointRadius: 10, pointHoverRadius: 11,
      backgroundColor: warna, borderColor: css('--kartu'), borderWidth: 2
    }, {
      label: 'Hari ini', order: 0, data: terakhir ? [{ x: terakhir.masukan[kolom[a]], y: terakhir.masukan[kolom[b]] }] : [],
      pointStyle: 'star', pointRadius: 13, pointHoverRadius: 14, backgroundColor: css('--teks'), borderColor: css('--kartu'), borderWidth: 1.5
    }];
    var sumbu = function (j, nm) {
      return { suggestedMin: konf.batas_min[j], suggestedMax: konf.batas_maks[j],
        title: { display: true, text: nm + ' (µg/m³)' }, grid: { color: css('--garis') } };
    };
    var opsi = {
      responsive: true, maintainAspectRatio: false,
      layout: { padding: { right: 70 } },
      scales: { x: sumbu(a, NAMA_PENDEK[kolom[a]]), y: sumbu(b, NAMA_PENDEK[kolom[b]]) },
      plugins: { legend: { display: false },
        tooltip: { callbacks: { label: function (c) {
          var n = c.datasetIndex === 0 ? aturan[c.dataIndex].pola : 'Hari ini';
          return n + ': (' + fmt(c.parsed.x, 1) + '; ' + fmt(c.parsed.y, 1) + ')'; } } } }
    };
    if (grafik.pusat) { grafik.pusat.data.datasets = ds; grafik.pusat.options = opsi; grafik.pusat.update(); return; }
    grafik.pusat = new Chart(el('grafikPusat'), { type: 'scatter', data: { datasets: ds }, options: opsi });
  }

  /* 3. fungsi keanggotaan */
  function bangunKurva() {
    fetch('/api/kurva').then(function (r) { return r.json(); }).then(function (kurva) {
      kolom.forEach(function (k, j) {
        var kv = kurva[k];
        grafik.mf[k] = new Chart(el('grafikMF-' + k), {
          type: 'line',
          data: { datasets: kv.kurva.map(function (c) {
            return { label: c.pola, borderColor: c.warna, borderWidth: 2.2, pointRadius: 0, tension: .25,
              data: c.x.map(function (x, n) { return { x: x, y: c.y[n] }; }) };
          }) },
          options: { responsive: true, maintainAspectRatio: false, animation: false,
            interaction: { mode: 'nearest', intersect: false },
            scales: { x: { type: 'linear', min: kv.min, max: kv.maks, grid: { display: false },
                        ticks: { maxTicksLimit: 5, callback: function (v) { return fmt(v, v % 1 ? 1 : 0); } } },
                      y: { min: 0, max: 1.05, ticks: { stepSize: .5, callback: function (v) { return v > 1 ? '' : fmt(v, 1); } } } },
            plugins: { legend: { display: false },
              tooltip: { callbacks: { title: function (it) { return fmt(it[0].parsed.x, 1) + ' µg/m³'; },
                label: function (c) { return c.dataset.label + ': ' + fmt(c.parsed.y, 2); } } } } }
        });
      });
      if (terakhir) tandaiKurva(terakhir);
    }).catch(function () { /* grafik bersifat pelengkap */ });
  }
  function tandaiKurva(d) {
    kolom.forEach(function (k, j) {
      var g = grafik.mf[k]; if (!g) return;
      g.$penanda = { x: d.masukan[k], titik: aturan.map(function (a, i) { return { y: d.keanggotaan[i][j], warna: a.warna }; }) };
      g.update('none');
    });
  }

  /* 4. inferensi */
  function inferensi(d) {
    var tb = document.querySelector('#tabelInferensi tbody'); tb.innerHTML = '';
    urut.forEach(function (i) {
      var a = aturan[i], pct = d.w_norm[i] * 100;
      var tr = document.createElement('tr'); if (i === d.aturan_dominan) tr.className = 'dominan';
      tr.innerHTML = '<td><span class="sel-pola">' + titikWarna(a.warna) + a.pola + '</span></td>' +
        '<td><div class="pengaruh"><span class="batang"><i style="width:' + pct + '%;background:' + a.warna + '"></i></span><b>' + fmt(pct, 0) + '%</b></div></td>' +
        '<td class="num">' + fmt(d.y_aturan[i], 1) + '</td>';
      tb.appendChild(tr);
    });
    el('totalHasil').textContent = fmt(d.prediksi, 1) + ' µg/m³';
    var dom = d.aturan_dominan;
    el('ceritaInferensi').textContent =
      'Model menilai seberapa cocok angkamu dengan tiap pola, lalu menggabungkan tebakan setiap pola sesuai tingkat kecocokannya. ' +
      'Kali ini “' + aturan[dom].pola + '” paling berpengaruh (' + fmt(d.w_norm[dom] * 100, 0) + '%).';

    var rb = document.querySelector('#tabelRinci tbody'); rb.innerHTML = '';
    aturan.forEach(function (a, i) {
      var jika = a.syarat.map(function (s) { return s.variabel + ' ' + s.label; }).join(', ');
      var tr = document.createElement('tr'); if (i === dom) tr.className = 'dominan';
      tr.innerHTML = '<td>' + titikWarna(a.warna) + ' ' + a.nama + '</td><td>' + jika + '</td>' +
        d.keanggotaan[i].map(function (m) { return '<td class="num">' + fmt(m, 3) + '</td>'; }).join('') +
        '<td class="num">' + kecil(d.w[i]) + '</td><td class="num">' + fmt(d.w_norm[i], 3) + '</td><td class="num">' + fmt(d.y_aturan[i], 2) + '</td>';
      rb.appendChild(tr);
    });
  }

  function legendaMF() {
    var ul = el('legendaMF'); ul.innerHTML = '';
    urut.forEach(function (i) {
      var li = document.createElement('li'); li.innerHTML = titikWarna(aturan[i].warna) + aturan[i].pola; ul.appendChild(li);
    });
  }

  /* ---------- mulai ---------- */
  sambungkan(); isiTabelPusat(); legendaMF();
  setMasukan(konf.skenario[1].nilai);
  document.querySelector('[data-skenario="1"]').classList.add('aktif');
  bangunDonat(); gambarPusat(); bangunKurva(); hitung();
})();
