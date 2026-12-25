
// ============================================================================
// app.js — Orchestrator Utama, Routing Berbasis Role, PWA & Deteksi Koneksi
// ============================================================================
import { APP_CONFIG, isSupabaseConfigured } from './config.js';
import { getSupabase } from './supabase-client.js';
import {
  activateWithInviteCode,
  loadCurrentProfile,
  loadInstitutionProfile,
  loginWithEmail,
  logoutUser
} from './auth.js';
import { attachRippleHandlers, closeModal, escapeHtml, showToast } from './utils.js';
import { refreshNotificationBadge, renderNotificationsPage } from './notifications.js';
import { renderDashboard } from './dashboard.js';
import { renderSantriPage } from './santri.js';
import { renderTagihanPage } from './tagihan.js';
import { renderTransaksiPage } from './transaksi.js';
import { renderKasSetoranPage } from './kas-setoran.js';
import { renderLaporanPage } from './laporan.js';
import { renderPrinterPage } from './printer.js';
import { openQrScannerModal } from './qr.js';
import { renderAuditPage, renderHealthAndBackupPage, renderHelpAndProfilePage } from './audit.js';
import { renderSetupWizard } from './setup-wizard.js';

const MENU_BY_ROLE = {
  pimpinan: [
    { id: 'dashboard', label: 'Dashboard', icon: '🏠' },
    { id: 'laporan', label: 'Laporan Keuangan', icon: '📊' },
    { id: 'kas-setoran', label: 'Verifikasi Setoran', icon: '🏦' },
    { id: 'santri', label: 'Data Santri', icon: '👥' },
    { id: 'audit', label: 'Audit Log', icon: '🛡' },
    { id: 'notifikasi', label: 'Notifikasi', icon: '🔔' },
    { id: 'kesehatan', label: 'Kesehatan & Backup', icon: '🩺' }
  ],
  admin: [
    { id: 'dashboard', label: 'Dashboard', icon: '🏠' },
    { id: 'santri', label: 'Data Santri', icon: '👥' },
    { id: 'tagihan', label: 'Tagihan & Jenis', icon: '🧾' },
    { id: 'transaksi', label: 'Pembayaran', icon: '💳' },
    { id: 'kas-setoran', label: 'Kas & Setoran', icon: '🏦' },
    { id: 'printer', label: 'Buku Pembayaran', icon: '🖨' },
    { id: 'laporan', label: 'Laporan & Analitik', icon: '📊' },
    { id: 'audit', label: 'Audit Log', icon: '🛡' },
    { id: 'notifikasi', label: 'Notifikasi', icon: '🔔' },
    { id: 'kesehatan', label: 'Sistem & Backup', icon: '⚙' }
  ],
  petugas: [
    { id: 'dashboard', label: 'Dashboard', icon: '🏠' },
    { id: 'transaksi', label: 'Input Pembayaran', icon: '💳' },
    { id: 'santri', label: 'Cari Santri', icon: '👥' },
    { id: 'kas-setoran', label: 'Setoran Saya', icon: '🏦' },
    { id: 'printer', label: 'Cetak Buku', icon: '🖨' },
    { id: 'notifikasi', label: 'Notifikasi', icon: '🔔' }
  ],
  santri: [
    { id: 'dashboard', label: 'Beranda', icon: '🏠' },
    { id: 'tagihan-saya', label: 'Tagihan Saya', icon: '🧾' },
    { id: 'riwayat', label: 'Riwayat Bayar', icon: '📜' },
    { id: 'notifikasi', label: 'Notifikasi', icon: '🔔' },
    { id: 'profil', label: 'Profil', icon: '👤' }
  ],
  wali: [
    { id: 'dashboard', label: 'Beranda', icon: '🏠' },
    { id: 'tagihan-saya', label: 'Tagihan Anak', icon: '🧾' },
    { id: 'riwayat', label: 'Riwayat & Konfirmasi', icon: '💳' },
    { id: 'laporan', label: 'Unduh Laporan', icon: '📊' },
    { id: 'notifikasi', label: 'Notifikasi', icon: '🔔' },
    { id: 'profil', label: 'Profil', icon: '👤' }
  ]
};

const appState = {
  user: null,
  profil: null,
  lembaga: null,
  currentRoute: 'dashboard'
};

function setupConnectionWatcher() {
  const banner = document.getElementById('connection-banner');
  const dot = document.getElementById('sidebar-supabase-dot');
  const update = () => {
    const online = navigator.onLine;
    banner?.classList.toggle('hidden', online);
    if (dot) {
      dot.classList.toggle('online', online);
      dot.classList.toggle('offline', !online);
    }
  };
  window.addEventListener('online', update);
  window.addEventListener('offline', update);
  update();
}

function setupPwaInstall() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
  let deferredPrompt = null;
  const installBtn = document.getElementById('btn-install-pwa');
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    installBtn?.classList.remove('hidden');
  });
  installBtn?.addEventListener('click', async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    installBtn.classList.add('hidden');
  });
}

