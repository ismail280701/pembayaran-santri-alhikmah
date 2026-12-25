-- ============================================================================
-- 03_RLS_POLICIES_STORAGE.sql
-- SISTEM PEMBAYARAN SANTRI - Kebijakan Row Level Security (RLS) & Storage
-- Prasyarat : 01_DATABASE_SCHEMA.sql & 02_FUNCTIONS_RPC_TRIGGERS.sql sudah jalan.
-- Cara pakai: Jalankan seluruh isi file ini di Supabase SQL Editor (urutan 03).
-- ============================================================================

-- 1. AKTIFKAN RLS PADA SELURUH TABEL
ALTER TABLE public.profil_lembaga ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.peran ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profil_pengguna ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.undangan_akun ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tahun_ajaran ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kelas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kamar ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.santri ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wali_santri ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.relasi_wali_santri ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.petugas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shift_petugas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jenis_pembayaran ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.periode_pembayaran ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tagihan ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.detail_tagihan ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.metode_pembayaran ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transaksi_pembayaran ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alokasi_pembayaran ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bukti_transfer ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kas_keuangan ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.setoran ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.detail_setoran ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pengajuan_persetujuan ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pengaturan_printer ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.riwayat_cetak ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifikasi ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arsip_santri ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.log_kesalahan_sistem ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.metadata_backup ENABLE ROW LEVEL SECURITY;

-- 2. KEBIJAKAN TABEL REFERENSI & LEMBAGA
DROP POLICY IF EXISTS "lembaga_baca_publik" ON public.profil_lembaga;
CREATE POLICY "lembaga_baca_publik" ON public.profil_lembaga FOR SELECT USING (TRUE);
DROP POLICY IF EXISTS "lembaga_kelola_admin" ON public.profil_lembaga;
CREATE POLICY "lembaga_kelola_admin" ON public.profil_lembaga FOR ALL
    USING (public.apakah_peran(ARRAY['admin']))
    WITH CHECK (public.apakah_peran(ARRAY['admin']));

DROP POLICY IF EXISTS "peran_baca_semua" ON public.peran;
CREATE POLICY "peran_baca_semua" ON public.peran FOR SELECT USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "metode_baca_semua" ON public.metode_pembayaran;
CREATE POLICY "metode_baca_semua" ON public.metode_pembayaran FOR SELECT USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS "metode_kelola_admin" ON public.metode_pembayaran;
CREATE POLICY "metode_kelola_admin" ON public.metode_pembayaran FOR ALL
    USING (public.apakah_peran(ARRAY['admin']))
    WITH CHECK (public.apakah_peran(ARRAY['admin']));

-- 3. PROFIL PENGGUNA & UNDANGAN
DROP POLICY IF EXISTS "profil_baca_sendiri_atau_staf" ON public.profil_pengguna;
CREATE POLICY "profil_baca_sendiri_atau_staf" ON public.profil_pengguna FOR SELECT
    USING (id = auth.uid() OR public.apakah_peran(ARRAY['admin', 'pimpinan']));
DROP POLICY IF EXISTS "profil_update_sendiri" ON public.profil_pengguna;
CREATE POLICY "profil_update_sendiri" ON public.profil_pengguna FOR UPDATE
    USING (id = auth.uid() OR public.apakah_peran(ARRAY['admin']))
    WITH CHECK (id = auth.uid() OR public.apakah_peran(ARRAY['admin']));
DROP POLICY IF EXISTS "profil_kelola_admin" ON public.profil_pengguna;
CREATE POLICY "profil_kelola_admin" ON public.profil_pengguna FOR INSERT
    WITH CHECK (public.apakah_peran(ARRAY['admin']));

DROP POLICY IF EXISTS "undangan_kelola_admin" ON public.undangan_akun;
CREATE POLICY "undangan_kelola_admin" ON public.undangan_akun FOR ALL
    USING (public.apakah_peran(ARRAY['admin']))
    WITH CHECK (public.apakah_peran(ARRAY['admin']));

