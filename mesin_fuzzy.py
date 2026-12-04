"""
mesin_fuzzy.py
==============
Mesin inferensi Fuzzy Sugeno orde-1 (hasil pelatihan Hybrid Learning / ANFIS)
untuk memprediksi PM2.5 besok di Kota Semarang.

Seluruh parameter dibaca dari model_fuzzy.json (keluaran notebook),
sehingga aplikasi tidak perlu melatih ulang model.
"""

import json
from pathlib import Path

import numpy as np

# ============================================================
# 1. KONSTANTA
# ============================================================
NAMA_TAMPIL = {"pm25": "PM2.5", "o3": "O₃", "so2": "SO₂"}
SATUAN = "µg/m³"
BATAS_MUTLAK = 1000.0          # nilai masukan di atas ini dianggap tidak wajar
M_FUZZY = 2.0                  # derajat kekaburan FCM (sama dengan notebook)

# Acuan kategori PM2.5 24 jam menurut ISPU (Permen LHK No. 14 Tahun 2020)
KATEGORI_ISPU = [
    (15.5,  "Baik",           "#2a9d8f", "Udaranya segar. Aman untuk beraktivitas di luar."),
    (55.4,  "Sedang",         "#e9a23b", "Masih bisa beraktivitas, tetapi anak-anak, lansia, dan penderita gangguan napas sebaiknya lebih berhati-hati."),
    (150.4, "Tidak Sehat",    "#e76f51", "Sebagian orang bisa terganggu kesehatannya. Kurangi aktivitas berat di luar ruangan."),
    (250.4, "Sangat Tidak Sehat", "#c0392b", "Berisiko bagi semua orang. Sebaiknya batasi waktu di luar ruangan."),
    (float("inf"), "Berbahaya", "#7b3f9e", "Kondisi berbahaya. Hindari aktivitas di luar ruangan."),
]