function renderSidebarAndBottomNav() {
  const menus = MENU_BY_ROLE[appState.profil.peran_kode] || MENU_BY_ROLE.santri;
  const favs = Array.isArray(appState.profil.menu_favorit) ? appState.profil.menu_favorit : [];

  const navMain = document.getElementById('nav-main');
  navMain.innerHTML = menus
    .map(
      (m) => `
      <button type="button" class="nav-item ${appState.currentRoute === m.id ? 'active' : ''}" data-route="${m.id}">
        <span>${m.icon}</span>
        <span>${escapeHtml(m.label)}</span>
        <span class="nav-fav-btn ${favs.includes(m.id) ? 'is-fav' : ''}" data-fav="${m.id}" title="Sematkan ke Favorit">★</span>
      </button>
    `
    )
    .join('');

  const favBox = document.getElementById('sidebar-favorites');
  const navFav = document.getElementById('nav-favorites');
  const favMenus = menus.filter((m) => favs.includes(m.id));
  if (favMenus.length) {
    favBox.classList.remove('hidden');
    navFav.innerHTML = favMenus
      .map(
        (m) => `<button type="button" class="nav-item ${appState.currentRoute === m.id ? 'active' : ''}" data-route="${m.id}"><span>${m.icon}</span><span>${escapeHtml(m.label)}</span></button>`
      )
      .join('');
  } else {
    favBox.classList.add('hidden');
  }

  // Bottom nav maksimal 4 menu paling penting untuk HP
  const bottomNav = document.getElementById('bottom-nav');
  bottomNav.innerHTML = menus
    .slice(0, 4)
    .map(
      (m) => `
      <button type="button" class="bottom-nav-btn ${appState.currentRoute === m.id ? 'active' : ''}" data-route="${m.id}">
        <span class="bnav-icon">${m.icon}</span>
        <span>${escapeHtml(m.label.split(' ')[0])}</span>
      </button>
    `
    )
    .join('');

  document.querySelectorAll('[data-route]').forEach((el) => {
    el.onclick = (e) => {
      if (e.target.dataset?.fav) return;
      navigateTo(el.dataset.route);
      closeMobileSidebar();
    };
  });

  document.querySelectorAll('[data-fav]').forEach((star) => {
    star.onclick = async (e) => {
      e.stopPropagation();
      const id = star.dataset.fav;
      const next = favs.includes(id) ? favs.filter((x) => x !== id) : [...favs, id];
      const sb = getSupabase();
      const { error } = await sb.from('profil_pengguna').update({ menu_favorit: next }).eq('id', appState.profil.id);
      if (!error) {
        appState.profil.menu_favorit = next;
        renderSidebarAndBottomNav();
      }
    };
  });
}

function closeMobileSidebar() {
  document.getElementById('app-sidebar')?.classList.remove('open');
  document.getElementById('sidebar-backdrop')?.classList.add('hidden');
}

async function navigateTo(route, param = '') {
  appState.currentRoute = route;
  renderSidebarAndBottomNav();
  const main = document.getElementById('main-content');

  // Cek mode pemeliharaan (hanya Admin yang tetap bisa masuk)
  if (appState.lembaga?.mode_pemeliharaan && appState.profil.peran_kode !== 'admin') {
    main.innerHTML = `
      <div class="glass-panel panel-card text-center">
        <h2>🚧 Mode Pemeliharaan Aktif</h2>
        <p class="text-muted mt-1">${escapeHtml(appState.lembaga.pesan_pemeliharaan)}</p>
      </div>
    `;
    return;
  }

  // Jalankan Setup Wizard otomatis jika Admin login dan setup belum selesai
  if (!appState.lembaga?.setup_selesai && appState.profil.peran_kode === 'admin') {
    renderSetupWizard(main, appState, () => navigateTo('dashboard'));
    return;
  }

  switch (route) {
    case 'dashboard':
      await renderDashboard(main, appState, navigateTo);
      break;
    case 'santri':
      await renderSantriPage(main, appState, param);
      break;
    case 'tagihan':
    case 'tagihan-saya':
      await renderTagihanPage(main, appState);
      break;
    case 'transaksi':
      await renderTransaksiPage(main, appState, 'transaksi');
      break;
    case 'riwayat':
      await renderTransaksiPage(main, appState, 'riwayat');
      break;
    case 'kas-setoran':
      await renderKasSetoranPage(main, appState);
      break;
    case 'laporan':
      await renderLaporanPage(main, appState);
      break;
    case 'printer':
      await renderPrinterPage(main, appState);
      break;
    case 'notifikasi':
      await renderNotificationsPage(main, appState);
      break;
    case 'audit':
      await renderAuditPage(main);
      break;
    case 'kesehatan':
      await renderHealthAndBackupPage(main, appState);
      break;
    case 'bantuan':
      renderHelpAndProfilePage(main, appState, 'bantuan');
      break;
    case 'profil':
      renderHelpAndProfilePage(main, appState, 'profil');
      break;
    default:
      await renderDashboard(main, appState, navigateTo);
  }
}

