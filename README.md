# Prediksi PM2.5 Besok di Kota Semarang (GUI)

Aplikasi web satu halaman (**Flask**) untuk Proyek Besar Individu *Komputasi Lunak* (Informatika UNDIP).
Model: **Fuzzy Sugeno orde-1 + Fuzzy C-Means + Hybrid Learning (ANFIS)**.
Masukan: PM2.5, O₃, SO₂ hari ini → Keluaran: PM2.5 besok (µg/m³).

GUI hanya **membaca** model hasil notebook `fuzzy-individu-24060124120042.ipynb` (tanpa melatih ulang),
sehingga angkanya sama dengan notebook.

## Isi halaman
1. **Masukan pengguna**: tiga slider/kolom angka dan empat contoh cepat. Hasil dihitung saat tombol "Hitung prediksi" diklik atau Enter ditekan.
2. **Hasil clustering**: keanggotaan klaster FCM masukan (jumlah = 1), tabel pusat klaster, dan grafik sebaran pusat.
3. **Fungsi keanggotaan**: kurva Gaussian hasil Hybrid Learning dengan penanda posisi masukan.
4. **Hasil inferensi fuzzy**: pengaruh tiap aturan dan tebakannya, plus hitungan lengkap (fuzzifikasi → defuzzifikasi).
5. **Keputusan akhir**: perkiraan PM2.5 besok, kategori ISPU, dan saran singkat.

Tampilan responsif untuk HP dan berjalan offline (Chart.js disertakan lokal).

## Menjalankan
Butuh Python 3.9+.
```bash
python -m venv .venv
.venv\Scripts\activate          # Windows
# source .venv/bin/activate     # macOS / Linux
pip install -r requirements.txt
python app.py
```
Buka http://127.0.0.1:5000

## Struktur
```
├── app.py                # Flask: halaman + API
├── mesin_fuzzy.py        # mesin inferensi Sugeno (membaca JSON dari notebook)
├── data/
│   ├── model_fuzzy.json      # model akhir Hybrid (notebook, bagian 12)
│   └── hasil_pendukung.json  # pusat FCM, tabel pemilihan k, dll. (notebook, bagian 13)
├── templates/index.html
├── public/static/ (css, js, img: dilayani CDN Vercel; Flask static_folder diarahkan ke sini)
├── .vercelignore
└── dokumentasi/          # screenshot GUI (desktop dan HP)
```

## API
| Metode | Alamat | Keterangan |
|---|---|---|
| POST | `/api/prediksi` | body `{"pm25":30,"o3":110,"so2":20}` → seluruh tahap inferensi |
| GET | `/api/kurva` | kurva fungsi keanggotaan |

## Catatan
- Data: Open-Meteo Air Quality API (model CAMS), bukan sensor lokal.
- Nama pola ("Hari bersih/biasa/berpolusi") mengikuti urutan pusat PM2.5 klaster FCM awal (aturan ke-i berasal dari klaster ke-i). Label Rendah/Sedang/Tinggi pada rule base memakai pusat hasil Hybrid, jadi urutannya bisa berbeda (lihat laporan Subbab 4.3).
- Diagram keanggotaan klaster memakai pusat FCM sebelum Hybrid; inferensi dan keputusan memakai model Hybrid.
- Masukan di luar rentang data latih tetap dihitung, tetapi aplikasi menampilkan peringatan ekstrapolasi.
- Kategori mengacu ISPU (Permen LHK No. P.14/MENLHK/PLB.3/7/2020) untuk PM2.5 24 jam.
- Setelah notebook dijalankan ulang, timpa kedua file di `data/` lalu restart aplikasi.

## Deploy ke Vercel
1. Push repo ke GitHub (branch `main`).
2. Buka vercel.com/new, import repo ini, Framework Preset otomatis **Flask**, lalu klik **Deploy**.
3. Berkas statis ada di `public/static/` karena Vercel mengabaikan `static_folder` Flask dan melayani `public/` lewat CDN.
