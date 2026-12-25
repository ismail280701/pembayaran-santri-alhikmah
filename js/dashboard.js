
// ============================================================================
// dashboard.js — Dashboard Khusus 5 Role + Pintasan + Grafik + Kapasitas
// ============================================================================
import { getSupabase } from './supabase-client.js';
import {
  animateCountUp,
  escapeHtml,
  formatRupiah,
  formatTanggalWIB,
  renderEmptyState,
  renderSkeleton,
  showToast,
  statusBadge
} from './utils.js';

let chartInstance = null;

export async function renderDashboard(container, state, navigateTo) {
  const peran = state.profil.peran_kode;
  const nowStr = formatTanggalWIB(new Date().toISOString(), true);

  container.innerHTML = `
    <div class="flex-between mb-2">
      <div>
        <h2 style="font-size:1.35rem;font-weight:800">Assalamu'alaikum, ${escapeHtml(state.profil.nama_lengkap)} 👋</h2>
        <p class="text-muted" style="font-size:0.86rem">Selamat datang di ${escapeHtml(state.lembaga?.nama_pesantren || 'Sistem Pembayaran Santri')}</p>
      </div>
      <div class="badge-pill" style="padding:0.45rem 0.85rem;border:1px solid rgba(212,175,95,0.28)">
        📅 ${escapeHtml(nowStr)}
      </div>
    </div>

    <div id="dash-stats" class="stats-grid">
      <div class="stat-card stat-blue">${renderSkeleton(2)}</div>
      <div class="stat-card stat-gold">${renderSkeleton(2)}</div>
      <div class="stat-card stat-emerald">${renderSkeleton(2)}</div>
      <div class="stat-card stat-crimson">${renderSkeleton(2)}</div>
    </div>

    <!-- Pintasan Dapat Dikonfigurasi -->
    <div class="glass-panel panel-card mt-2">
      <div class="panel-title">
        <span>⚡ Pintasan Cepat</span>
        <button type="button" id="btn-config-shortcuts" class="btn btn-ghost btn-sm">⚙ Atur Pintasan</button>
      </div>
      <div id="dash-shortcuts" class="flex-gap"></div>
    </div>

    <div id="dash-main-grid" class="dashboard-split">
      <div class="glass-panel panel-card">
        <div class="panel-title">
          <span>📈 Grafik Keuangan</span>
          <span class="badge-pill">6 Bulan Terakhir</span>
        </div>
        <div style="position:relative;height:250px">
          <canvas id="finance-chart"></canvas>
        </div>
      </div>

      <div class="glass-panel panel-card">
        <div class="panel-title">
          <span>🕒 Aktivitas Terbaru</span>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-see-all-act">Lihat Semua →</button>
        </div>
        <div id="dash-activities">${renderSkeleton(4)}</div>
      </div>
    </div>

    <div id="dash-extra" class="mt-2"></div>
  `;

  renderShortcutsBar(state, navigateTo);

  if (peran === 'santri' || peran === 'wali') {
    await loadSantriWaliDashboard(state, navigateTo);
  } else {
    await loadStaffDashboard(state, navigateTo);
  }
}

