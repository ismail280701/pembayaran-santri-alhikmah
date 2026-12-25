-- ============================================================================
-- 02_FUNCTIONS_RPC_TRIGGERS.sql
-- SISTEM PEMBAYARAN SANTRI - Fungsi Keamanan, RPC Transaksi Atomik & Trigger
-- Prasyarat : 01_DATABASE_SCHEMA.sql sudah dijalankan dengan sukses.
-- Cara pakai: Jalankan seluruh isi file ini di Supabase SQL Editor (urutan 02).
-- ============================================================================

-- 1. FUNGSI HELPER PERAN & AKSES (DIGUNAKAN OLEH RLS & RPC)
CREATE OR REPLACE FUNCTION public.dapatkan_peran_pengguna()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT peran_kode
    FROM public.profil_pengguna
    WHERE id = auth.uid() AND aktif = TRUE
    LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.apakah_peran(daftar_peran TEXT[])
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profil_pengguna
        WHERE id = auth.uid()
          AND aktif = TRUE
          AND peran_kode = ANY(daftar_peran)
    );
$$;

CREATE OR REPLACE FUNCTION public.apakah_wali_dari_santri(p_santri_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.relasi_wali_santri r
        JOIN public.wali_santri w ON w.id = r.wali_id
        WHERE r.santri_id = p_santri_id
          AND w.pengguna_id = auth.uid()
    );
$$;

CREATE OR REPLACE FUNCTION public.apakah_santri_sendiri(p_santri_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.santri s
        WHERE s.id = p_santri_id
          AND s.pengguna_id = auth.uid()
    );
$$;

-- 2. TRIGGER TIMESTAMP OTOMATIS
CREATE OR REPLACE FUNCTION public.set_diperbarui_pada()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.diperbarui_pada = NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profil_lembaga_updated ON public.profil_lembaga;
CREATE TRIGGER trg_profil_lembaga_updated
BEFORE UPDATE ON public.profil_lembaga
FOR EACH ROW EXECUTE FUNCTION public.set_diperbarui_pada();

DROP TRIGGER IF EXISTS trg_profil_pengguna_updated ON public.profil_pengguna;
CREATE TRIGGER trg_profil_pengguna_updated
BEFORE UPDATE ON public.profil_pengguna
FOR EACH ROW EXECUTE FUNCTION public.set_diperbarui_pada();

DROP TRIGGER IF EXISTS trg_santri_updated ON public.santri;
CREATE TRIGGER trg_santri_updated
BEFORE UPDATE ON public.santri
FOR EACH ROW EXECUTE FUNCTION public.set_diperbarui_pada();

DROP TRIGGER IF EXISTS trg_tagihan_updated ON public.tagihan;
CREATE TRIGGER trg_tagihan_updated
BEFORE UPDATE ON public.tagihan
FOR EACH ROW EXECUTE FUNCTION public.set_diperbarui_pada();