-- 4. MASTER AKADEMIK (TAHUN AJARAN, KELAS, KAMAR, JENIS PEMBAYARAN, PERIODE)
DROP POLICY IF EXISTS "ta_baca_autentikasi" ON public.tahun_ajaran;
CREATE POLICY "ta_baca_autentikasi" ON public.tahun_ajaran FOR SELECT USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS "ta_kelola_admin" ON public.tahun_ajaran;
CREATE POLICY "ta_kelola_admin" ON public.tahun_ajaran FOR ALL
    USING (public.apakah_peran(ARRAY['admin'])) WITH CHECK (public.apakah_peran(ARRAY['admin']));

DROP POLICY IF EXISTS "kelas_baca_autentikasi" ON public.kelas;
CREATE POLICY "kelas_baca_autentikasi" ON public.kelas FOR SELECT USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS "kelas_kelola_admin" ON public.kelas;
CREATE POLICY "kelas_kelola_admin" ON public.kelas FOR ALL
    USING (public.apakah_peran(ARRAY['admin'])) WITH CHECK (public.apakah_peran(ARRAY['admin']));

DROP POLICY IF EXISTS "kamar_baca_autentikasi" ON public.kamar;
CREATE POLICY "kamar_baca_autentikasi" ON public.kamar FOR SELECT USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS "kamar_kelola_admin" ON public.kamar;
CREATE POLICY "kamar_kelola_admin" ON public.kamar FOR ALL
    USING (public.apakah_peran(ARRAY['admin'])) WITH CHECK (public.apakah_peran(ARRAY['admin']));

DROP POLICY IF EXISTS "jenis_baca_autentikasi" ON public.jenis_pembayaran;
CREATE POLICY "jenis_baca_autentikasi" ON public.jenis_pembayaran FOR SELECT USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS "jenis_kelola_admin" ON public.jenis_pembayaran;
CREATE POLICY "jenis_kelola_admin" ON public.jenis_pembayaran FOR ALL
    USING (public.apakah_peran(ARRAY['admin'])) WITH CHECK (public.apakah_peran(ARRAY['admin']));

DROP POLICY IF EXISTS "periode_baca_autentikasi" ON public.periode_pembayaran;
CREATE POLICY "periode_baca_autentikasi" ON public.periode_pembayaran FOR SELECT USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS "periode_kelola_admin" ON public.periode_pembayaran;
CREATE POLICY "periode_kelola_admin" ON public.periode_pembayaran FOR ALL
    USING (public.apakah_peran(ARRAY['admin'])) WITH CHECK (public.apakah_peran(ARRAY['admin']));

-- 5. SANTRI, WALI, RELASI, PETUGAS, SHIFT
DROP POLICY IF EXISTS "santri_baca_sesuai_hak" ON public.santri;
CREATE POLICY "santri_baca_sesuai_hak" ON public.santri FOR SELECT
    USING (
        public.apakah_peran(ARRAY['admin', 'pimpinan', 'petugas'])
        OR pengguna_id = auth.uid()
        OR public.apakah_wali_dari_santri(id)
    );
DROP POLICY IF EXISTS "santri_kelola_admin" ON public.santri;
CREATE POLICY "santri_kelola_admin" ON public.santri FOR ALL
    USING (public.apakah_peran(ARRAY['admin'])) WITH CHECK (public.apakah_peran(ARRAY['admin']));

DROP POLICY IF EXISTS "wali_baca_sesuai_hak" ON public.wali_santri;
CREATE POLICY "wali_baca_sesuai_hak" ON public.wali_santri FOR SELECT
    USING (pengguna_id = auth.uid() OR public.apakah_peran(ARRAY['admin', 'pimpinan', 'petugas']));
DROP POLICY IF EXISTS "wali_kelola_admin" ON public.wali_santri;
CREATE POLICY "wali_kelola_admin" ON public.wali_santri FOR ALL
    USING (public.apakah_peran(ARRAY['admin'])) WITH CHECK (public.apakah_peran(ARRAY['admin']));

DROP POLICY IF EXISTS "relasi_wali_baca" ON public.relasi_wali_santri;
CREATE POLICY "relasi_wali_baca" ON public.relasi_wali_santri FOR SELECT
    USING (public.apakah_peran(ARRAY['admin', 'pimpinan', 'petugas']) OR public.apakah_wali_dari_santri(santri_id));