function renderShortcutsBar(state, navigateTo) {
  const peran = state.profil.peran_kode;
  const defaults = {
    admin: ['transaksi', 'santri', 'tagihan', 'printer'],
    pimpinan: ['laporan', 'kas-setoran', 'audit', 'kesehatan'],
    petugas: ['transaksi', 'santri', 'kas-setoran', 'printer'],
    santri: ['tagihan-saya', 'riwayat', 'notifikasi'],
    wali: ['tagihan-saya', 'riwayat', 'notifikasi']
  };
  const labels = {
    transaksi: '💳 Input Pembayaran',
    santri: '👥 Data Santri',
    tagihan: '🧾 Kelola Tagihan',
    'tagihan-saya': '🧾 Tagihan & Tunggakan',
    riwayat: '📜 Riwayat Pembayaran',
    'kas-setoran': '🏦 Kas & Setoran',
    laporan: '📊 Laporan Keuangan',
    printer: '🖨 Buku Pembayaran',
    audit: '🛡 Audit Log',
    notifikasi: '🔔 Notifikasi',
    kesehatan: '🩺 Kesehatan Sistem'
  };

  const saved = Array.isArray(state.profil.pintasan_dashboard) && state.profil.pintasan_dashboard.length
    ? state.profil.pintasan_dashboard
    : defaults[peran] || [];

  const bar = document.getElementById('dash-shortcuts');
  if (!bar) return;
  bar.innerHTML = saved
    .map((key) => `<button type="button" class="btn btn-outline-gold btn-sm ripple" data-go="${key}">${labels[key] || key}</button>`)
    .join('');

  bar.querySelectorAll('[data-go]').forEach((btn) => {
    btn.onclick = () => navigateTo(btn.dataset.go);
  });

  document.getElementById('btn-config-shortcuts').onclick = async () => {
    const sb = getSupabase();
    const allKeys = Object.keys(labels);
    const chosen = prompt(
      `Masukkan daftar pintasan dipisah koma (pilihan: ${allKeys.join(', ')})`,
      saved.join(',')
    );
    if (!chosen) return;
    const arr = chosen.split(',').map((s) => s.trim()).filter((s) => labels[s]);
    if (!arr.length) return showToast('Tidak ada kode pintasan yang valid.', 'warning');
    const { error } = await sb.from('profil_pengguna').update({ pintasan_dashboard: arr }).eq('id', state.profil.id);
    if (error) return showToast(error.message, 'error');
    state.profil.pintasan_dashboard = arr;
    renderShortcutsBar(state, navigateTo);
    showToast('Pintasan dashboard diperbarui.', 'success');
  };
}

