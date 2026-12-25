
// ============================================================================
// config.js — Konfigurasi Project Supabase (Master Template)
// PENTING:
// 1. Ganti SUPABASE_URL dan SUPABASE_ANON_KEY dengan milik project Supabase Anda.
// 2. JANGAN PERNAH menaruh service_role key atau password database di file ini!
// ============================================================================

export const APP_CONFIG = {
  SUPABASE_URL: 'https://GANTI-DENGAN-PROJECT-REF.supabase.co',
  SUPABASE_ANON_KEY: 'GANTI-DENGAN-SUPABASE-ANON-PUBLIC-KEY',
  APP_VERSION: '1.0.0',
  TIMEZONE: 'Asia/Jakarta',
  CURRENCY: 'IDR',
  LOCALE: 'id-ID'
};

export function isSupabaseConfigured() {
  return (
    APP_CONFIG.SUPABASE_URL.startsWith('https://') &&
    !APP_CONFIG.SUPABASE_URL.includes('GANTI-DENGAN') &&
    APP_CONFIG.SUPABASE_ANON_KEY.length > 20 &&
    !APP_CONFIG.SUPABASE_ANON_KEY.includes('GANTI-DENGAN')
  );
}
