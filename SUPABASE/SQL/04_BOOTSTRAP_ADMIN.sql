-- ============================================================================
-- 04_BOOTSTRAP_ADMIN.sql
-- SISTEM PEMBAYARAN SANTRI - Mekanisme Bootstrap Admin Pertama yang Aman
-- Prasyarat : 01, 02, dan 03 sudah dijalankan.
--             Anda SUDAH membuat user pertama di Supabase Dashboard ->
--             Authentication -> Users -> Add User (Create New User).
-- PENTING   : JANGAN PERNAH menuliskan password ke dalam file SQL ini!
-- ============================================================================

-- Fungsi aman yang hanya dapat dijalankan SEKALI selama belum ada Admin aktif.
CREATE OR REPLACE FUNCTION public.bootstrap_admin_pertama(
    p_email TEXT,
    p_nama_lengkap TEXT DEFAULT 'Administrator Pesantren'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_user_id UUID;
    v_sudah_ada_admin BOOLEAN;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM public.profil_pengguna WHERE peran_kode = 'admin'
    ) INTO v_sudah_ada_admin;

    IF v_sudah_ada_admin THEN
        RAISE EXCEPTION 'Bootstrap ditolak: Admin pertama sudah terdaftar.';
    END IF;

    SELECT id INTO v_user_id
    FROM auth.users
    WHERE LOWER(email) = LOWER(TRIM(p_email))
    LIMIT 1;

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Email % belum terdaftar di Supabase Authentication -> Users. Buat user terlebih dahulu di menu Authentication.', p_email;
    END IF;

    INSERT INTO public.profil_pengguna (id, peran_kode, nama_lengkap, email, aktif)
    VALUES (v_user_id, 'admin', p_nama_lengkap, LOWER(TRIM(p_email)), TRUE);

    INSERT INTO public.petugas (pengguna_id, kode_petugas, jabatan)
    VALUES (v_user_id, 'ADM-001', 'Administrator Utama')
    ON CONFLICT (pengguna_id) DO NOTHING;

    PERFORM public.catat_audit(
        'BOOTSTRAP_ADMIN', 'profil_pengguna', v_user_id::text,
        NULL, jsonb_build_object('email', p_email, 'peran', 'admin'),
        'Inisialisasi Admin Pertama'
    );

    RETURN jsonb_build_object(
        'sukses', TRUE,
        'admin_id', v_user_id,
        'email', LOWER(TRIM(p_email)),
        'pesan', 'Admin pertama berhasil diaktifkan. Silakan login melalui aplikasi.'
    );
END;
$$;

-- ============================================================================
-- CARA MENJALANKAN:
-- 1. Buka Supabase Dashboard -> Authentication -> Users -> Add user -> Create new user.
-- 2. Masukkan email & password admin Anda (centang Auto Confirm User).
-- 3. Kembali ke SQL Editor, lalu jalankan perintah berikut (ganti email & nama):
--
--    SELECT public.bootstrap_admin_pertama('admin@pesantrenanda.sch.id', 'Ustadz Ahmad');
--
-- ============================================================================