async function loadStaffDashboard(state, navigateTo) {
  const sb = getSupabase();
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const [santriRes, trxRes, tagihanRes, kasRes] = await Promise.all([
    sb.from('santri').select('id', { count: 'exact', head: true }).eq('status', 'aktif'),
    sb.from('transaksi_pembayaran').select('id, total_bayar, metode_kode, status, waktu_transaksi, nomor_transaksi, santri(nama_lengkap)').eq('status', 'berhasil').order('waktu_transaksi', { ascending: false }).limit(200),
    sb.from('tagihan').select('total_wajib, total_terbayar, status').neq('status', 'dibatalkan'),
    sb.from('kas_keuangan').select('jenis, nominal, tanggal_kas').order('tanggal_kas', { ascending: false }).limit(200)
  ]);

  const totalSantri = santriRes.count || 0;
  const trxList = trxRes.data || [];
  const todayTrx = trxList.filter((t) => new Date(t.waktu_transaksi) >= todayStart);
  const pemasukanHariIni = todayTrx.reduce((a, b) => a + Number(b.total_bayar), 0);

  const tagihanList = tagihanRes.data || [];
  const totalWajib = tagihanList.reduce((a, b) => a + Number(b.total_wajib || 0), 0);
  const totalTerbayar = tagihanList.reduce((a, b) => a + Number(b.total_terbayar || 0), 0);
  const totalTunggakan = Math.max(totalWajib - totalTerbayar, 0);
  const persenLunas = totalWajib > 0 ? Math.round((totalTerbayar / totalWajib) * 100) : 0;

  const statsEl = document.getElementById('dash-stats');
  statsEl.innerHTML = `
    <div class="stat-card stat-blue">
      <div class="stat-card-top"><span class="stat-label">Santri Aktif</span><span class="stat-icon">👥</span></div>
      <div class="stat-value" id="sv-1">0</div>
      <div class="stat-sub">Terdaftar aktif</div>
    </div>
    <div class="stat-card stat-gold">
      <div class="stat-card-top"><span class="stat-label">Pemasukan Hari Ini</span><span class="stat-icon">💰</span></div>
      <div class="stat-value" id="sv-2">Rp 0</div>
      <div class="stat-sub">${todayTrx.length} transaksi hari ini</div>
    </div>
    <div class="stat-card stat-emerald">
      <div class="stat-card-top"><span class="stat-label">Persentase Pelunasan</span><span class="stat-icon">✅</span></div>
      <div class="stat-value" id="sv-3">0%</div>
      <div class="stat-sub">Dari seluruh tagihan aktif</div>
    </div>
    <div class="stat-card stat-crimson">
      <div class="stat-card-top"><span class="stat-label">Total Tunggakan</span><span class="stat-icon">⚠️</span></div>
      <div class="stat-value" id="sv-4">Rp 0</div>
      <div class="stat-sub">Belum terbayar</div>
    </div>
  `;

  animateCountUp(document.getElementById('sv-1'), totalSantri, false);
  animateCountUp(document.getElementById('sv-2'), pemasukanHariIni, true);
  document.getElementById('sv-3').textContent = `${persenLunas}%`;
  animateCountUp(document.getElementById('sv-4'), totalTunggakan, true);

  // Aktivitas terbaru
  const actEl = document.getElementById('dash-activities');
  if (!trxList.length) {
    actEl.innerHTML = renderEmptyState('Belum Ada Transaksi', 'Transaksi pembayaran yang masuk akan tampil di sini secara real-time.', '💳');
  } else {
    actEl.innerHTML = trxList
      .slice(0, 5)
      .map(
        (t) => `
        <div class="flex-between mb-1" style="padding:0.55rem 0;border-bottom:1px solid rgba(255,255,255,0.08)">
          <div>
            <strong style="font-size:0.86rem">${escapeHtml(t.santri?.nama_lengkap || 'Santri')}</strong>
            <div class="text-muted" style="font-size:0.75rem">${escapeHtml(t.nomor_transaksi)} • ${escapeHtml(t.metode_kode.toUpperCase())}</div>
          </div>
          <div class="text-right">
            <strong class="text-gold">${formatRupiah(t.total_bayar)}</strong>
            <div class="text-muted" style="font-size:0.72rem">${formatTanggalWIB(t.waktu_transaksi, true)}</div>
          </div>
        </div>
      `
      )
      .join('');
  }

  document.getElementById('btn-see-all-act').onclick = () =>
    navigateTo(state.profil.peran_kode === 'pimpinan' ? 'audit' : 'transaksi');

  renderFinanceChart(kasRes.data || []);

  // Indikator kapasitas Supabase Free untuk Admin & Pimpinan
  if (['admin', 'pimpinan'].includes(state.profil.peran_kode)) {
    const { data: health } = await sb.rpc('cek_kesehatan_dan_kapasitas');
    if (health) {
      const dbPct = Math.min(Math.round((health.db_terpakai_bytes / health.db_batas_bytes) * 100), 100);
      const stPct = Math.min(Math.round((health.storage_terpakai_bytes / health.storage_batas_bytes) * 100), 100);
      document.getElementById('dash-extra').innerHTML = `
        <div class="glass-panel panel-card">
          <div class="panel-title"><span>☁️ Indikator Kapasitas Supabase Free Tier</span><span class="badge-pill">v${escapeHtml(health.versi_aplikasi)}</span></div>
          <div class="cards-grid-2">
            <div>
              <div class="flex-between"><small>Database PostgreSQL</small><small>${(health.db_terpakai_bytes / 1048576).toFixed(1)} / 500 MB (${dbPct}%)</small></div>
              <div style="height:8px;background:rgba(255,255,255,0.1);border-radius:999px;margin-top:6px;overflow:hidden">
                <div style="width:${dbPct}%;height:100%;background:${dbPct > 80 ? '#EF4444' : '#D4AF5F'}"></div>
              </div>
            </div>
            <div>
              <div class="flex-between"><small>Storage Private Buckets</small><small>${(health.storage_terpakai_bytes / 1048576).toFixed(1)} / 1024 MB (${stPct}%)</small></div>
              <div style="height:8px;background:rgba(255,255,255,0.1);border-radius:999px;margin-top:6px;overflow:hidden">
                <div style="width:${stPct}%;height:100%;background:${stPct > 80 ? '#EF4444' : '#10B981'}"></div>
              </div>
            </div>
          </div>
        </div>
      `;
    }
  }
}

