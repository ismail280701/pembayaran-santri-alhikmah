
// ============================================================================
// kas-setoran.js — Pengelolaan Kas Masuk/Keluar, Saldo Petugas, Setoran & Shift
// ============================================================================
import { getSupabase } from './supabase-client.js';
import {
  closeModal,
  escapeHtml,
  formatRupiah,
  formatTanggalWIB,
  openModal,
  renderEmptyState,
  renderSkeleton,
  showToast,
  statusBadge
} from './utils.js';

export async function renderKasSetoranPage(container, state) {
  const peran = state.profil.peran_kode;
  const isAdmin = peran === 'admin';
  const isPimpinan = peran === 'pimpinan';
  const isPetugas = peran === 'petugas';

  container.innerHTML = `
    <div class="glass-panel panel-card mb-2">
      <div class="flex-between">
        <div>
          <h2 style="font-size:1.25rem;font-weight:800">Kas, Shift &amp; Setoran Berjenjang</h2>
          <p class="text-muted" style="font-size:0.84rem">Pemantauan saldo petugas, kas operasional, setoran petugas ke admin, dan admin ke pimpinan.</p>
        </div>
        <div class="flex-gap">
          ${isPetugas || isAdmin ? `<button type="button" id="btn-new-setoran" class="btn btn-gold btn-sm ripple">+ Ajukan Setoran</button>` : ''}
          ${isAdmin ? `<button type="button" id="btn-new-kas" class="btn btn-outline-gold btn-sm">+ Catat Kas Keluar/Masuk</button>` : ''}
        </div>
      </div>
    </div>

    <div class="cards-grid-2">
      <div class="surface-card panel-card">
        <h3 class="mb-1">Daftar Setoran</h3>
        <div id="setoran-list">${renderSkeleton(4)}</div>
      </div>
      <div class="surface-card panel-card">
        <h3 class="mb-1">Mutasi Kas Keuangan</h3>
        <div id="kas-list">${renderSkeleton(4)}</div>
      </div>
    </div>
  `;

  const sb = getSupabase();

  async function loadData() {
    const [sRes, kRes] = await Promise.all([
      sb.from('setoran').select('*').order('waktu_setor', { ascending: false }).limit(50),
      sb.from('kas_keuangan').select('*').order('dibuat_pada', { ascending: false }).limit(50)
    ]);

    const sEl = document.getElementById('setoran-list');
    const setoran = sRes.data || [];
    if (!setoran.length) {
      sEl.innerHTML = renderEmptyState('Belum Ada Setoran', 'Pengajuan setoran petugas atau admin akan tampil di sini.', '🏦');
    } else {
      sEl.innerHTML = setoran
        .map(
          (s) => `
          <div style="padding:0.65rem 0;border-bottom:1px solid #E2E8F0">
            <div class="flex-between">
              <strong>${escapeHtml(s.nomor_setoran)}</strong>
              ${statusBadge(s.status)}
            </div>
            <div class="text-muted" style="font-size:0.78rem">${escapeHtml(s.tipe_setoran.replace(/_/g, ' '))} • ${formatTanggalWIB(s.waktu_setor, true)}</div>
            <div class="flex-between mt-1" style="font-size:0.84rem">
              <span>Fisik: <strong>${formatRupiah(s.nominal_fisik)}</strong> (Selisih: ${formatRupiah(s.selisih)})</span>
              ${s.status === 'menunggu' && ((s.tipe_setoran === 'petugas_ke_admin' && isAdmin) || (s.tipe_setoran === 'admin_ke_pimpinan' && isPimpinan)) ? `
                <div class="flex-gap">
                  <button type="button" class="btn btn-gold btn-sm btn-verif-setoran" data-id="${s.id}" data-ok="1">Verifikasi</button>
                  <button type="button" class="btn btn-danger btn-sm btn-verif-setoran" data-id="${s.id}" data-ok="0">Tolak</button>
                </div>
              ` : ''}
            </div>
          </div>
        `
        )
        .join('');

      sEl.querySelectorAll('.btn-verif-setoran').forEach((b) => {
        b.onclick = async () => {
          const ok = b.dataset.ok === '1';
          const cat = ok ? 'Diverifikasi sesuai fisik' : prompt('Alasan penolakan setoran:') || 'Ditolak';
          const { error } = await sb.rpc('verifikasi_setoran', { p_setoran_id: b.dataset.id, p_disetujui: ok, p_catatan: cat });
          if (error) return showToast(error.message, 'error');
          showToast('Status setoran diperbarui.', 'success');
          loadData();
        };
      });
    }

    const kEl = document.getElementById('kas-list');
    const kas = kRes.data || [];
    if (!kas.length) {
      kEl.innerHTML = renderEmptyState('Belum Ada Mutasi Kas', 'Mutasi kas masuk dan keluar akan tercatat otomatis.', '📒');
    } else {
      kEl.innerHTML = kas
        .map(
          (k) => `
          <div style="padding:0.55rem 0;border-bottom:1px solid #E2E8F0">
            <div class="flex-between">
              <strong style="font-size:0.86rem">${escapeHtml(k.keterangan)}</strong>
              <strong style="color:${k.jenis === 'masuk' ? '#059669' : '#DC2626'}">${k.jenis === 'masuk' ? '+' : '-'}${formatRupiah(k.nominal)}</strong>
            </div>
            <div class="text-muted" style="font-size:0.74rem">${escapeHtml(k.kode_kas)} • ${formatTanggalWIB(k.tanggal_kas)}</div>
          </div>
        `
        )
        .join('');
    }
  }

  document.getElementById('btn-new-setoran')?.addEventListener('click', () => {
    openModal(
      'Ajukan Setoran Kas',
      `
      <form id="setoran-form">
        <div class="form-group">
          <label>Tipe Setoran</label>
          <select id="st-tipe">
            ${isPetugas || isAdmin ? '<option value="petugas_ke_admin">Petugas ke Admin</option>' : ''}
            ${isAdmin ? '<option value="admin_ke_pimpinan">Admin ke Pimpinan</option>' : ''}
          </select>
        </div>
        <div class="form-grid">
          <div class="form-group"><label>Nominal Sistem (Rp)</label><input type="number" id="st-sistem" min="0" required /></div>
          <div class="form-group"><label>Nominal Fisik Disetor (Rp)</label><input type="number" id="st-fisik" min="0" required /></div>
        </div>
        <div class="form-group"><label>Catatan / Rekonsiliasi</label><textarea id="st-catatan" rows="2"></textarea></div>
        <button type="submit" class="btn btn-gold btn-block">Kirim Pengajuan Setoran</button>
      </form>
      `
    );
    document.getElementById('setoran-form').onsubmit = async (e) => {
      e.preventDefault();
      const { error } = await sb.rpc('ajukan_setoran', {
        p_tipe_setoran: document.getElementById('st-tipe').value,
        p_nominal_sistem: Number(document.getElementById('st-sistem').value),
        p_nominal_fisik: Number(document.getElementById('st-fisik').value),
        p_catatan: document.getElementById('st-catatan').value.trim()
      });
      if (error) return showToast(error.message, 'error');
      showToast('Pengajuan setoran terkirim.', 'success');
      closeModal();
      loadData();
    };
  });

  document.getElementById('btn-new-kas')?.addEventListener('click', () => {
    openModal(
      'Catat Kas Operasional',
      `
      <form id="kas-form">
        <div class="form-grid">
          <div class="form-group"><label>Jenis</label><select id="kf-jenis"><option value="keluar">Kas Keluar</option><option value="masuk">Kas Masuk</option></select></div>
          <div class="form-group"><label>Nominal (Rp)</label><input type="number" id="kf-nom" min="1" required /></div>
        </div>
        <div class="form-group"><label>Kategori</label><input type="text" id="kf-kat" required placeholder="operasional / listrik / konsumsi" /></div>
        <div class="form-group"><label>Keterangan *</label><input type="text" id="kf-ket" required /></div>
        <button type="submit" class="btn btn-gold btn-block">Simpan Mutasi Kas</button>
      </form>
      `
    );
    document.getElementById('kas-form').onsubmit = async (e) => {
      e.preventDefault();
      const { error } = await sb.from('kas_keuangan').insert({
        kode_kas: `KAS-${Date.now()}`,
        jenis: document.getElementById('kf-jenis').value,
        kategori: document.getElementById('kf-kat').value.trim(),
        nominal: Number(document.getElementById('kf-nom').value),
        metode_kode: 'tunai',
        keterangan: document.getElementById('kf-ket').value.trim(),
        dibuat_oleh: state.user.id
      });
      if (error) return showToast(error.message, 'error');
      showToast('Mutasi kas berhasil dicatat.', 'success');
      closeModal();
      loadData();
    };
  });

  await loadData();
}
