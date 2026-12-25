
// ============================================================================
// supabase-client.js — Inisialisasi Supabase Client & Helper Storage/Error
// ============================================================================
import { APP_CONFIG, isSupabaseConfigured } from './config.js';

let supabaseInstance = null;

export function getSupabase() {
  if (!isSupabaseConfigured()) {
    return null;
  }
  if (!supabaseInstance && window.supabase) {
    supabaseInstance = window.supabase.createClient(
      APP_CONFIG.SUPABASE_URL,
      APP_CONFIG.SUPABASE_ANON_KEY,
      {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true
        }
      }
    );
  }
  return supabaseInstance;
}

export async function getSignedFileUrl(bucket, path, expiresIn = 300) {
  const sb = getSupabase();
  if (!sb || !path) return null;
  const { data, error } = await sb.storage.from(bucket).createSignedUrl(path, expiresIn);
  if (error) return null;
  return data?.signedUrl || null;
}

export async function uploadPrivateFile(bucket, path, file) {
  const sb = getSupabase();
  if (!sb) throw new Error('Supabase belum dikonfigurasi.');
  const { data, error } = await sb.storage.from(bucket).upload(path, file, {
    cacheControl: '3600',
    upsert: true
  });
  if (error) throw error;
  return data.path;
}

export async function logSystemError(modul, err) {
  try {
    const sb = getSupabase();
    if (!sb) return;
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return;
    await sb.from('log_kesalahan_sistem').insert({
      pengguna_id: user.id,
      modul,
      pesan_error: err?.message || String(err),
      detail: { stack: err?.stack || '' }
    });
  } catch (_) {
    // Abaikan kegagalan pencatatan log agar tidak memicu loop error
  }
}