# ============================================================
# 2. KELAS MODEL FUZZY
# ============================================================
class ModelFuzzy:
    """Membungkus parameter model dan menyediakan fungsi inferensi."""

    def __init__(self, path_model, path_pendukung=None):
        with open(path_model, encoding="utf-8") as f:
            self.data = json.load(f)

        self.pendukung = {}
        if path_pendukung and Path(path_pendukung).exists():
            with open(path_pendukung, encoding="utf-8") as f:
                self.pendukung = json.load(f)

        # --- parameter dari JSON ---
        self.kolom = self.data["kolom_input"]
        self.k = int(self.data["jumlah_aturan"])
        self.d = len(self.kolom)
        self.batas_min = np.array([self.data["batas_min"][c] for c in self.kolom])
        self.batas_maks = np.array([self.data["batas_maks"][c] for c in self.kolom])
        self.rentang = self.batas_maks - self.batas_min
        self.pusat = np.array(self.data["pusat"])                 # (k, d) ternormalisasi
        self.sigma = np.array(self.data["sigma"])                 # (k, d) ternormalisasi
        self.koef = np.array(self.data["koefisien_satuan_asli"])  # (k, d) satuan asli
        self.konst = np.array(self.data["konstanta_satuan_asli"]) # (k,)  satuan asli
        self.label = self.data["label_aturan"]
        self.metrik = self.data["metrik_uji"]

        # nama "pola hari" untuk tiap klaster/aturan, diurutkan dari pusat PM2.5 FCM
        # (aturan ke-i berasal dari klaster ke-i)
        self.pola = self._beri_nama_pola()

        # pusat dan sigma dalam satuan asli (untuk ditampilkan)
        self.pusat_asli = self.pusat * self.rentang + self.batas_min
        self.sigma_asli = self.sigma * self.rentang

        # pusat klaster FCM (sebelum Hybrid) dalam bentuk ternormalisasi
        pusat_fcm_asli = np.array(self.pendukung.get("pusat_fcm_asli", []))
        self.pusat_fcm_asli = pusat_fcm_asli if pusat_fcm_asli.size else None
        self.pusat_fcm = ((pusat_fcm_asli - self.batas_min) / self.rentang
                          if pusat_fcm_asli.size else None)

    def _beri_nama_pola(self):
        """Nama ramah untuk tiap klaster, berdasarkan urutan pusat PM2.5 hasil FCM."""
        pusat_pm25 = self.pendukung.get("pusat_fcm_asli")
        pusat_pm25 = [p[0] for p in pusat_pm25] if pusat_pm25 else list(self.pusat_asli[:, 0])
        urutan = np.argsort(np.argsort(pusat_pm25))              # 0 = PM2.5 terendah
        if self.k == 3:
            nama = ["Hari bersih", "Hari biasa", "Hari berpolusi"]
            warna = ["#2a9d8f", "#e9a23b", "#d1495b"]
        else:
            nama = [f"Pola {i + 1}" for i in range(self.k)]
            warna = ["#2a9d8f", "#e9a23b", "#d1495b", "#4f6bd8", "#8a5cc2", "#6b7a8f"][:self.k]
        return [{"nama": nama[urutan[i]], "warna": warna[urutan[i]]} for i in range(self.k)]

    # --------------------------------------------------------
    # 2.1 Validasi masukan
    # --------------------------------------------------------
    def validasi(self, masukan):
        """Mengubah masukan mentah menjadi vektor float + daftar peringatan."""
        nilai, peringatan = [], []
        for i, kol in enumerate(self.kolom):
            mentah = masukan.get(kol)
            try:
                x = float(mentah)
            except (TypeError, ValueError):
                raise ValueError(f"Nilai {NAMA_TAMPIL[kol]} harus berupa angka.")
            if not np.isfinite(x) or x < 0:
                raise ValueError(f"Nilai {NAMA_TAMPIL[kol]} harus bilangan non-negatif.")
            if x > BATAS_MUTLAK:
                raise ValueError(f"Nilai {NAMA_TAMPIL[kol]} terlalu besar (maks {BATAS_MUTLAK:.0f} {SATUAN}).")
            if x < self.batas_min[i] or x > self.batas_maks[i]:
                peringatan.append(
                    f"{NAMA_TAMPIL[kol]} = {x:g} berada di luar rentang data latih "
                    f"({self.batas_min[i]:.1f}–{self.batas_maks[i]:.1f} {SATUAN}); "
                    f"hasil bersifat ekstrapolasi dan kurang andal."
                )
            nilai.append(x)
        return np.array(nilai), peringatan

    # --------------------------------------------------------
    # 2.2 Fungsi pembantu
    # --------------------------------------------------------
    def normalisasi(self, x_asli):
        return (x_asli - self.batas_min) / self.rentang

    def keanggotaan(self, x_norm):
        """Derajat keanggotaan Gaussian tiap aturan & variabel -> (k, d)."""
        return np.exp(-0.5 * ((x_norm[None, :] - self.pusat) / self.sigma) ** 2)

    def keanggotaan_klaster_fcm(self, x_norm):
        """Derajat keanggotaan FCM terhadap pusat klaster awal (jumlah = 1)."""
        if self.pusat_fcm is None:
            return None
        jarak = np.fmax(np.linalg.norm(x_norm[None, :] - self.pusat_fcm, axis=1), 1e-10)
        u = 1.0 / np.sum((jarak[:, None] / jarak[None, :]) ** (2 / (M_FUZZY - 1)), axis=1)
        return u

    @staticmethod
    def kategori(nilai):
        for batas, nama, warna, saran in KATEGORI_ISPU:
            if nilai <= batas:
                return {"nama": nama, "warna": warna, "saran": saran}
        return {"nama": KATEGORI_ISPU[-1][1], "warna": KATEGORI_ISPU[-1][2], "saran": KATEGORI_ISPU[-1][3]}

    # --------------------------------------------------------
    # 2.3 Inferensi Sugeno (4 tahap)
    # --------------------------------------------------------
    def inferensi(self, masukan):
        x_asli, peringatan = self.validasi(masukan)
        x = self.normalisasi(x_asli)

        # 1) fuzzifikasi
        mu = self.keanggotaan(x)
        # 2) kekuatan aturan (AND = hasil kali), dihitung di ruang log agar stabil
        log_w = -0.5 * np.sum(((x[None, :] - self.pusat) / self.sigma) ** 2, axis=1)
        w = np.exp(log_w)
        w_norm = np.exp(log_w - log_w.max())
        w_norm = w_norm / w_norm.sum()
        # 3) keluaran tiap aturan (satuan asli)
        y_aturan = self.koef @ x_asli + self.konst
        # 4) defuzzifikasi: rata-rata terbobot
        y = float(w_norm @ y_aturan)

        u_fcm = self.keanggotaan_klaster_fcm(x)
        dominan = int(np.argmax(w_norm))
        return {
            "masukan": {kol: float(x_asli[i]) for i, kol in enumerate(self.kolom)},
            "keanggotaan": mu.tolist(),
            "w": w.tolist(),
            "w_norm": w_norm.tolist(),
            "y_aturan": y_aturan.tolist(),
            "prediksi": y,
            "selisih": y - float(x_asli[0]),
            "kategori": self.kategori(y),
            "kategori_hari_ini": self.kategori(float(x_asli[0])),
            "klaster_fcm": None if u_fcm is None else u_fcm.tolist(),
            "aturan_dominan": dominan,
            "pola_dominan": self.pola[dominan]["nama"],
            "peringatan": peringatan,
        }

    # --------------------------------------------------------
    # 2.4 Data untuk tampilan
    # --------------------------------------------------------
    def kurva_keanggotaan(self, titik=160):
        """Kurva Gaussian tiap variabel (sumbu x = satuan asli)."""
        hasil = {}
        for j, kol in enumerate(self.kolom):
            xs = np.linspace(self.batas_min[j], self.batas_maks[j], titik)
            xn = (xs - self.batas_min[j]) / self.rentang[j]
            garis = []
            for i in range(self.k):
                mu = np.exp(-0.5 * ((xn - self.pusat[i, j]) / self.sigma[i, j]) ** 2)
                garis.append({
                    "aturan": f"R{i + 1}",
                    "pola": self.pola[i]["nama"],
                    "warna": self.pola[i]["warna"],
                    "label": self.label[i][j],
                    "x": np.round(xs, 3).tolist(),
                    "y": np.round(mu, 5).tolist(),
                })
            hasil[kol] = {"nama": NAMA_TAMPIL[kol], "min": float(self.batas_min[j]),
                          "maks": float(self.batas_maks[j]), "kurva": garis}
        return hasil

    def ringkasan_aturan(self):
        """Daftar aturan IF-THEN siap tampil."""
        daftar = []
        for i in range(self.k):
            syarat = [{"variabel": NAMA_TAMPIL[kol], "label": self.label[i][j]}
                      for j, kol in enumerate(self.kolom)]
            suku = [{"variabel": NAMA_TAMPIL[kol], "koef": float(self.koef[i, j])}
                    for j, kol in enumerate(self.kolom)]
            daftar.append({
                "nama": f"R{i + 1}",
                "pola": self.pola[i]["nama"],
                "warna": self.pola[i]["warna"],
                "syarat": syarat,
                "suku": suku,
                "konstanta": float(self.konst[i]),
                "pusat": self.pusat_asli[i].round(2).tolist(),
                "sigma": self.sigma_asli[i].round(2).tolist(),
                "pusat_fcm": None if self.pusat_fcm_asli is None else self.pusat_fcm_asli[i].tolist(),
                "sigma_fcm": self.pendukung.get("sigma_fcm_asli", [None] * self.k)[i],
                "jumlah_hari": self.pendukung.get("jumlah_hari_klaster", [None] * self.k)[i],
            })
        return daftar

    def perbandingan_metrik(self):
        """Turunkan angka perbandingan model Hybrid terhadap model lain."""
        akhir = "Sugeno C: Hybrid (ANFIS)"
        if akhir not in self.metrik:
            return []
        rmse_akhir = self.metrik[akhir]["RMSE"]
        hasil = []
        for nama, m in self.metrik.items():
            if nama == akhir:
                continue
            hasil.append({"model": nama,
                          "penurunan_rmse_persen": (m["RMSE"] - rmse_akhir) / m["RMSE"] * 100})
        return hasil
