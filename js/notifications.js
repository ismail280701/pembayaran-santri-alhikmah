
// ============================================================================
// notifications.js — Pusat Notifikasi & Aktivitas Penting
// ============================================================================
import { getSupabase } from './supabase-client.js';
import { escapeHtml, formatTanggalWIB, renderEmptyState, renderSkeleton, showToast } from './utils.js';

export async function refreshNotificationBadge() {
  const sb = getSupabase();
  const badge = document.getElementById('notif-badge');
  if (!sb || !badge) return;

  const { count } = await sb
    .from('notifikasi')
    .select('id', { count: 'exact', head: true })
    .eq('sudah_dibaca', false);

  if (count && count > 0) {
    badge.textContent = count > 99 ? '99+' : String(count);
    badge.classList.remove('hidden');
  } else {
    badge.classList.add('hidden');
  }
}

export async function renderNotificationsPage(container, state) {
  container.innerHTML = `
    <div class="glass-panel panel-card">
      <div class="panel-title">
        <span>🔔 Pusat Notifikasi &amp; Aktivitas Penting</span>
        <button type="button" id="btn-mark-all-read" class="btn btn-outline-gold btn-sm">Tandai Semua Dibaca</button>
      </div>
      <div id="notif-list-body">${renderSkeleton(5)}</div>
    </div>
  `;

  const sb = getSupabase();
  const { data, error } = await sb
    .from('notifikasi')
    .select('*')
    .order('dibuat_pada', { ascending: false })
    .limit(50);

  const listEl = document.getElementById('notif-list-body');
  if (error) {
    listEl.innerHTML = renderEmptyState('Gagal Memuat Notifikasi', error.message, '⚠️');
    return;
  }

  if (!data || data.length === 0) {
    listEl.innerHTML = renderEmptyState('Belum Ada Notifikasi', 'Semua pemberitahuan tagihan, pembayaran, dan setoran akan muncul di sini.', '🔔');
    return;
  }

  listEl.innerHTML = data
    .map(
      (n) => `
      <div class="panel-card mb-1" style="background:rgba(255,255,255,${n.sudah_dibaca ? '0.03' : '0.08'});border:1px solid rgba(212,175,95,${n.sudah_dibaca ? '0.1' : '0.35'})">
        <div class="flex-between">
          <strong>${escapeHtml(n.judul)}</strong>
          <small class="text-muted">${formatTanggalWIB(n.dibuat_pada, true)}</small>
        </div>
        <p class="mt-1" style="font-size:0.86rem;color:#CBD5E1">${escapeHtml(n.pesan)}</p>
        <div class="flex-between mt-1">
          <span class="badge-pill">${escapeHtml(n.kategori)}</span>
          ${!n.sudah_dibaca ? `<button type="button" class="btn btn-ghost btn-sm btn-read-one" data-id="${n.id}">Tandai Dibaca</button>` : '<small class="text-muted">Sudah dibaca</small>'}
        </div>
      </div>
    `
    )
    .join('');

  listEl.querySelectorAll('.btn-read-one').forEach((btn) => {
    btn.onclick = async () => {
      await sb.from('notifikasi').update({ sudah_dibaca: true }).eq('id', btn.dataset.id);
      refreshNotificationBadge();
      renderNotificationsPage(container, state);
    };
  });

  document.getElementById('btn-mark-all-read').onclick = async () => {
    await sb.from('notifikasi').update({ sudah_dibaca: true }).eq('sudah_dibaca', false);
    showToast('Semua notifikasi ditandai sudah dibaca.', 'success');
    refreshNotificationBadge();
    renderNotificationsPage(container, state);
  };
}