DROP POLICY IF EXISTS "relasi_wali_admin" ON public.relasi_wali_santri;
CREATE POLICY "relasi_wali_admin" ON public.relasi_wali_santri FOR ALL
    USING (public.apakah_peran(ARRAY['admin'])) WITH CHECK (public.apakah_peran(ARRAY['admin']));

DROP POLICY IF EXISTS "petugas_baca" ON public.petugas;
CREATE POLICY "petugas_baca" ON public.petugas FOR SELECT
    USING (pengguna_id = auth.uid() OR public.apakah_peran(ARRAY['admin', 'pimpinan']));
DROP POLICY IF EXISTS "petugas_kelola_admin" ON public.petugas;
CREATE POLICY "petugas_kelola_admin" ON public.petugas FOR ALL
    USING (public.apakah_peran(ARRAY['admin'])) WITH CHECK (public.apakah_peran(ARRAY['admin']));

DROP POLICY IF EXISTS "shift_baca" ON public.shift_petugas;
CREATE POLICY "shift_baca" ON public.shift_petugas FOR SELECT
    USING (
        public.apakah_peran(ARRAY['admin', 'pimpinan'])
        OR EXISTS (SELECT 1 FROM public.petugas p WHERE p.id = petugas_id AND p.pengguna_id = auth.uid())
    );
DROP POLICY IF EXISTS "shift_kelola" ON public.shift_petugas;
CREATE POLICY "shift_kelola" ON public.shift_petugas FOR ALL
    USING (
        public.apakah_peran(ARRAY['admin'])
        OR EXISTS (SELECT 1 FROM public.petugas p WHERE p.id = petugas_id AND p.pengguna_id = auth.uid())
    );

-- 6. TAGIHAN, TRANSAKSI, ALOKASI, BUKTI TRANSFER (TIDAK BOLEH DELETE PERMANEN)
DROP POLICY IF EXISTS "tagihan_baca_sesuai_hak" ON public.tagihan;
CREATE POLICY "tagihan_baca_sesuai_hak" ON public.tagihan FOR SELECT
    USING (
        public.apakah_peran(ARRAY['admin', 'pimpinan', 'petugas'])
        OR public.apakah_santri_sendiri(santri_id)
        OR public.apakah_wali_dari_santri(santri_id)
    );
DROP POLICY IF EXISTS "tagihan_kelola_admin" ON public.tagihan;
CREATE POLICY "tagihan_kelola_admin" ON public.tagihan FOR INSERT
    WITH CHECK (public.apakah_peran(ARRAY['admin']));
CREATE POLICY "tagihan_update_admin" ON public.tagihan FOR UPDATE
    USING (public.apakah_peran(ARRAY['admin'])) WITH CHECK (public.apakah_peran(ARRAY['admin']));

DROP POLICY IF EXISTS "detail_tagihan_baca" ON public.detail_tagihan;
CREATE POLICY "detail_tagihan_baca" ON public.detail_tagihan FOR SELECT
    USING (EXISTS (SELECT 1 FROM public.tagihan t WHERE t.id = tagihan_id));
DROP POLICY IF EXISTS "detail_tagihan_admin" ON public.detail_tagihan;
CREATE POLICY "detail_tagihan_admin" ON public.detail_tagihan FOR INSERT
    WITH CHECK (public.apakah_peran(ARRAY['admin']));

DROP POLICY IF EXISTS "transaksi_baca_sesuai_hak" ON public.transaksi_pembayaran;
CREATE POLICY "transaksi_baca_sesuai_hak" ON public.transaksi_pembayaran FOR SELECT
    USING (
        public.apakah_peran(ARRAY['admin', 'pimpinan'])
        OR (public.apakah_peran(ARRAY['petugas']) AND diinput_oleh = auth.uid())
        OR public.apakah_santri_sendiri(santri_id)
        OR public.apakah_wali_dari_santri(santri_id)
    );

