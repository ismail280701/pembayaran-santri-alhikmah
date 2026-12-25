
-- ============================================================================
-- 05_INITIAL_CONFIGURATION.sql
-- SISTEM PEMBAYARAN SANTRI - Data Referensi Awal (Non-Dummy)
-- Prasyarat : 01, 02, 03, dan 04 sudah dijalankan.
-- Cara pakai: Jalankan seluruh isi file ini di Supabase SQL Editor (urutan 05).
-- Catatan   : File ini HANYA mengisi data referensi sistem (peran, metode bayar,
--             profil lembaga default, profil printer default) agar Setup Wizard
--             siap digunakan. TIDAK ADA data santri atau transaksi dummy.
-- ============================================================================

-- 1. REFERENSI 5 ROLE
INSERT INTO public.peran (kode, nama_tampil, deskripsi, tingkat) VALUES
    ('pimpinan', 'Pimpinan / Pengasuh', 'Memantau keseluruhan keuangan, menyetujui otorisasi, dan verifikasi setoran admin.', 1),
    ('admin', 'Admin / Bendahara', 'Mengelola seluruh data operasional, santri, tagihan, kas, laporan, dan printer.', 2),
    ('petugas', 'Petugas Pembayaran', 'Mencari santri, mencatat pembayaran tunai/transfer, setor kas, dan cetak buku.', 3),
    ('santri', 'Santri', 'Melihat profil, tagihan aktif, tunggakan, dan riwayat pembayaran pribadi.', 4),
    ('wali', 'Wali Santri', 'Memantau satu/beberapa anak, mengunduh laporan, dan mengirim konfirmasi transfer.', 5)
ON CONFLICT (kode) DO NOTHING;

-- 2. METODE PEMBAYARAN
INSERT INTO public.metode_pembayaran (kode, nama, keterangan, aktif) VALUES
    ('tunai', 'Tunai (Cash)', 'Pembayaran langsung di loket petugas pesantren.', TRUE),
    ('transfer', 'Transfer Bank', 'Pembayaran via transfer rekening bank pesantren dengan bukti transfer.', TRUE),
    ('qris_manual', 'QRIS Pesantren', 'Pembayaran via QRIS resmi pesantren dengan unggah bukti.', TRUE)
ON CONFLICT (kode) DO NOTHING;

-- 3. PROFIL LEMBAGA AWAL (AKAN DILENGKAPI SAAT SETUP WIZARD)
INSERT INTO public.profil_lembaga (
    nama_pesantren, subjudul, zona_waktu, mata_uang, setup_selesai, versi_aplikasi
)
SELECT
    'Pondok Pesantren (Belum Dikonfigurasi)',
    'Digitalisasi Administrasi Keuangan Pesantren',
    'Asia/Jakarta',
    'IDR',
    FALSE,
    '1.0.0'
WHERE NOT EXISTS (SELECT 1 FROM public.profil_lembaga);

-- 4. PROFIL PENGATURAN PRINTER DEFAULT (BUKU PEMBAYARAN A5 & A4)
INSERT INTO public.pengaturan_printer (
    nama_profil, aktif, lebar_buku_mm, tinggi_buku_mm,
    margin_atas_mm, margin_bawah_mm, margin_kiri_mm, margin_kanan_mm,
    offset_x_mm, offset_y_mm, ukuran_font_pt, baris_per_halaman,
    tampilkan_header_kolom, catatan_printer
) VALUES
    (
        'Buku Pembayaran A5 Standar', TRUE, 148.00, 210.00,
        12.00, 10.00, 12.00, 10.00,
        0.00, 0.00, 9.5, 20,
        TRUE, 'Profil default untuk buku pembayaran ukuran A5 (148 x 210 mm).'
    ),
    (
        'Buku Pembayaran A4 / Folio', FALSE, 210.00, 297.00,
        15.00, 15.00, 15.00, 15.00,
        0.00, 0.00, 10.0, 28,
        TRUE, 'Profil untuk pencetakan pada kertas A4 atau buku besar.'
    )
ON CONFLICT (nama_profil) DO NOTHING;