async function enterAppShell() {
  try {
    const authRes = await loadCurrentProfile();
    if (!authRes) {
      document.getElementById('auth-view').classList.remove('hidden');
      document.getElementById('app-shell').classList.add('hidden');
      return;
    }

    appState.user = authRes.user;
    appState.profil = authRes.profil;
    appState.lembaga = await loadInstitutionProfile();

    document.getElementById('auth-view').classList.add('hidden');
    document.getElementById('app-shell').classList.remove('hidden');

    document.getElementById('sidebar-pesantren-name').textContent = appState.lembaga?.nama_pesantren || 'BayarSantri';
    document.getElementById('sidebar-role-badge').textContent = appState.profil.peran_kode;
    document.getElementById('topbar-user-name').textContent = appState.profil.nama_lengkap;
    document.getElementById('topbar-user-role').textContent = appState.profil.peran_kode;
    document.getElementById('topbar-avatar').textContent = (appState.profil.nama_lengkap || 'S')[0].toUpperCase();
    document.getElementById('sidebar-version').textContent = `v${APP_CONFIG.APP_VERSION} • WIB`;

    document.body.classList.add(`density-${appState.profil.kepadatan_tabel || 'nyaman'}`);

    await refreshNotificationBadge();
    await navigateTo('dashboard');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function initAuthEvents() {
  if (!isSupabaseConfigured()) {
    document.getElementById('config-warning-box')?.classList.remove('hidden');
  }

  document.querySelectorAll('[data-auth-tab]').forEach((tab) => {
    tab.onclick = () => {
      document.querySelectorAll('[data-auth-tab]').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      const isLogin = tab.dataset.authTab === 'login';
      document.getElementById('login-form').classList.toggle('hidden', !isLogin);
      document.getElementById('activate-form').classList.toggle('hidden', isLogin);
    };
  });

  document.querySelectorAll('.toggle-pw').forEach((btn) => {
    btn.onclick = () => {
      const input = document.getElementById(btn.dataset.target);
      if (input) input.type = input.type === 'password' ? 'text' : 'password';
    };
  });

  document.getElementById('login-form').onsubmit = async (e) => {
    e.preventDefault();
    const btn = document.getElementById('btn-login');
    btn.disabled = true;
    try {
      await loginWithEmail(
        document.getElementById('login-email').value,
        document.getElementById('login-password').value
      );
      await enterAppShell();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  };

  document.getElementById('activate-form').onsubmit = async (e) => {
    e.preventDefault();
    const btn = document.getElementById('btn-activate');
    btn.disabled = true;
    try {
      await activateWithInviteCode(
        document.getElementById('act-code').value,
        document.getElementById('act-email').value,
        document.getElementById('act-password').value
      );
      showToast('Akun berhasil diaktifkan!', 'success');
      await enterAppShell();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  };
}

function initShellEvents() {
  document.getElementById('btn-toggle-sidebar').onclick = () => {
    document.getElementById('app-sidebar').classList.toggle('open');
    document.getElementById('sidebar-backdrop').classList.toggle('hidden');
  };
  document.getElementById('btn-close-sidebar').onclick = closeMobileSidebar;
  document.getElementById('sidebar-backdrop').onclick = closeMobileSidebar;

  document.getElementById('btn-user-menu').onclick = () => {
    document.getElementById('user-dropdown').classList.toggle('hidden');
  };

  document.querySelectorAll('[data-nav]').forEach((item) => {
    item.onclick = () => {
      document.getElementById('user-dropdown').classList.add('hidden');
      navigateTo(item.dataset.nav);
    };
  });

  document.getElementById('btn-notif-bell').onclick = () => navigateTo('notifikasi');
  document.getElementById('btn-quick-qr').onclick = () => {
    openQrScannerModal((santri) => navigateTo('santri', santri.nis));
  };

  document.getElementById('global-search-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.value.trim()) {
      navigateTo('santri', e.target.value.trim());
    }
  });

  document.getElementById('btn-logout').onclick = async () => {
    await logoutUser();
    document.getElementById('app-shell').classList.add('hidden');
    document.getElementById('auth-view').classList.remove('hidden');
  };

  document.getElementById('modal-close').onclick = closeModal;
  document.getElementById('modal-overlay').onclick = (e) => {
    if (e.target.id === 'modal-overlay') closeModal();
  };
}

document.addEventListener('DOMContentLoaded', () => {
  attachRippleHandlers();
  setupConnectionWatcher();
  setupPwaInstall();
  initAuthEvents();
  initShellEvents();
  enterAppShell();
});