DROP POLICY IF EXISTS "alokasi_baca_sesuai_hak" ON public.alokasi_pembayaran;
CREATE POLICY "alokasi_baca_sesuai_hak" ON public.alokasi_pembayaran FOR SELECT
    USING (EXISTS (SELECT 1 FROM public.transaksi_pembayaran tp WHERE tp.id = transaksi_id));

DROP POLICY IF EXISTS "bukti_baca_sesuai_hak" ON public.bukti_transfer;
CREATE POLICY "bukti_baca_sesuai_hak" ON public.bukti_transfer FOR SELECT
    USING (
        public.apakah_peran(ARRAY['admin', 'pimpinan', 'petugas'])
        OR diunggah_oleh = auth.uid()
        OR public.apakah_wali_dari_santri(santri_id)
    );

-- 7. KAS, SETORAN, PENGAJUAN PERSETUJUAN
DROP POLICY IF EXISTS "kas_baca_staf" ON public.kas_keuangan;
CREATE POLICY "kas_baca_staf" ON public.kas_keuangan FOR SELECT
    USING (public.apakah_peran(ARRAY['admin', 'pimpinan', 'petugas']));
DROP POLICY IF EXISTS "kas_kelola_admin" ON public.kas_keuangan;
CREATE POLICY "kas_kelola_admin" ON public.kas_keuangan FOR INSERT
    WITH CHECK (public.apakah_peran(ARRAY['admin']));

DROP POLICY IF EXISTS "setoran_baca_staf" ON public.setoran;
CREATE POLICY "setoran_baca_staf" ON public.setoran FOR SELECT
    USING (public.apakah_peran(ARRAY['admin', 'pimpinan']) OR penyetor_id = auth.uid());

DROP POLICY IF EXISTS "detail_setoran_baca" ON public.detail_setoran;
CREATE POLICY "detail_setoran_baca" ON public.detail_setoran FOR SELECT
    USING (EXISTS (SELECT 1 FROM public.setoran s WHERE s.id = setoran_id));

DROP POLICY IF EXISTS "pengajuan_baca" ON public.pengajuan_persetujuan;
CREATE POLICY "pengajuan_baca" ON public.pengajuan_persetujuan FOR SELECT
    USING (public.apakah_peran(ARRAY['admin', 'pimpinan']) OR diajukan_oleh = auth.uid());
DROP POLICY IF EXISTS "pengajuan_buat" ON public.pengajuan_persetujuan;
CREATE POLICY "pengajuan_buat" ON public.pengajuan_persetujuan FOR INSERT
    WITH CHECK (auth.uid() IS NOT NULL AND diajukan_oleh = auth.uid());
DROP POLICY IF EXISTS "pengajuan_proses" ON public.pengajuan_persetujuan;
CREATE POLICY "pengajuan_proses" ON public.pengajuan_persetujuan FOR UPDATE
    USING (public.apakah_peran(ARRAY['admin', 'pimpinan']));

-- 8. PRINTER, AUDIT, NOTIFIKASI, ARSIP, LOG, BACKUP
DROP POLICY IF EXISTS "printer_baca_staf" ON public.pengaturan_printer;
CREATE POLICY "printer_baca_staf" ON public.pengaturan_printer FOR SELECT
    USING (public.apakah_peran(ARRAY['admin', 'pimpinan', 'petugas']));
DROP POLICY IF EXISTS "printer_kelola_admin" ON public.pengaturan_printer;
CREATE POLICY "printer_kelola_admin" ON public.pengaturan_printer FOR ALL
    USING (public.apakah_peran(ARRAY['admin'])) WITH CHECK (public.apakah_peran(ARRAY['admin']));

DROP POLICY IF EXISTS "riwayat_cetak_baca" ON public.riwayat_cetak;
CREATE POLICY "riwayat_cetak_baca" ON public.riwayat_cetak FOR SELECT
    USING (public.apakah_peran(ARRAY['admin', 'pimpinan', 'petugas']));
DROP POLICY IF EXISTS "riwayat_cetak_insert" ON public.riwayat_cetak;
CREATE POLICY "riwayat_cetak_insert" ON public.riwayat_cetak FOR INSERT
    WITH CHECK (public.apakah_peran(ARRAY['admin', 'petugas']));

