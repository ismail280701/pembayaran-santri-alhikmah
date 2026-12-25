
// ============================================================================
// utils.js — Utilitas Rupiah, Tanggal WIB, Modal, Toast, Animasi Angka, Empty/Skeleton
// ============================================================================

export function formatRupiah(angka) {
  const num = Number(angka || 0);
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  }).format(num);
}

export function formatTanggalWIB(isoString, withTime = false) {
  if (!isoString) return '-';
  const opts = {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  };
  if (withTime) {
    opts.hour = '2-digit';
    opts.minute = '2-digit';
  }
  const formatted = new Intl.DateTimeFormat('id-ID', opts).format(new Date(isoString));
  return withTime ? `${formatted} WIB` : formatted;
}

export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function generateUUID() {
  if (crypto && crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function showToast(message, type = 'info', duration = 3500) {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateX(16px)';
    el.style.transition = 'all 200ms ease';
    setTimeout(() => el.remove(), 220);
  }, duration);
}

export function openModal(title, htmlContent) {
  const overlay = document.getElementById('modal-overlay');
  const titleEl = document.getElementById('modal-title');
  const bodyEl = document.getElementById('modal-body');
  if (!overlay || !titleEl || !bodyEl) return;
  titleEl.textContent = title;
  bodyEl.innerHTML = htmlContent;
  overlay.classList.remove('hidden');
}

export function closeModal() {
  const overlay = document.getElementById('modal-overlay');
  if (overlay) overlay.classList.add('hidden');
}

export function confirmAction(title, message) {
  return new Promise((resolve) => {
    openModal(
      title,
      `
      <p class="mb-2">${escapeHtml(message)}</p>
      <div class="flex-between mt-2">
        <button type="button" id="confirm-no" class="btn btn-ghost">Batal</button>
        <button type="button" id="confirm-yes" class="btn btn-gold">Ya, Lanjutkan</button>
      </div>
      `
    );
    document.getElementById('confirm-no').onclick = () => {
      closeModal();
      resolve(false);
    };
    document.getElementById('confirm-yes').onclick = () => {
      closeModal();
      resolve(true);
    };
  });
}

export function renderSkeleton(rows = 4) {
  return Array.from({ length: rows })
    .map(() => `<div class="skeleton mb-1" style="width:${75 + Math.floor(Math.random() * 25)}%"></div>`)
    .join('');
}

export function renderEmptyState(title, desc, icon = '📭') {
  return `
    <div class="empty-state">
      <div class="empty-icon">${icon}</div>
      <strong>${escapeHtml(title)}</strong>
      <p class="text-muted mt-1" style="font-size:0.85rem">${escapeHtml(desc)}</p>
    </div>
  `;
}

export function animateCountUp(el, targetValue, isCurrency = false) {
  if (!el) return;
  const end = Number(targetValue || 0);
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || end === 0) {
    el.textContent = isCurrency ? formatRupiah(end) : end.toLocaleString('id-ID');
    return;
  }
  const duration = 280;
  const startTime = performance.now();
  function frame(now) {
    const progress = Math.min((now - startTime) / duration, 1);
    const current = Math.round(end * progress);
    el.textContent = isCurrency ? formatRupiah(current) : current.toLocaleString('id-ID');
    if (progress < 1) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

export function attachRippleHandlers() {
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.ripple');
    if (!btn) return;
    const circle = document.createElement('span');
    const diameter = Math.max(btn.clientWidth, btn.clientHeight);
    const rect = btn.getBoundingClientRect();
    circle.style.width = circle.style.height = `${diameter}px`;
    circle.style.left = `${e.clientX - rect.left - diameter / 2}px`;
    circle.style.top = `${e.clientY - rect.top - diameter / 2}px`;
    circle.classList.add('ripple-effect');
    btn.querySelector('.ripple-effect')?.remove();
    btn.appendChild(circle);
  });
}

export function statusBadge(status) {
  const map = {
    aktif: ['Aktif', 'badge-success'],
    lunas: ['Lunas', 'badge-success'],
    berhasil: ['Berhasil', 'badge-success'],
    terverifikasi: ['Terverifikasi', 'badge-success'],
    disetujui: ['Disetujui', 'badge-success'],
    sebagian: ['Sebagian', 'badge-warning'],
    menunggu: ['Menunggu', 'badge-warning'],
    menunggu_verifikasi: ['Menunggu Verifikasi', 'badge-warning'],
    belum_bayar: ['Belum Bayar', 'badge-danger'],
    dibatalkan: ['Dibatalkan', 'badge-danger'],
    ditolak: ['Ditolak', 'badge-danger'],
    nonaktif: ['Nonaktif', 'badge-danger'],
    alumni: ['Alumni', 'badge-info'],
    dibebaskan: ['Dibebaskan', 'badge-info']
  };
  const [label, cls] = map[status] || [status || '-', 'badge-info'];
  return `<span class="badge-pill ${cls}">${escapeHtml(label)}</span>`;
}
