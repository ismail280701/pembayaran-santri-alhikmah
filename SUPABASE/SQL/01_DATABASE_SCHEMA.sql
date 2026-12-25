-- ============================================================================
-- 01_DATABASE_SCHEMA.sql
-- SISTEM PEMBAYARAN SANTRI - Master Template Multi-Lembaga
-- Prasyarat : Project Supabase baru (PostgreSQL 15+)
-- Cara pakai: Jalankan seluruh isi file ini di Supabase Dashboard -> SQL Editor
--             sebagai urutan PERTAMA (01).
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. PROFIL LEMBAGA & KONFIGURASI UTAMA
CREATE TABLE IF NOT EXISTS public.profil_lembaga (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nama_pesantren TEXT NOT NULL DEFAULT 'Pondok Pesantren',
    subjudul TEXT DEFAULT 'Digitalisasi Administrasi Keuangan Pesantren',
    alamat TEXT DEFAULT '',
    kota TEXT DEFAULT '',
    telepon TEXT DEFAULT '',
    email TEXT DEFAULT '',
    website TEXT DEFAULT '',
    logo_path TEXT DEFAULT '',
    nama_pimpinan TEXT DEFAULT '',
    nama_bendahara TEXT DEFAULT '',
    format_nis TEXT NOT NULL DEFAULT '{TAHUN}{URUT4}',
    format_nomor_transaksi TEXT NOT NULL DEFAULT 'TRX-{YYYYMMDD}-{URUT5}',
    zona_waktu TEXT NOT NULL DEFAULT 'Asia/Jakarta',
    mata_uang TEXT NOT NULL DEFAULT 'IDR',
    setup_selesai BOOLEAN NOT NULL DEFAULT FALSE,
    mode_pemeliharaan BOOLEAN NOT NULL DEFAULT FALSE,
    pesan_pemeliharaan TEXT DEFAULT 'Sistem sedang dalam pemeliharaan terjadwal.',
    versi_aplikasi TEXT NOT NULL DEFAULT '1.0.0',
    konfigurasi_fitur JSONB NOT NULL DEFAULT '{
        "izinkan_pembayaran_sebagian": true,
        "wajib_bukti_transfer": true,
        "otomatis_arsip_alumni": true,
        "batas_peringatan_kapasitas_persen": 80
    }'::jsonb,
    dibuat_pada TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    diperbarui_pada TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. REFERENSI PERAN (5 ROLE UTAMA)
CREATE TABLE IF NOT EXISTS public.peran (
    kode TEXT PRIMARY KEY CHECK (kode IN ('pimpinan', 'admin', 'petugas', 'santri', 'wali')),
    nama_tampil TEXT NOT NULL,
    deskripsi TEXT NOT NULL,
    tingkat INTEGER NOT NULL
);