DROP POLICY IF EXISTS "audit_baca_admin_pimpinan" ON public.audit_log;
CREATE POLICY "audit_baca_admin_pimpinan" ON public.audit_log FOR SELECT
    USING (public.apakah_peran(ARRAY['admin', 'pimpinan']));

DROP POLICY IF EXISTS "notifikasi_baca_milik_sendiri" ON public.notifikasi;
CREATE POLICY "notifikasi_baca_milik_sendiri" ON public.notifikasi FOR SELECT
    USING (penerima_id = auth.uid() OR target_peran = public.dapatkan_peran_pengguna());
DROP POLICY IF EXISTS "notifikasi_update_baca" ON public.notifikasi;
CREATE POLICY "notifikasi_update_baca" ON public.notifikasi FOR UPDATE
    USING (penerima_id = auth.uid() OR target_peran = public.dapatkan_peran_pengguna());

DROP POLICY IF EXISTS "arsip_baca_staf" ON public.arsip_santri;
CREATE POLICY "arsip_baca_staf" ON public.arsip_santri FOR SELECT
    USING (public.apakah_peran(ARRAY['admin', 'pimpinan']));

DROP POLICY IF EXISTS "log_error_insert" ON public.log_kesalahan_sistem;
CREATE POLICY "log_error_insert" ON public.log_kesalahan_sistem FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS "log_error_baca_admin" ON public.log_kesalahan_sistem;
CREATE POLICY "log_error_baca_admin" ON public.log_kesalahan_sistem FOR SELECT
    USING (public.apakah_peran(ARRAY['admin', 'pimpinan']));

DROP POLICY IF EXISTS "backup_kelola_admin" ON public.metadata_backup;
CREATE POLICY "backup_kelola_admin" ON public.metadata_backup FOR ALL
    USING (public.apakah_peran(ARRAY['admin', 'pimpinan']))
    WITH CHECK (public.apakah_peran(ARRAY['admin']));

-- 9. PRIVATE STORAGE BUCKETS & KEBIJAKAN AKSES FILE
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
    ('foto-santri', 'foto-santri', FALSE, 2097152, ARRAY['image/jpeg', 'image/png', 'image/webp']),
    ('bukti-transfer', 'bukti-transfer', FALSE, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
    ('aset-lembaga', 'aset-lembaga', FALSE, 2097152, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'])
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "storage_foto_santri_baca" ON storage.objects;
CREATE POLICY "storage_foto_santri_baca" ON storage.objects FOR SELECT
    USING (bucket_id = 'foto-santri' AND auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS "storage_foto_santri_tulis" ON storage.objects;
CREATE POLICY "storage_foto_santri_tulis" ON storage.objects FOR INSERT
    WITH CHECK (bucket_id = 'foto-santri' AND public.apakah_peran(ARRAY['admin', 'petugas']));

DROP POLICY IF EXISTS "storage_bukti_transfer_baca" ON storage.objects;
CREATE POLICY "storage_bukti_transfer_baca" ON storage.objects FOR SELECT
    USING (
        bucket_id = 'bukti-transfer'
        AND (public.apakah_peran(ARRAY['admin', 'pimpinan', 'petugas']) OR owner = auth.uid())
    );
DROP POLICY IF EXISTS "storage_bukti_transfer_tulis" ON storage.objects;
CREATE POLICY "storage_bukti_transfer_tulis" ON storage.objects FOR INSERT
    WITH CHECK (
        bucket_id = 'bukti-transfer'
        AND public.apakah_peran(ARRAY['admin', 'petugas', 'wali'])
    );

DROP POLICY IF EXISTS "storage_aset_lembaga_baca" ON storage.objects;
CREATE POLICY "storage_aset_lembaga_baca" ON storage.objects FOR SELECT
    USING (bucket_id = 'aset-lembaga' AND auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS "storage_aset_lembaga_tulis" ON storage.objects;
CREATE POLICY "storage_aset_lembaga_tulis" ON storage.objects FOR INSERT
    WITH CHECK (bucket_id = 'aset-lembaga' AND public.apakah_peran(ARRAY['admin']));