-- 3. FUNGSI PENCATAT AUDIT LOG AMAN
CREATE OR REPLACE FUNCTION public.catat_audit(
    p_aksi TEXT,
    p_nama_tabel TEXT,
    p_id_rekaman TEXT,
    p_sebelum JSONB,
    p_sesudah JSONB,
    p_keterangan TEXT DEFAULT ''
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_nama TEXT := 'Sistem';
    v_peran TEXT := 'sistem';
BEGIN
    IF auth.uid() IS NOT NULL THEN
        SELECT nama_lengkap, peran_kode
        INTO v_nama, v_peran
        FROM public.profil_pengguna
        WHERE id = auth.uid();
    END IF;

    INSERT INTO public.audit_log (
        pelaku_id, pelaku_nama, pelaku_peran, aksi, nama_tabel,
        id_rekaman, nilai_sebelum, nilai_sesudah, keterangan
    ) VALUES (
        auth.uid(), COALESCE(v_nama, 'Pengguna'), COALESCE(v_peran, 'unknown'),
        p_aksi, p_nama_tabel, p_id_rekaman, p_sebelum, p_sesudah, p_keterangan
    );
END;
$$;

-- 4. TRIGGER ARSIP OTOMATIS SANTRI NONAKTIF / ALUMNI TANPA HAPUS TRANSAKSI
CREATE OR REPLACE FUNCTION public.otomatis_arsip_santri()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_ringkasan JSONB;
BEGIN
    IF NEW.status IN ('nonaktif', 'alumni') AND OLD.status = 'aktif' THEN
        SELECT jsonb_build_object(
            'total_tagihan', COALESCE(SUM(total_wajib), 0),
            'total_terbayar', COALESCE(SUM(total_terbayar), 0),
            'sisa_tunggakan', COALESCE(SUM(GREATEST(total_wajib - total_terbayar, 0)), 0)
        )
        INTO v_ringkasan
        FROM public.tagihan
        WHERE santri_id = NEW.id AND status <> 'dibatalkan';

        INSERT INTO public.arsip_santri (
            santri_id, nis, nama_lengkap, status_akhir, snapshot_ringkasan, diarsipkan_oleh
        ) VALUES (
            NEW.id, NEW.nis, NEW.nama_lengkap, NEW.status, v_ringkasan, auth.uid()
        )
        ON CONFLICT (santri_id) DO UPDATE SET
            status_akhir = EXCLUDED.status_akhir,
            snapshot_ringkasan = EXCLUDED.snapshot_ringkasan,
            waktu_arsip = NOW();

        PERFORM public.catat_audit(
            'ARCHIVE', 'santri', NEW.id::text,
            to_jsonb(OLD), to_jsonb(NEW),
            'Santri otomatis diarsipkan dengan status: ' || NEW.status
        );
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_arsip_santri ON public.santri;
CREATE TRIGGER trg_arsip_santri
AFTER UPDATE OF status ON public.santri
FOR EACH ROW EXECUTE FUNCTION public.otomatis_arsip_santri();

-- 5. GENERATOR NOMOR TRANSAKSI & NOMOR SETORAN
CREATE OR REPLACE FUNCTION public.buat_nomor_transaksi()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_tanggal TEXT := TO_CHAR(NOW() AT TIME ZONE 'Asia/Jakarta', 'YYYYMMDD');
    v_urut INTEGER;
BEGIN
    SELECT COUNT(*) + 1 INTO v_urut
    FROM public.transaksi_pembayaran
    WHERE TO_CHAR(waktu_transaksi AT TIME ZONE 'Asia/Jakarta', 'YYYYMMDD') = v_tanggal;

    RETURN 'TRX-' || v_tanggal || '-' || LPAD(v_urut::TEXT, 5, '0');
END;
$$;

-- 6. RPC: PEMBUATAN TAGIHAN MASSAL / INDIVIDUAL ATOMIK
CREATE OR REPLACE FUNCTION public.buat_tagihan_massal(
    p_jenis_pembayaran_id UUID,
    p_tahun_ajaran_id UUID,
    p_periode_id UUID,
    p_nominal NUMERIC,
    p_tanggal_jatuh_tempo DATE,
    p_santri_ids UUID[] DEFAULT NULL,
    p_kelas_id UUID DEFAULT NULL,
    p_catatan TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_santri RECORD;
    v_dibuat INTEGER := 0;
    v_dilewati INTEGER := 0;
    v_kode TEXT;
    v_terkunci BOOLEAN := FALSE;
    v_tagihan_id UUID;
BEGIN
    IF NOT public.apakah_peran(ARRAY['admin']) THEN
        RAISE EXCEPTION 'Akses ditolak: Hanya Admin yang dapat membuat tagihan.';
    END IF;

    IF p_nominal < 0 THEN
        RAISE EXCEPTION 'Nominal tagihan tidak boleh negatif.';
    END IF;

    SELECT terkunci INTO v_terkunci FROM public.tahun_ajaran WHERE id = p_tahun_ajaran_id;
    IF COALESCE(v_terkunci, FALSE) THEN
        RAISE EXCEPTION 'Tahun ajaran sudah dikunci. Tagihan baru tidak dapat dibuat.';
    END IF;

    IF p_periode_id IS NOT NULL THEN
        SELECT terkunci INTO v_terkunci FROM public.periode_pembayaran WHERE id = p_periode_id;
        IF COALESCE(v_terkunci, FALSE) THEN
            RAISE EXCEPTION 'Periode pembayaran sudah dikunci.';
        END IF;
    END IF;

    FOR v_santri IN
        SELECT id, nis, pengguna_id
        FROM public.santri
        WHERE status = 'aktif'
          AND (p_santri_ids IS NULL OR id = ANY(p_santri_ids))
          AND (p_kelas_id IS NULL OR kelas_id = p_kelas_id)
    LOOP
        -- Cegah duplikasi tagihan untuk jenis & periode yang sama
        IF EXISTS (
            SELECT 1 FROM public.tagihan
            WHERE santri_id = v_santri.id
              AND jenis_pembayaran_id = p_jenis_pembayaran_id
              AND tahun_ajaran_id = p_tahun_ajaran_id
              AND (periode_id IS NOT DISTINCT FROM p_periode_id)
              AND status <> 'dibatalkan'
        ) THEN
            v_dilewati := v_dilewati + 1;
            CONTINUE;
        END IF;

        v_kode := 'INV-' || TO_CHAR(NOW() AT TIME ZONE 'Asia/Jakarta', 'YYMMDD') || '-' ||
                  SUBSTRING(gen_random_uuid()::text, 1, 6);

        INSERT INTO public.tagihan (
            kode_tagihan, santri_id, jenis_pembayaran_id, periode_id,
            tahun_ajaran_id, nominal_awal, tanggal_jatuh_tempo, catatan
        ) VALUES (
            UPPER(v_kode), v_santri.id, p_jenis_pembayaran_id, p_periode_id,
            p_tahun_ajaran_id, p_nominal, p_tanggal_jatuh_tempo, p_catatan
        )
        RETURNING id INTO v_tagihan_id;

        INSERT INTO public.detail_tagihan (tagihan_id, keterangan, nominal, tipe, dibuat_oleh)
        VALUES (v_tagihan_id, 'Tagihan pokok', p_nominal, 'pokok', auth.uid());

        IF v_santri.pengguna_id IS NOT NULL THEN
            INSERT INTO public.notifikasi (penerima_id, kategori, judul, pesan, tautan_menu)
            VALUES (
                v_santri.pengguna_id, 'tagihan', 'Tagihan Baru Diterbitkan',
                'Tagihan sebesar Rp ' || TO_CHAR(p_nominal, 'FM999,999,999') || ' telah diterbitkan.',
                'tagihan-saya'
            );
        END IF;

        v_dibuat := v_dibuat + 1;
    END LOOP;

    PERFORM public.catat_audit(
        'BATCH_CREATE', 'tagihan', COALESCE(p_periode_id::text, p_tahun_ajaran_id::text),
        NULL, jsonb_build_object('dibuat', v_dibuat, 'dilewati', v_dilewati, 'nominal', p_nominal),
        'Pembuatan tagihan massal/individual'
    );

    RETURN jsonb_build_object('sukses', TRUE, 'dibuat', v_dibuat, 'dilewati', v_dilewati);
END;
$$;

-- 7. RPC: PROSES PEMBAYARAN ATOMIK & ANTI-DUPLIKASI (TUNAI / TRANSFER / MULTI-TAGIHAN / SEBAGIAN)
CREATE OR REPLACE FUNCTION public.proses_pembayaran_atomik(
    p_idempotency_key UUID,
    p_santri_id UUID,
    p_metode_kode TEXT,
    p_alokasi JSONB, -- Array: [{"tagihan_id": "...", "nominal": 150000}, ...]
    p_catatan TEXT DEFAULT '',
    p_bukti_transfer JSONB DEFAULT NULL -- Opsional: {"bank_pengirim":..., "nama_pengirim":..., "nominal_transfer":..., "tanggal_transfer":..., "file_path":...}
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_existing_id UUID;
    v_existing_no TEXT;
    v_petugas_id UUID;
    v_transaksi_id UUID;
    v_nomor_transaksi TEXT;
    v_total_bayar NUMERIC(15, 2) := 0;
    v_item JSONB;
    v_tagihan RECORD;
    v_nominal_alokasi NUMERIC(15, 2);
    v_sisa NUMERIC(15, 2);
    v_status_baru TEXT;
    v_status_transaksi TEXT := 'berhasil';
    v_kode_kas TEXT;
    v_santri_nama TEXT;
BEGIN
    -- Cek otorisasi: hanya Admin, Petugas, atau Wali (khusus konfirmasi transfer)
    IF NOT public.apakah_peran(ARRAY['admin', 'petugas', 'wali']) THEN
        RAISE EXCEPTION 'Akses ditolak untuk melakukan transaksi.';
    END IF;

    IF public.apakah_peran(ARRAY['wali']) THEN
        IF NOT public.apakah_wali_dari_santri(p_santri_id) THEN
            RAISE EXCEPTION 'Anda hanya dapat mengirim konfirmasi transfer untuk santri yang terhubung.';
        END IF;
        IF p_metode_kode <> 'transfer' THEN
            RAISE EXCEPTION 'Wali santri hanya dapat mengirim konfirmasi transfer.';
        END IF;
        v_status_transaksi := 'menunggu_verifikasi';
    END IF;

    -- Cek Idempotency Key untuk mencegah pembayaran ganda saat koneksi lambat/klik dua kali
    SELECT id, nomor_transaksi INTO v_existing_id, v_existing_no
    FROM public.transaksi_pembayaran
    WHERE idempotency_key = p_idempotency_key;

    IF v_existing_id IS NOT NULL THEN
        RETURN jsonb_build_object(
            'sukses', TRUE,
            'duplikat_dicegah', TRUE,
            'transaksi_id', v_existing_id,
            'nomor_transaksi', v_existing_no,
            'pesan', 'Transaksi sudah tercatat sebelumnya (pencegahan ganda aktif).'
        );
    END IF;

    IF jsonb_array_length(p_alokasi) = 0 THEN
        RAISE EXCEPTION 'Pilih minimal satu tagihan untuk dibayar.';
    END IF;

    SELECT nama_lengkap INTO v_santri_nama FROM public.santri WHERE id = p_santri_id;
    IF v_santri_nama IS NULL THEN
        RAISE EXCEPTION 'Data santri tidak ditemukan.';
    END IF;

    SELECT id INTO v_petugas_id FROM public.petugas WHERE pengguna_id = auth.uid() AND aktif = TRUE;

    -- Hitung total & validasi seluruh tagihan secara atomik (FOR UPDATE)
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_alokasi)
    LOOP
        v_nominal_alokasi := (v_item->>'nominal')::NUMERIC(15, 2);
        IF v_nominal_alokasi <= 0 THEN
            RAISE EXCEPTION 'Nominal alokasi harus lebih besar dari 0.';
        END IF;

        SELECT t.*, p.terkunci AS periode_terkunci, ta.terkunci AS ta_terkunci
        INTO v_tagihan
        FROM public.tagihan t
        LEFT JOIN public.periode_pembayaran p ON p.id = t.periode_id
        JOIN public.tahun_ajaran ta ON ta.id = t.tahun_ajaran_id
        WHERE t.id = (v_item->>'tagihan_id')::UUID
          AND t.santri_id = p_santri_id
        FOR UPDATE OF t;

        IF v_tagihan.id IS NULL THEN
            RAISE EXCEPTION 'Tagihan tidak valid untuk santri ini.';
        END IF;

        IF COALESCE(v_tagihan.periode_terkunci, FALSE) OR COALESCE(v_tagihan.ta_terkunci, FALSE) THEN
            RAISE EXCEPTION 'Periode atau tahun ajaran tagihan sudah dikunci.';
        END IF;

        IF v_tagihan.status IN ('lunas', 'dibebaskan', 'dibatalkan') THEN
            RAISE EXCEPTION 'Tagihan % sudah berstatus %.', v_tagihan.kode_tagihan, v_tagihan.status;
        END IF;

        v_sisa := v_tagihan.total_wajib - v_tagihan.total_terbayar;
        IF v_nominal_alokasi > v_sisa THEN
            RAISE EXCEPTION 'Nominal bayar (Rp %) melebihi sisa tagihan % (Rp %).',
                v_nominal_alokasi, v_tagihan.kode_tagihan, v_sisa;
        END IF;

        v_total_bayar := v_total_bayar + v_nominal_alokasi;
    END LOOP;

    v_nomor_transaksi := public.buat_nomor_transaksi();

    INSERT INTO public.transaksi_pembayaran (
        nomor_transaksi, idempotency_key, santri_id, petugas_id,
        diinput_oleh, metode_kode, total_bayar, status, catatan
    ) VALUES (
        v_nomor_transaksi, p_idempotency_key, p_santri_id, v_petugas_id,
        auth.uid(), p_metode_kode, v_total_bayar, v_status_transaksi, p_catatan
    )
    RETURNING id INTO v_transaksi_id;

    -- Buat alokasi & update tagihan jika transaksi langsung berhasil
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_alokasi)
    LOOP
        v_nominal_alokasi := (v_item->>'nominal')::NUMERIC(15, 2);

        INSERT INTO public.alokasi_pembayaran (transaksi_id, tagihan_id, nominal_alokasi)
        VALUES (v_transaksi_id, (v_item->>'tagihan_id')::UUID, v_nominal_alokasi);

        IF v_status_transaksi = 'berhasil' THEN
            UPDATE public.tagihan
            SET total_terbayar = total_terbayar + v_nominal_alokasi,
                status = CASE
                    WHEN (total_terbayar + v_nominal_alokasi) >= total_wajib THEN 'lunas'
                    ELSE 'sebagian'
                END
            WHERE id = (v_item->>'tagihan_id')::UUID;
        END IF;
    END LOOP;

    -- Simpan bukti transfer jika ada
    IF p_bukti_transfer IS NOT NULL AND (p_bukti_transfer->>'file_path') IS NOT NULL THEN
        INSERT INTO public.bukti_transfer (
            transaksi_id, santri_id, diunggah_oleh, bank_pengirim,
            nama_pengirim, nominal_transfer, tanggal_transfer, file_path,
            status_verifikasi, diverifikasi_oleh, waktu_verifikasi
        ) VALUES (
            v_transaksi_id,
            p_santri_id,
            auth.uid(),
            COALESCE(p_bukti_transfer->>'bank_pengirim', '-'),
            COALESCE(p_bukti_transfer->>'nama_pengirim', '-'),
            COALESCE((p_bukti_transfer->>'nominal_transfer')::NUMERIC, v_total_bayar),
            COALESCE((p_bukti_transfer->>'tanggal_transfer')::DATE, CURRENT_DATE),
            p_bukti_transfer->>'file_path',
            CASE WHEN v_status_transaksi = 'berhasil' THEN 'disetujui' ELSE 'menunggu' END,
            CASE WHEN v_status_transaksi = 'berhasil' THEN auth.uid() ELSE NULL END,
            CASE WHEN v_status_transaksi = 'berhasil' THEN NOW() ELSE NULL END
        );
    END IF;

    -- Update kas & saldo tunai petugas jika transaksi langsung berhasil
    IF v_status_transaksi = 'berhasil' THEN
        IF p_metode_kode = 'tunai' AND v_petugas_id IS NOT NULL THEN
            UPDATE public.petugas
            SET saldo_tunai = saldo_tunai + v_total_bayar
            WHERE id = v_petugas_id;
        END IF;

        v_kode_kas := 'KAS-' || TO_CHAR(NOW() AT TIME ZONE 'Asia/Jakarta', 'YYMMDDHH24MISS') || '-' || SUBSTRING(v_transaksi_id::text, 1, 4);
        INSERT INTO public.kas_keuangan (
            kode_kas, jenis, kategori, nominal, metode_kode,
            referensi_transaksi_id, keterangan, dibuat_oleh
        ) VALUES (
            UPPER(v_kode_kas), 'masuk', 'pembayaran_santri', v_total_bayar, p_metode_kode,
            v_transaksi_id, 'Pembayaran santri: ' || v_santri_nama || ' (' || v_nomor_transaksi || ')',
            auth.uid()
        );
    ELSE
        -- Notifikasi untuk Admin & Petugas agar memverifikasi transfer wali
        INSERT INTO public.notifikasi (target_peran, kategori, judul, pesan, tautan_menu)
        VALUES (
            'admin', 'verifikasi', 'Konfirmasi Transfer Baru',
            'Wali santri ' || v_santri_nama || ' mengirim bukti transfer Rp ' || TO_CHAR(v_total_bayar, 'FM999,999,999'),
            'transaksi'
        );
    END IF;

    PERFORM public.catat_audit(
        'PAYMENT', 'transaksi_pembayaran', v_transaksi_id::text,
        NULL,
        jsonb_build_object('nomor_transaksi', v_nomor_transaksi, 'santri_id', p_santri_id, 'total', v_total_bayar, 'metode', p_metode_kode, 'status', v_status_transaksi),
        'Transaksi pembayaran santri'
    );

    RETURN jsonb_build_object(
        'sukses', TRUE,
        'duplikat_dicegah', FALSE,
        'transaksi_id', v_transaksi_id,
        'nomor_transaksi', v_nomor_transaksi,
        'total_bayar', v_total_bayar,
        'status', v_status_transaksi
    );
END;
$$;

-- 8. RPC: VERIFIKASI KONFIRMASI TRANSFER DARI WALI SANTRI
CREATE OR REPLACE FUNCTION public.verifikasi_transfer_wali(
    p_transaksi_id UUID,
    p_disetujui BOOLEAN,
    p_catatan TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_trx RECORD;
    v_alok RECORD;
    v_kode_kas TEXT;
BEGIN
    IF NOT public.apakah_peran(ARRAY['admin', 'petugas']) THEN
        RAISE EXCEPTION 'Akses ditolak.';
    END IF;

    SELECT * INTO v_trx FROM public.transaksi_pembayaran WHERE id = p_transaksi_id FOR UPDATE;
    IF v_trx.id IS NULL OR v_trx.status <> 'menunggu_verifikasi' THEN
        RAISE EXCEPTION 'Transaksi tidak ditemukan atau sudah diproses.';
    END IF;

    IF p_disetujui THEN
        UPDATE public.transaksi_pembayaran SET status = 'berhasil', catatan = COALESCE(catatan, '') || ' | ' || p_catatan WHERE id = p_transaksi_id;
        UPDATE public.bukti_transfer SET status_verifikasi = 'disetujui', diverifikasi_oleh = auth.uid(), waktu_verifikasi = NOW(), catatan = p_catatan WHERE transaksi_id = p_transaksi_id;

        FOR v_alok IN SELECT * FROM public.alokasi_pembayaran WHERE transaksi_id = p_transaksi_id
        LOOP
            UPDATE public.tagihan
            SET total_terbayar = total_terbayar + v_alok.nominal_alokasi,
                status = CASE WHEN (total_terbayar + v_alok.nominal_alokasi) >= total_wajib THEN 'lunas' ELSE 'sebagian' END
            WHERE id = v_alok.tagihan_id;
        END LOOP;

        v_kode_kas := 'KAS-' || TO_CHAR(NOW() AT TIME ZONE 'Asia/Jakarta', 'YYMMDDHH24MISS') || '-' || SUBSTRING(p_transaksi_id::text, 1, 4);
        INSERT INTO public.kas_keuangan (kode_kas, jenis, kategori, nominal, metode_kode, referensi_transaksi_id, keterangan, dibuat_oleh)
        VALUES (UPPER(v_kode_kas), 'masuk', 'pembayaran_santri', v_trx.total_bayar, v_trx.metode_kode, p_transaksi_id, 'Verifikasi transfer ' || v_trx.nomor_transaksi, auth.uid());

        INSERT INTO public.notifikasi (penerima_id, kategori, judul, pesan, tautan_menu)
        VALUES (v_trx.diinput_oleh, 'pembayaran', 'Transfer Diverifikasi', 'Pembayaran ' || v_trx.nomor_transaksi || ' telah disetujui.', 'riwayat');
    ELSE
        UPDATE public.transaksi_pembayaran SET status = 'ditolak', alasan_batal = p_catatan WHERE id = p_transaksi_id;
        UPDATE public.bukti_transfer SET status_verifikasi = 'ditolak', diverifikasi_oleh = auth.uid(), waktu_verifikasi = NOW(), catatan = p_catatan WHERE transaksi_id = p_transaksi_id;

        INSERT INTO public.notifikasi (penerima_id, kategori, judul, pesan, tautan_menu)
        VALUES (v_trx.diinput_oleh, 'pembatalan', 'Transfer Ditolak', 'Pembayaran ' || v_trx.nomor_transaksi || ' ditolak: ' || p_catatan, 'riwayat');
    END IF;

    PERFORM public.catat_audit('VERIFY_TRANSFER', 'transaksi_pembayaran', p_transaksi_id::text, to_jsonb(v_trx), jsonb_build_object('disetujui', p_disetujui, 'catatan', p_catatan), 'Verifikasi bukti transfer');
    RETURN jsonb_build_object('sukses', TRUE);
END;
$$;

-- 9. RPC: OTORISASI PEMBATALAN TRANSAKSI (OLEH ADMIN / PIMPINAN)
CREATE OR REPLACE FUNCTION public.batalkan_transaksi_aman(
    p_transaksi_id UUID,
    p_alasan TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_trx RECORD;
    v_alok RECORD;
    v_kode_kas TEXT;
BEGIN
    IF NOT public.apakah_peran(ARRAY['admin', 'pimpinan']) THEN
        RAISE EXCEPTION 'Hanya Admin atau Pimpinan yang berwenang membatalkan transaksi.';
    END IF;

    IF TRIM(COALESCE(p_alasan, '')) = '' THEN
        RAISE EXCEPTION 'Alasan pembatalan wajib diisi.';
    END IF;

    SELECT * INTO v_trx FROM public.transaksi_pembayaran WHERE id = p_transaksi_id FOR UPDATE;
    IF v_trx.id IS NULL THEN
        RAISE EXCEPTION 'Transaksi tidak ditemukan.';
    END IF;
    IF v_trx.status = 'dibatalkan' THEN
        RAISE EXCEPTION 'Transaksi sudah dibatalkan sebelumnya.';
    END IF;

    IF v_trx.status = 'berhasil' THEN
        FOR v_alok IN SELECT * FROM public.alokasi_pembayaran WHERE transaksi_id = p_transaksi_id
        LOOP
            UPDATE public.tagihan
            SET total_terbayar = GREATEST(total_terbayar - v_alok.nominal_alokasi, 0),
                status = CASE
                    WHEN GREATEST(total_terbayar - v_alok.nominal_alokasi, 0) = 0 THEN 'belum_bayar'
                    WHEN GREATEST(total_terbayar - v_alok.nominal_alokasi, 0) < total_wajib THEN 'sebagian'
                    ELSE 'lunas'
                END
            WHERE id = v_alok.tagihan_id;
        END LOOP;

        IF v_trx.metode_kode = 'tunai' AND v_trx.petugas_id IS NOT NULL THEN
            UPDATE public.petugas
            SET saldo_tunai = GREATEST(saldo_tunai - v_trx.total_bayar, 0)
            WHERE id = v_trx.petugas_id;
        END IF;

        v_kode_kas := 'KOREKSI-' || TO_CHAR(NOW() AT TIME ZONE 'Asia/Jakarta', 'YYMMDDHH24MISS');
        INSERT INTO public.kas_keuangan (kode_kas, jenis, kategori, nominal, metode_kode, referensi_transaksi_id, keterangan, dibuat_oleh)
        VALUES (v_kode_kas, 'keluar', 'pembatalan_transaksi', v_trx.total_bayar, v_trx.metode_kode, p_transaksi_id, 'Pembatalan ' || v_trx.nomor_transaksi || ': ' || p_alasan, auth.uid());
    END IF;

    UPDATE public.transaksi_pembayaran
    SET status = 'dibatalkan', dibatalkan_oleh = auth.uid(), alasan_batal = p_alasan, waktu_batal = NOW()
    WHERE id = p_transaksi_id;

    PERFORM public.catat_audit('CANCEL', 'transaksi_pembayaran', p_transaksi_id::text, to_jsonb(v_trx), jsonb_build_object('status', 'dibatalkan', 'alasan', p_alasan), p_alasan);
    RETURN jsonb_build_object('sukses', TRUE, 'nomor_transaksi', v_trx.nomor_transaksi);
END;
$$;

-- 10. RPC: AJUKAN SETORAN & VERIFIKASI SETORAN BERJENJANG
CREATE OR REPLACE FUNCTION public.ajukan_setoran(
    p_tipe_setoran TEXT,
    p_nominal_sistem NUMERIC,
    p_nominal_fisik NUMERIC,
    p_bukti_path TEXT DEFAULT '',
    p_catatan TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_nomor TEXT;
    v_setoran_id UUID;
    v_target_role TEXT;
BEGIN
    IF p_tipe_setoran = 'petugas_ke_admin' AND NOT public.apakah_peran(ARRAY['petugas', 'admin']) THEN
        RAISE EXCEPTION 'Akses ditolak untuk setoran petugas ke admin.';
    END IF;
    IF p_tipe_setoran = 'admin_ke_pimpinan' AND NOT public.apakah_peran(ARRAY['admin']) THEN
        RAISE EXCEPTION 'Hanya Admin yang dapat mengajukan setoran ke Pimpinan.';
    END IF;

    v_nomor := 'STR-' || TO_CHAR(NOW() AT TIME ZONE 'Asia/Jakarta', 'YYMMDDHH24MISS');

    INSERT INTO public.setoran (
        nomor_setoran, tipe_setoran, penyetor_id, nominal_sistem, nominal_fisik, bukti_path, catatan
    ) VALUES (
        v_nomor, p_tipe_setoran, auth.uid(), p_nominal_sistem, p_nominal_fisik, p_bukti_path, p_catatan
    )
    RETURNING id INTO v_setoran_id;

    v_target_role := CASE WHEN p_tipe_setoran = 'petugas_ke_admin' THEN 'admin' ELSE 'pimpinan' END;
    INSERT INTO public.notifikasi (target_peran, kategori, judul, pesan, tautan_menu)
    VALUES (v_target_role, 'setoran', 'Pengajuan Setoran Baru', 'Setoran ' || v_nomor || ' sebesar Rp ' || TO_CHAR(p_nominal_fisik, 'FM999,999,999') || ' menunggu verifikasi.', 'kas-setoran');

    PERFORM public.catat_audit('CREATE_DEPOSIT', 'setoran', v_setoran_id::text, NULL, jsonb_build_object('nomor', v_nomor, 'fisik', p_nominal_fisik, 'sistem', p_nominal_sistem), 'Pengajuan setoran');
    RETURN jsonb_build_object('sukses', TRUE, 'setoran_id', v_setoran_id, 'nomor_setoran', v_nomor);
END;
$$;

CREATE OR REPLACE FUNCTION public.verifikasi_setoran(
    p_setoran_id UUID,
    p_disetujui BOOLEAN,
    p_catatan TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_setoran RECORD;
BEGIN
    SELECT * INTO v_setoran FROM public.setoran WHERE id = p_setoran_id FOR UPDATE;
    IF v_setoran.id IS NULL OR v_setoran.status <> 'menunggu' THEN
        RAISE EXCEPTION 'Setoran tidak ditemukan atau sudah diverifikasi.';
    END IF;

    IF v_setoran.tipe_setoran = 'petugas_ke_admin' AND NOT public.apakah_peran(ARRAY['admin']) THEN
        RAISE EXCEPTION 'Hanya Admin yang dapat memverifikasi setoran petugas.';
    END IF;
    IF v_setoran.tipe_setoran = 'admin_ke_pimpinan' AND NOT public.apakah_peran(ARRAY['pimpinan']) THEN
        RAISE EXCEPTION 'Hanya Pimpinan yang dapat memverifikasi setoran admin.';
    END IF;

    UPDATE public.setoran
    SET status = CASE WHEN p_disetujui THEN 'terverifikasi' ELSE 'ditolak' END,
        penerima_id = auth.uid(),
        waktu_verifikasi = NOW(),
        catatan = COALESCE(catatan, '') || ' | Verifikasi: ' || p_catatan
    WHERE id = p_setoran_id;

    -- Jika setoran petugas ke admin disetujui, kurangi saldo tunai petugas
    IF p_disetujui AND v_setoran.tipe_setoran = 'petugas_ke_admin' THEN
        UPDATE public.petugas
        SET saldo_tunai = GREATEST(saldo_tunai - v_setoran.nominal_fisik, 0)
        WHERE pengguna_id = v_setoran.penyetor_id;
    END IF;

    INSERT INTO public.notifikasi (penerima_id, kategori, judul, pesan, tautan_menu)
    VALUES (
        v_setoran.penyetor_id, 'setoran',
        CASE WHEN p_disetujui THEN 'Setoran Terverifikasi' ELSE 'Setoran Ditolak' END,
        'Setoran ' || v_setoran.nomor_setoran || CASE WHEN p_disetujui THEN ' telah diverifikasi.' ELSE ' ditolak: ' || p_catatan END,
        'kas-setoran'
    );

    PERFORM public.catat_audit('VERIFY_DEPOSIT', 'setoran', p_setoran_id::text, to_jsonb(v_setoran), jsonb_build_object('disetujui', p_disetujui), p_catatan);
    RETURN jsonb_build_object('sukses', TRUE);
END;
$$;

-- 11. RPC: PENCARIAN SANTRI BERDASARKAN QR TOKEN (TIDAK MEMBUKA DATA SECARA PUBLIK)
CREATE OR REPLACE FUNCTION public.cari_santri_via_qr(p_qr_token UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_santri RECORD;
    v_ringkasan JSONB;
BEGIN
    SELECT s.*, k.nama AS nama_kelas, km.nama AS nama_kamar
    INTO v_santri
    FROM public.santri s
    LEFT JOIN public.kelas k ON k.id = s.kelas_id
    LEFT JOIN public.kamar km ON km.id = s.kamar_id
    WHERE s.qr_token = p_qr_token;

    IF v_santri.id IS NULL THEN
        RAISE EXCEPTION 'QR Code tidak terdaftar di sistem.';
    END IF;

    -- Periksa hak akses pemanggil
    IF NOT (
        public.apakah_peran(ARRAY['admin', 'petugas', 'pimpinan'])
        OR public.apakah_santri_sendiri(v_santri.id)
        OR public.apakah_wali_dari_santri(v_santri.id)
    ) THEN
        RAISE EXCEPTION 'Akses ditolak: Anda tidak berhak melihat data santri ini.';
    END IF;

    SELECT jsonb_build_object(
        'total_tunggakan', COALESCE(SUM(GREATEST(total_wajib - total_terbayar, 0)), 0),
        'jumlah_tagihan_aktif', COUNT(*) FILTER (WHERE status IN ('belum_bayar', 'sebagian'))
    )
    INTO v_ringkasan
    FROM public.tagihan
    WHERE santri_id = v_santri.id AND status IN ('belum_bayar', 'sebagian');

    RETURN jsonb_build_object(
        'id', v_santri.id,
        'nis', v_santri.nis,
        'nama_lengkap', v_santri.nama_lengkap,
        'nama_kelas', v_santri.nama_kelas,
        'nama_kamar', v_santri.nama_kamar,
        'status', v_santri.status,
        'foto_path', v_santri.foto_path,
        'ringkasan', v_ringkasan
    );
END;
$$;

-- 12. RPC: AKTIVASI AKUN DENGAN KODE UNDANGAN (TANPA SERVICE ROLE DI FRONTEND)
CREATE OR REPLACE FUNCTION public.klaim_undangan_akun(p_kode_aktivasi TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_undangan RECORD;
    v_user_email TEXT;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Pengguna belum login.';
    END IF;

    SELECT email INTO v_user_email FROM auth.users WHERE id = auth.uid();

    SELECT * INTO v_undangan
    FROM public.undangan_akun
    WHERE kode_aktivasi = TRIM(p_kode_aktivasi)
      AND sudah_digunakan = FALSE
      AND kedaluwarsa_pada > NOW()
    FOR UPDATE;

    IF v_undangan.id IS NULL THEN
        RAISE EXCEPTION 'Kode aktivasi tidak valid atau sudah kedaluwarsa.';
    END IF;

    INSERT INTO public.profil_pengguna (id, peran_kode, nama_lengkap, email, aktif)
    VALUES (auth.uid(), v_undangan.peran_kode, v_undangan.nama_lengkap, COALESCE(v_user_email, v_undangan.email), TRUE)
    ON CONFLICT (id) DO NOTHING;

    IF v_undangan.peran_kode = 'petugas' THEN
        INSERT INTO public.petugas (pengguna_id, kode_petugas)
        VALUES (auth.uid(), 'PTG-' || UPPER(SUBSTRING(auth.uid()::text, 1, 6)))
        ON CONFLICT (pengguna_id) DO NOTHING;
    ELSIF v_undangan.peran_kode = 'santri' AND v_undangan.referensi_id IS NOT NULL THEN
        UPDATE public.santri SET pengguna_id = auth.uid() WHERE id = v_undangan.referensi_id;
    ELSIF v_undangan.peran_kode = 'wali' AND v_undangan.referensi_id IS NOT NULL THEN
        UPDATE public.wali_santri SET pengguna_id = auth.uid() WHERE id = v_undangan.referensi_id;
    END IF;

    UPDATE public.undangan_akun
    SET sudah_digunakan = TRUE, digunakan_oleh = auth.uid()
    WHERE id = v_undangan.id;

    PERFORM public.catat_audit('CLAIM_INVITE', 'profil_pengguna', auth.uid()::text, NULL, jsonb_build_object('peran', v_undangan.peran_kode), 'Aktivasi akun via kode undangan');
    RETURN jsonb_build_object('sukses', TRUE, 'peran_kode', v_undangan.peran_kode);
END;
$$;

-- 13. RPC: PEMERIKSAAN KESEHATAN SISTEM & KAPASITAS SUPABASE FREE TIER
CREATE OR REPLACE FUNCTION public.cek_kesehatan_dan_kapasitas()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_db_bytes BIGINT := 0;
    v_storage_bytes BIGINT := 0;
    v_versi TEXT := '1.0.0';
    v_setup BOOLEAN := FALSE;
    v_maintenance BOOLEAN := FALSE;
BEGIN
    SELECT versi_aplikasi, setup_selesai, mode_pemeliharaan
    INTO v_versi, v_setup, v_maintenance
    FROM public.profil_lembaga
    LIMIT 1;

    -- Hanya Admin & Pimpinan yang melihat detail ukuran database
    IF public.apakah_peran(ARRAY['admin', 'pimpinan']) THEN
        v_db_bytes := pg_database_size(current_database());
        SELECT COALESCE(SUM((metadata->>'size')::BIGINT), 0)
        INTO v_storage_bytes
        FROM storage.objects
        WHERE bucket_id IN ('foto-santri', 'bukti-transfer', 'aset-lembaga');
    END IF;

    RETURN jsonb_build_object(
        'status_database', 'terhubung',
        'waktu_server', NOW() AT TIME ZONE 'Asia/Jakarta',
        'versi_aplikasi', COALESCE(v_versi, '1.0.0'),
        'setup_selesai', COALESCE(v_setup, FALSE),
        'mode_pemeliharaan', COALESCE(v_maintenance, FALSE),
        'db_terpakai_bytes', v_db_bytes,
        'db_batas_bytes', 524288000, -- 500 MB Free Tier
        'storage_terpakai_bytes', v_storage_bytes,
        'storage_batas_bytes', 1073741824 -- 1 GB Free Tier
    );
END;
$$;
