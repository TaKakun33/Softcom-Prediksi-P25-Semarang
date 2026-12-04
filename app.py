"""
app.py
======
Aplikasi web Flask (satu halaman): Prediksi PM2.5 Besok di Kota Semarang.
Model: Fuzzy Sugeno orde-1 + Fuzzy C-Means + Hybrid Learning (ANFIS).
Mata Kuliah Komputasi Lunak - Informatika Universitas Diponegoro
"""

from pathlib import Path

from flask import Flask, jsonify, redirect, render_template, request, url_for

from mesin_fuzzy import NAMA_TAMPIL, SATUAN, KATEGORI_ISPU, ModelFuzzy

FOLDER_DASAR = Path(__file__).resolve().parent
FOLDER_DATA = FOLDER_DASAR / "data"

app = Flask(__name__, static_folder="public/static")
app.json.ensure_ascii = False

# Model dimuat sekali saat aplikasi dinyalakan
model = ModelFuzzy(FOLDER_DATA / "model_fuzzy.json", FOLDER_DATA / "hasil_pendukung.json")

# Contoh skenario cepat. Nilainya dipilih dari rentang data latih dan dicek langsung ke model,
# supaya PM2.5 besok jatuh di kategori ISPU yang berbeda (Baik, Sedang, Sedang, Tidak Sehat).
# Nilai "Cukup tercemar" sama dengan screenshot di dokumentasi/ dan Subbab 5.4 laporan.
SKENARIO = [
    {"nama": "Udara bersih", "nilai": {"pm25": 8.0, "o3": 80.0, "so2": 3.0}},         # besok ≈ 11,5 -> Baik
    {"nama": "Kondisi tipikal", "nilai": {"pm25": 28.8, "o3": 113.8, "so2": 17.2}},    # besok ≈ 29,0 -> Sedang
    {"nama": "Cukup tercemar", "nilai": {"pm25": 36.2, "o3": 132.4, "so2": 25.7}},   # besok ≈ 34,5 -> Sedang
    {"nama": "Episode polusi", "nilai": {"pm25": 78.0, "o3": 150.0, "so2": 120.0}},    # besok ≈ 59,1 -> Tidak Sehat
]


def konfigurasi_klien():
    """Data ringan untuk JavaScript (dikirim lewat <script type=application/json>)."""
    hybrid = model.metrik.get("Sugeno C: Hybrid (ANFIS)", {})
    return {
        "kolom": model.kolom,
        "nama": NAMA_TAMPIL,
        "satuan": SATUAN,
        "batas_min": model.batas_min.round(2).tolist(),
        "batas_maks": model.batas_maks.round(2).tolist(),
        "aturan": model.ringkasan_aturan(),
        "skenario": SKENARIO,
        "ispu": [{"batas": (None if b == float("inf") else b), "nama": n, "warna": w}
                 for b, n, w, _ in KATEGORI_ISPU],
        "mae": hybrid.get("MAE"),
        "rmse": hybrid.get("RMSE"),
        "r2": hybrid.get("R2"),
    }


@app.route("/")
def halaman_utama():
    return render_template("index.html", konfig=konfigurasi_klien(), skenario=SKENARIO, model=model,
                           pendukung=model.pendukung)


@app.route("/api/prediksi", methods=["POST"])
def api_prediksi():
    """Menerima {pm25, o3, so2} -> mengembalikan seluruh tahap inferensi."""
    masukan = request.get_json(silent=True) or {}
    try:
        return jsonify(model.inferensi(masukan))
    except ValueError as galat:
        return jsonify({"galat": str(galat)}), 400


@app.route("/api/kurva")
def api_kurva():
    return jsonify(model.kurva_keanggotaan())


@app.errorhandler(404)
def tidak_ditemukan(_galat):
    if request.path.startswith("/api/"):
        return jsonify({"galat": "Alamat tidak ditemukan."}), 404
    return redirect(url_for("halaman_utama"))


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=False)