async function loadSantriWaliDashboard(state, navigateTo) {
  const sb = getSupabase();
  const [santriRes, tagihanRes, trxRes] = await Promise.all([
    sb.from('santri').select('id, nis, nama_lengkap, status, kelas(nama), kamar(nama)'),
    sb.from('tagihan').select('id, kode_tagihan, total_wajib, total_terbayar, status, tanggal_jatuh_tempo, jenis_pembayaran(nama)').neq('status', 'dibatalkan'),
    sb.from('transaksi_pembayaran').select('id, nomor_transaksi, total_bayar, status, metode_kode, waktu_transaksi').order('waktu_transaksi', { ascending: false }).limit(10)
  ]);

  const santriList = santriRes.data || [];
  const tagihanList = tagihanRes.data || [];
  const trxList = trxRes.data || [];

  const totalKewajiban = tagihanList.reduce((a, b) => a + Number(b.total_wajib || 0), 0);
  const totalTerbayar = tagihanList.reduce((a, b) => a + Number(b.total_terbayar || 0), 0);
  const tunggakan = Math.max(totalKewajiban - totalTerbayar, 0);
  const aktifCount = tagihanList.filter((t) => ['belum_bayar', 'sebagian'].includes(t.status)).length;

  document.getElementById('dash-stats').innerHTML = `
    <div class="stat-card stat-blue">
      <div class="stat-card-top"><span class="stat-label">Santri Terhubung</span><span class="stat-icon">🎓</span></div>
      <div class="stat-value">${santriList.length}</div>
      <div class="stat-sub">${escapeHtml(santriList[0]?.nama_lengkap || 'Belum ditautkan')}</div>
    </div>
    <div class="stat-card stat-emerald">
      <div class="stat-card-top"><span class="stat-label">Sudah Terbayar</span><span class="stat-icon">✅</span></div>
      <div class="stat-value">${formatRupiah(totalTerbayar)}</div>
      <div class="stat-sub">Total pembayaran sah</div>
    </div>
    <div class="stat-card stat-crimson">
      <div class="stat-card-top"><span class="stat-label">Total Tunggakan</span><span class="stat-icon">⚠️</span></div>
      <div class="stat-value">${formatRupiah(tunggakan)}</div>
      <div class="stat-sub">${aktifCount} tagihan aktif</div>
    </div>
    <div class="stat-card stat-gold">
      <div class="stat-card-top"><span class="stat-label">Transaksi Terakhir</span><span class="stat-icon">🧾</span></div>
      <div class="stat-value">${trxList[0] ? formatRupiah(trxList[0].total_bayar) : 'Rp 0'}</div>
      <div class="stat-sub">${trxList[0] ? escapeHtml(trxList[0].nomor_transaksi) : 'Belum ada transaksi'}</div>
    </div>
  `;

  const actEl = document.getElementById('dash-activities');
  actEl.innerHTML = trxList.length
    ? trxList.slice(0, 5).map((t) => `
      <div class="flex-between mb-1" style="padding:0.5rem 0;border-bottom:1px solid rgba(255,255,255,0.08)">
        <div><strong>${escapeHtml(t.nomor_transaksi)}</strong><div class="text-muted" style="font-size:0.75rem">${formatTanggalWIB(t.waktu_transaksi, true)}</div></div>
        <div class="text-right"><strong>${formatRupiah(t.total_bayar)}</strong><div>${statusBadge(t.status)}</div></div>
      </div>`).join('')
    : renderEmptyState('Belum Ada Pembayaran', 'Riwayat pembayaran santri akan muncul di sini.', '🧾');

  document.getElementById('btn-see-all-act').onclick = () => navigateTo('riwayat');
  renderFinanceChart([]);
}

function renderFinanceChart(kasData) {
  const canvas = document.getElementById('finance-chart');
  if (!canvas || !window.Chart) return;
  if (chartInstance) chartInstance.destroy();

  const months = [];
  const masukMap = {};
  const keluarMap = {};
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleDateString('id-ID', { month: 'short', year: '2-digit' });
    months.push({ key, label });
    masukMap[key] = 0;
    keluarMap[key] = 0;
  }

  kasData.forEach((k) => {
    const key = String(k.tanggal_kas || '').slice(0, 7);
    if (masukMap[key] !== undefined) {
      if (k.jenis === 'masuk') masukMap[key] += Number(k.nominal || 0);
      else keluarMap[key] += Number(k.nominal || 0);
    }
  });

  chartInstance = new window.Chart(canvas, {
    type: 'line',
    data: {
      labels: months.map((m) => m.label),
      datasets: [
        {
          label: 'Pemasukan',
          data: months.map((m) => masukMap[m.key]),
          borderColor: '#3B82F6',
          backgroundColor: 'rgba(59,130,246,0.18)',
          tension: 0.35,
          fill: true
        },
        {
          label: 'Pengeluaran',
          data: months.map((m) => keluarMap[m.key]),
          borderColor: '#D4AF5F',
          backgroundColor: 'rgba(212,175,95,0.16)',
          tension: 0.35,
          fill: true
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { labels: { color: '#E2E8F0' } } },
      scales: {
        x: { ticks: { color: '#94A3B8' }, grid: { color: 'rgba(255,255,255,0.06)' } },
        y: { ticks: { color: '#94A3B8' }, grid: { color: 'rgba(255,255,255,0.06)' } }
      }
    }
  });
}