-- 3. PROFIL PENGGUNA (TERHUBUNG KE AUTH.USERS)
CREATE TABLE IF NOT EXISTS public.profil_pengguna (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    peran_kode TEXT NOT NULL REFERENCES public.peran(kode),
    nama_lengkap TEXT NOT NULL,
    email TEXT NOT NULL,
    no_hp TEXT DEFAULT '',
    foto_path TEXT DEFAULT '',
    aktif BOOLEAN NOT NULL DEFAULT TRUE,
    menu_favorit JSONB NOT NULL DEFAULT '[]'::jsonb,
    pintasan_dashboard JSONB NOT NULL DEFAULT '[]'::jsonb,
    kepadatan_tabel TEXT NOT NULL DEFAULT 'nyaman' CHECK (kepadatan_tabel IN ('ringkas', 'nyaman', 'lega')),
    terakhir_login TIMESTAMPTZ,
    dibuat_pada TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    diperbarui_pada TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. UNDANGAN / AKTIVASI AKUN TERKONTROL (AMAN TANPA SERVICE ROLE DI FRONTEND)
CREATE TABLE IF NOT EXISTS public.undangan_akun (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT NOT NULL,
    peran_kode TEXT NOT NULL REFERENCES public.peran(kode),
    nama_lengkap TEXT NOT NULL,
    kode_aktivasi TEXT NOT NULL UNIQUE,
    referensi_id UUID, -- Opsional: id santri / wali / petugas yang akan ditautkan
    sudah_digunakan BOOLEAN NOT NULL DEFAULT FALSE,
    digunakan_oleh UUID REFERENCES auth.users(id),
    kedaluwarsa_pada TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '7 days'),
    dibuat_oleh UUID REFERENCES auth.users(id),
    dibuat_pada TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. TAHUN AJARAN
CREATE TABLE IF NOT EXISTS public.tahun_ajaran (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kode TEXT NOT NULL UNIQUE,
    nama TEXT NOT NULL,
    tanggal_mulai DATE NOT NULL,
    tanggal_selesai DATE NOT NULL,
    aktif BOOLEAN NOT NULL DEFAULT FALSE,
    terkunci BOOLEAN NOT NULL DEFAULT FALSE,
    dibuat_pada TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (tanggal_selesai >= tanggal_mulai)
);

-- 6. KELAS & KAMAR
CREATE TABLE IF NOT EXISTS public.kelas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nama TEXT NOT NULL UNIQUE,
    tingkat TEXT DEFAULT '',
    wali_kelas TEXT DEFAULT '',
    kapasitas INTEGER DEFAULT 30 CHECK (kapasitas > 0),
    aktif BOOLEAN NOT NULL DEFAULT TRUE,
    dibuat_pada TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.kamar (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nama TEXT NOT NULL UNIQUE,
    gedung TEXT DEFAULT '',
    musyrif TEXT DEFAULT '',
    kapasitas INTEGER DEFAULT 20 CHECK (kapasitas > 0),
    aktif BOOLEAN NOT NULL DEFAULT TRUE,
    dibuat_pada TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. DATA SANTRI (QR TOKEN ACAK, TIDAK MEMUAT DATA KEUANGAN TERBUKA)
CREATE TABLE IF NOT EXISTS public.santri (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nis TEXT NOT NULL UNIQUE,
    nik TEXT UNIQUE,
    nama_lengkap TEXT NOT NULL,
    jenis_kelamin TEXT NOT NULL CHECK (jenis_kelamin IN ('L', 'P')),
    tempat_lahir TEXT DEFAULT '',
    tanggal_lahir DATE,
    kelas_id UUID REFERENCES public.kelas(id) ON DELETE SET NULL,
    kamar_id UUID REFERENCES public.kamar(id) ON DELETE SET NULL,
    alamat TEXT DEFAULT '',
    nama_ayah TEXT DEFAULT '',
    nama_ibu TEXT DEFAULT '',
    no_hp_wali TEXT DEFAULT '',
    foto_path TEXT DEFAULT '',
    qr_token UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
    status TEXT NOT NULL DEFAULT 'aktif' CHECK (status IN ('aktif', 'nonaktif', 'alumni')),
    tanggal_masuk DATE DEFAULT CURRENT_DATE,
    tanggal_keluar DATE,
    pengguna_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
    catatan TEXT DEFAULT '',
    dibuat_pada TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    diperbarui_pada TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. WALI SANTRI & RELASI WALI-SANTRI
CREATE TABLE IF NOT EXISTS public.wali_santri (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    pengguna_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
    nama_lengkap TEXT NOT NULL,
    hubungan TEXT NOT NULL DEFAULT 'Orang Tua' CHECK (hubungan IN ('Ayah', 'Ibu', 'Wali', 'Orang Tua', 'Saudara')),
    no_hp TEXT NOT NULL,
    email TEXT DEFAULT '',
    alamat TEXT DEFAULT '',
    dibuat_pada TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    diperbarui_pada TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.relasi_wali_santri (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    wali_id UUID NOT NULL REFERENCES public.wali_santri(id) ON DELETE CASCADE,
    santri_id UUID NOT NULL REFERENCES public.santri(id) ON DELETE CASCADE,
    utama BOOLEAN NOT NULL DEFAULT TRUE,
    dibuat_pada TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (wali_id, santri_id)
);

-- 9. PETUGAS & SHIFT KERJA
CREATE TABLE IF NOT EXISTS public.petugas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    pengguna_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
    kode_petugas TEXT NOT NULL UNIQUE,
    jabatan TEXT NOT NULL DEFAULT 'Petugas Pembayaran',
    jadwal_kerja TEXT DEFAULT 'Senin - Sabtu (08:00 - 15:00)',
    saldo_tunai NUMERIC(15, 2) NOT NULL DEFAULT 0 CHECK (saldo_tunai >= 0),
    batas_saldo_tunai NUMERIC(15, 2) NOT NULL DEFAULT 10000000,
    aktif BOOLEAN NOT NULL DEFAULT TRUE,
    dibuat_pada TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    diperbarui_pada TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.shift_petugas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    petugas_id UUID NOT NULL REFERENCES public.petugas(id) ON DELETE CASCADE,
    waktu_mulai TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    waktu_selesai TIMESTAMPTZ,
    saldo_awal NUMERIC(15, 2) NOT NULL DEFAULT 0,
    saldo_akhir NUMERIC(15, 2),
    status TEXT NOT NULL DEFAULT 'buka' CHECK (status IN ('buka', 'tutup')),
    catatan TEXT DEFAULT ''
);

-- 10. JENIS PEMBAYARAN & PERIODE PEMBAYARAN
CREATE TABLE IF NOT EXISTS public.jenis_pembayaran (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kode TEXT NOT NULL UNIQUE,
    nama TEXT NOT NULL,
    kategori TEXT NOT NULL CHECK (kategori IN ('spp', 'makan', 'ujian', 'pembangunan', 'kegiatan', 'pendaftaran', 'custom')),
    sifat TEXT NOT NULL CHECK (sifat IN ('bulanan', 'non_bulanan')),
    nominal_default NUMERIC(15, 2) NOT NULL DEFAULT 0 CHECK (nominal_default >= 0),
    otomatis_bulanan BOOLEAN NOT NULL DEFAULT FALSE,
    wajib BOOLEAN NOT NULL DEFAULT TRUE,
    deskripsi TEXT DEFAULT '',
    aktif BOOLEAN NOT NULL DEFAULT TRUE,
    dibuat_pada TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.periode_pembayaran (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tahun_ajaran_id UUID NOT NULL REFERENCES public.tahun_ajaran(id) ON DELETE RESTRICT,
    nama TEXT NOT NULL, -- Contoh: Juli 2026, Semester Ganjil 2026/2027
    bulan INTEGER CHECK (bulan BETWEEN 1 AND 12),
    tahun INTEGER NOT NULL,
    urutan INTEGER NOT NULL DEFAULT 1,
    tanggal_jatuh_tempo DATE NOT NULL,
    terkunci BOOLEAN NOT NULL DEFAULT FALSE,
    dibuat_pada TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tahun_ajaran_id, nama)
);

-- 11. TAGIHAN & DETAIL TAGIHAN
CREATE TABLE IF NOT EXISTS public.tagihan (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kode_tagihan TEXT NOT NULL UNIQUE,
    santri_id UUID NOT NULL REFERENCES public.santri(id) ON DELETE RESTRICT,
    jenis_pembayaran_id UUID NOT NULL REFERENCES public.jenis_pembayaran(id) ON DELETE RESTRICT,
    periode_id UUID REFERENCES public.periode_pembayaran(id) ON DELETE RESTRICT,
    tahun_ajaran_id UUID NOT NULL REFERENCES public.tahun_ajaran(id) ON DELETE RESTRICT,
    nominal_awal NUMERIC(15, 2) NOT NULL CHECK (nominal_awal >= 0),
    diskon NUMERIC(15, 2) NOT NULL DEFAULT 0 CHECK (diskon >= 0),
    total_wajib NUMERIC(15, 2) GENERATED ALWAYS AS (GREATEST(nominal_awal - diskon, 0)) STORED,
    total_terbayar NUMERIC(15, 2) NOT NULL DEFAULT 0 CHECK (total_terbayar >= 0),
    status TEXT NOT NULL DEFAULT 'belum_bayar' CHECK (status IN ('belum_bayar', 'sebagian', 'lunas', 'dibebaskan', 'dibatalkan')),
    tanggal_jatuh_tempo DATE,
    alasan_diskon TEXT DEFAULT '',
    diotorisasi_oleh UUID REFERENCES auth.users(id),
    catatan TEXT DEFAULT '',
    dibuat_pada TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    diperbarui_pada TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.detail_tagihan (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tagihan_id UUID NOT NULL REFERENCES public.tagihan(id) ON DELETE CASCADE,
    keterangan TEXT NOT NULL,
    nominal NUMERIC(15, 2) NOT NULL,
    tipe TEXT NOT NULL DEFAULT 'pokok' CHECK (tipe IN ('pokok', 'tambahan', 'diskon', 'pembebasan', 'koreksi')),
    dibuat_oleh UUID REFERENCES auth.users(id),
    dibuat_pada TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. METODE PEMBAYARAN, TRANSAKSI, ALOKASI, DAN BUKTI TRANSFER
CREATE TABLE IF NOT EXISTS public.metode_pembayaran (
    kode TEXT PRIMARY KEY CHECK (kode IN ('tunai', 'transfer', 'qris_manual')),
    nama TEXT NOT NULL,
    keterangan TEXT DEFAULT '',
    aktif BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS public.transaksi_pembayaran (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nomor_transaksi TEXT NOT NULL UNIQUE,
    idempotency_key UUID NOT NULL UNIQUE, -- Pencegahan transaksi ganda
    santri_id UUID NOT NULL REFERENCES public.santri(id) ON DELETE RESTRICT,
    petugas_id UUID REFERENCES public.petugas(id) ON DELETE RESTRICT,
    diinput_oleh UUID NOT NULL REFERENCES auth.users(id),
    metode_kode TEXT NOT NULL REFERENCES public.metode_pembayaran(kode),
    total_bayar NUMERIC(15, 2) NOT NULL CHECK (total_bayar > 0),
    status TEXT NOT NULL DEFAULT 'berhasil' CHECK (status IN ('berhasil', 'menunggu_verifikasi', 'dibatalkan', 'ditolak')),
    waktu_transaksi TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    catatan TEXT DEFAULT '',
    dibatalkan_oleh UUID REFERENCES auth.users(id),
    alasan_batal TEXT DEFAULT '',
    waktu_batal TIMESTAMPTZ,
    dibuat_pada TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.alokasi_pembayaran (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaksi_id UUID NOT NULL REFERENCES public.transaksi_pembayaran(id) ON DELETE RESTRICT,
    tagihan_id UUID NOT NULL REFERENCES public.tagihan(id) ON DELETE RESTRICT,
    nominal_alokasi NUMERIC(15, 2) NOT NULL CHECK (nominal_alokasi > 0),
    dibuat_pada TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.bukti_transfer (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaksi_id UUID REFERENCES public.transaksi_pembayaran(id) ON DELETE CASCADE,
    santri_id UUID NOT NULL REFERENCES public.santri(id) ON DELETE RESTRICT,
    diunggah_oleh UUID NOT NULL REFERENCES auth.users(id),
    bank_pengirim TEXT NOT NULL,
    nama_pengirim TEXT NOT NULL,
    nominal_transfer NUMERIC(15, 2) NOT NULL CHECK (nominal_transfer > 0),
    tanggal_transfer DATE NOT NULL,
    file_path TEXT NOT NULL, -- Path di private bucket bukti-transfer
    status_verifikasi TEXT NOT NULL DEFAULT 'menunggu' CHECK (status_verifikasi IN ('menunggu', 'disetujui', 'ditolak')),
    diverifikasi_oleh UUID REFERENCES auth.users(id),
    waktu_verifikasi TIMESTAMPTZ,
    catatan TEXT DEFAULT '',
    dibuat_pada TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. KAS KEUANGAN & SETORAN BERJENJANG (PETUGAS -> ADMIN -> PIMPINAN)
CREATE TABLE IF NOT EXISTS public.kas_keuangan (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kode_kas TEXT NOT NULL UNIQUE,
    jenis TEXT NOT NULL CHECK (jenis IN ('masuk', 'keluar')),
    kategori TEXT NOT NULL, -- contoh: pembayaran_santri, operasional, listrik, konsumsi, setoran
    nominal NUMERIC(15, 2) NOT NULL CHECK (nominal > 0),
    metode_kode TEXT NOT NULL REFERENCES public.metode_pembayaran(kode),
    referensi_transaksi_id UUID REFERENCES public.transaksi_pembayaran(id),
    keterangan TEXT NOT NULL,
    tanggal_kas DATE NOT NULL DEFAULT CURRENT_DATE,
    dibuat_oleh UUID NOT NULL REFERENCES auth.users(id),
    dibuat_pada TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.setoran (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nomor_setoran TEXT NOT NULL UNIQUE,
    tipe_setoran TEXT NOT NULL CHECK (tipe_setoran IN ('petugas_ke_admin', 'admin_ke_pimpinan')),
    penyetor_id UUID NOT NULL REFERENCES auth.users(id),
    penerima_id UUID REFERENCES auth.users(id),
    nominal_sistem NUMERIC(15, 2) NOT NULL CHECK (nominal_sistem >= 0),
    nominal_fisik NUMERIC(15, 2) NOT NULL CHECK (nominal_fisik >= 0),
    selisih NUMERIC(15, 2) GENERATED ALWAYS AS (nominal_fisik - nominal_sistem) STORED,
    bukti_path TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'menunggu' CHECK (status IN ('menunggu', 'terverifikasi', 'ditolak')),
    catatan TEXT DEFAULT '',
    waktu_setor TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    waktu_verifikasi TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.detail_setoran (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    setoran_id UUID NOT NULL REFERENCES public.setoran(id) ON DELETE CASCADE,
    transaksi_id UUID REFERENCES public.transaksi_pembayaran(id),
    nominal NUMERIC(15, 2) NOT NULL CHECK (nominal > 0)
);

-- 14. PENGAJUAN PERSETUJUAN (OTORISASI PEMBATALAN, PEMBEBASAN, KOREKSI WALI)
CREATE TABLE IF NOT EXISTS public.pengajuan_persetujuan (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tipe TEXT NOT NULL CHECK (tipe IN ('batal_transaksi', 'pembebasan_tagihan', 'koreksi_pembayaran')),
    referensi_id UUID NOT NULL, -- id transaksi atau id tagihan
    santri_id UUID REFERENCES public.santri(id),
    diajukan_oleh UUID NOT NULL REFERENCES auth.users(id),
    alasan TEXT NOT NULL,
    data_usulan JSONB DEFAULT '{}'::jsonb,
    status TEXT NOT NULL DEFAULT 'menunggu' CHECK (status IN ('menunggu', 'disetujui', 'ditolak')),
    diproses_oleh UUID REFERENCES auth.users(id),
    catatan_pemroses TEXT DEFAULT '',
    waktu_pengajuan TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    waktu_proses TIMESTAMPTZ
);

-- 15. PENGATURAN PRINTER & RIWAYAT CETAK BUKU PEMBAYARAN
CREATE TABLE IF NOT EXISTS public.pengaturan_printer (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nama_profil TEXT NOT NULL UNIQUE,
    aktif BOOLEAN NOT NULL DEFAULT FALSE,
    lebar_buku_mm NUMERIC(6, 2) NOT NULL DEFAULT 148.00, -- Default A5
    tinggi_buku_mm NUMERIC(6, 2) NOT NULL DEFAULT 210.00,
    margin_atas_mm NUMERIC(5, 2) NOT NULL DEFAULT 10.00,
    margin_bawah_mm NUMERIC(5, 2) NOT NULL DEFAULT 10.00,
    margin_kiri_mm NUMERIC(5, 2) NOT NULL DEFAULT 10.00,
    margin_kanan_mm NUMERIC(5, 2) NOT NULL DEFAULT 10.00,
    offset_x_mm NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
    offset_y_mm NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
    ukuran_font_pt NUMERIC(4, 1) NOT NULL DEFAULT 9.5,
    baris_per_halaman INTEGER NOT NULL DEFAULT 20 CHECK (baris_per_halaman BETWEEN 5 AND 50),
    tampilkan_header_kolom BOOLEAN NOT NULL DEFAULT TRUE,
    catatan_printer TEXT DEFAULT '',
    diperbarui_pada TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.riwayat_cetak (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    santri_id UUID NOT NULL REFERENCES public.santri(id) ON DELETE RESTRICT,
    transaksi_id UUID REFERENCES public.transaksi_pembayaran(id),
    jenis_cetak TEXT NOT NULL CHECK (jenis_cetak IN ('identitas', 'transaksi', 'riwayat', 'kalibrasi')),
    halaman_buku INTEGER DEFAULT 1,
    baris_mulai INTEGER DEFAULT 1,
    profil_printer_id UUID REFERENCES public.pengaturan_printer(id),
    dicetak_oleh UUID NOT NULL REFERENCES auth.users(id),
    waktu_cetak TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 16. AUDIT LOG, NOTIFIKASI, ARSIP, LOG ERROR, BACKUP METADATA
CREATE TABLE IF NOT EXISTS public.audit_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    pelaku_id UUID REFERENCES auth.users(id),
    pelaku_nama TEXT DEFAULT 'Sistem',
    pelaku_peran TEXT DEFAULT 'sistem',
    aksi TEXT NOT NULL, -- INSERT, UPDATE, CANCEL, VERIFY, APPROVE, LOGIN, CONFIG
    nama_tabel TEXT NOT NULL,
    id_rekaman TEXT DEFAULT '',
    nilai_sebelum JSONB,
    nilai_sesudah JSONB,
    keterangan TEXT DEFAULT '',
    waktu TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.notifikasi (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    penerima_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    target_peran TEXT REFERENCES public.peran(kode),
    kategori TEXT NOT NULL CHECK (kategori IN ('tagihan', 'pembayaran', 'tunggakan', 'setoran', 'verifikasi', 'pembatalan', 'akun', 'sistem')),
    judul TEXT NOT NULL,
    pesan TEXT NOT NULL,
    tautan_menu TEXT DEFAULT 'dashboard',
    sudah_dibaca BOOLEAN NOT NULL DEFAULT FALSE,
    dibuat_pada TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.arsip_santri (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    santri_id UUID NOT NULL UNIQUE REFERENCES public.santri(id) ON DELETE RESTRICT,
    nis TEXT NOT NULL,
    nama_lengkap TEXT NOT NULL,
    status_akhir TEXT NOT NULL CHECK (status_akhir IN ('nonaktif', 'alumni')),
    snapshot_ringkasan JSONB NOT NULL DEFAULT '{}'::jsonb,
    diarsipkan_oleh UUID REFERENCES auth.users(id),
    waktu_arsip TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.log_kesalahan_sistem (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    pengguna_id UUID REFERENCES auth.users(id),
    modul TEXT NOT NULL,
    pesan_error TEXT NOT NULL,
    detail JSONB DEFAULT '{}'::jsonb,
    waktu TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.metadata_backup (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    jenis TEXT NOT NULL CHECK (jenis IN ('ekspor_json', 'ekspor_csv', 'pemulihan')),
    nama_file TEXT NOT NULL,
    jumlah_tabel INTEGER NOT NULL DEFAULT 0,
    ukuran_byte BIGINT DEFAULT 0,
    dibuat_oleh UUID NOT NULL REFERENCES auth.users(id),
    catatan TEXT DEFAULT '',
    waktu TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 17. INDEKS PERFORMA
CREATE INDEX IF NOT EXISTS idx_santri_nis ON public.santri(nis);
CREATE INDEX IF NOT EXISTS idx_santri_nama ON public.santri(nama_lengkap);
CREATE INDEX IF NOT EXISTS idx_santri_status ON public.santri(status);
CREATE INDEX IF NOT EXISTS idx_santri_qr_token ON public.santri(qr_token);
CREATE INDEX IF NOT EXISTS idx_tagihan_santri_status ON public.tagihan(santri_id, status);
CREATE INDEX IF NOT EXISTS idx_tagihan_periode ON public.tagihan(periode_id);
CREATE INDEX IF NOT EXISTS idx_transaksi_santri_waktu ON public.transaksi_pembayaran(santri_id, waktu_transaksi DESC);
CREATE INDEX IF NOT EXISTS idx_transaksi_petugas_waktu ON public.transaksi_pembayaran(petugas_id, waktu_transaksi DESC);
CREATE INDEX IF NOT EXISTS idx_alokasi_transaksi ON public.alokasi_pembayaran(transaksi_id);
CREATE INDEX IF NOT EXISTS idx_alokasi_tagihan ON public.alokasi_pembayaran(tagihan_id);
CREATE INDEX IF NOT EXISTS idx_kas_tanggal ON public.kas_keuangan(tanggal_kas DESC);
CREATE INDEX IF NOT EXISTS idx_setoran_status ON public.setoran(status, waktu_setor DESC);
CREATE INDEX IF NOT EXISTS idx_notifikasi_penerima ON public.notifikasi(penerima_id, sudah_dibaca, dibuat_pada DESC);
CREATE INDEX IF NOT EXISTS idx_audit_waktu ON public.audit_log(waktu DESC);
