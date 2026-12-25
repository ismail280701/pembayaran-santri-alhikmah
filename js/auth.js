
// ============================================================================
// auth.js — Autentikasi Supabase, Aktivasi Kode Undangan, Profil & Preferensi
// ============================================================================
import { getSupabase } from './supabase-client.js';
import { showToast } from './utils.js';

export async function loginWithEmail(email, password) {
  const sb = getSupabase();
  if (!sb) throw new Error('Konfigurasi Supabase belum diisi di js/config.js');
  const { data, error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw error;
  return data;
}

export async function activateWithInviteCode(code, email, password) {
  const sb = getSupabase();
  if (!sb) throw new Error('Konfigurasi Supabase belum diisi di js/config.js');

  const { data: signUpData, error: signUpErr } = await sb.auth.signUp({
    email: email.trim(),
    password
  });
  if (signUpErr) throw signUpErr;

  if (!signUpData.session) {
    throw new Error('Akun dibuat, silakan konfirmasi email terlebih dahulu lalu login kembali untuk mengklaim kode.');
  }

  const { data: rpcData, error: rpcErr } = await sb.rpc('klaim_undangan_akun', {
    p_kode_aktivasi: code.trim()
  });
  if (rpcErr) throw rpcErr;
  return rpcData;
}

export async function logoutUser() {
  const sb = getSupabase();
  if (!sb) return;
  await sb.auth.signOut();
  showToast('Anda telah keluar dari sistem.', 'info');
}

export async function loadCurrentProfile() {
  const sb = getSupabase();
  if (!sb) return null;
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return null;

  const { data: profil, error } = await sb
    .from('profil_pengguna')
    .select('*')
    .eq('id', session.user.id)
    .maybeSingle();

  if (error) throw error;
  if (!profil) return null;

  // Catat terakhir_login tanpa memblokir
  sb.from('profil_pengguna').update({ terakhir_login: new Date().toISOString() }).eq('id', profil.id).then(() => {});
  return { user: session.user, profil };
}

export async function loadInstitutionProfile() {
  const sb = getSupabase();
  if (!sb) return null;
  const { data } = await sb.from('profil_lembaga').select('*').limit(1).maybeSingle();
  return data;
}
