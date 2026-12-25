
// ============================================================================
// santri.js — Manajemen Data Santri, Impor/Ekspor CSV, Deteksi Ganda, QR Card
// ============================================================================
import { getSupabase, uploadPrivateFile } from './supabase-client.js';
import { renderQrToElement } from './qr.js';
import {
  closeModal,
  confirmAction,
  escapeHtml,
  openModal,
  renderEmptyState,
  renderSkeleton,
  showToast,
  statusBadge
} from './utils.js';

export async function renderSantriPage(container, state, initialSearch = '') {
  const isAdmin = state.profil.peran_kode === 'admin';

  container.innerHTML = `
    <div class="surface-card panel-card">
      <div class="flex-between mb-2">
        <div>
          <h2 style="font-size:1.25rem;font-weight:800">Data Santri</h2>
          <p class="text-muted" style="font-size:0.84rem">Kelola identitas santri, kelas, kamar, QR Code, dan arsip otomatis.</p>
        </div>
        <div class="flex-gap">
          ${isAdmin ? `<button type="button" id="btn-import-santri" class="btn btn-ghost btn-sm" style="color:#0F172A;border:1px solid #CBD5E1">📥 Impor CSV</button>` : ''}
          <button type="button" id="btn-export-santri" class="btn btn-ghost btn-sm" style="color:#0F172A;border:1px solid #CBD5E1">📤 Ekspor Excel/CSV</button>
          ${isAdmin ? `<button type="button" id="btn-add-santri" class="btn btn-gold btn-sm ripple">+ Tambah Santri</button>` : ''}
        </div>
      </div>

      <div class="flex-gap mb-2">
        <input type="search" id="santri-search" value="${escapeHtml(initialSearch)}" placeholder="Cari nama, NIS, atau NIK..." style="flex:1;min-width:200px;padding:0.55rem 0.8rem;border-radius:10px;border:1px solid #CBD5E1" />
        <select id="santri-filter-status" style="padding:0.55rem 0.8rem;border-radius:10px;border:1px solid #CBD5E1">
          <option value="">Semua Status</option>
          <option value="aktif" selected>Aktif</option>
          <option value="nonaktif">Nonaktif</option>
          <option value="alumni">Alumni</option>
        </select>
      </div>

      <div id="santri-grid" class="cards-grid-2">${renderSkeleton(4)}</div>
    </div>
  `;

  const sb = getSupabase();
  let kelasList = [];
  let kamarList = [];
  let allSantri = [];

  async function loadMasterAndData() {
    const [kRes, kmRes, sRes] = await Promise.all([
      sb.from('kelas').select('id, nama').eq('aktif', true).order('nama'),
      sb.from('kamar').select('id, nama').eq('aktif', true).order('nama'),
      sb.from('santri').select('*, kelas(nama), kamar(nama)').order('nama_lengkap')
    ]);
    kelasList = kRes.data || [];
    kamarList = kmRes.data || [];
    allSantri = sRes.data || [];
    renderGrid();
  }

  function renderGrid() {
    const q = document.getElementById('santri-search').value.trim().toLowerCase();
    const st = document.getElementById('santri-filter-status').value;
    const filtered = allSantri.filter((s) => {
      const matchQ = !q || s.nama_lengkap.toLowerCase().includes(q) || s.nis.toLowerCase().includes(q) || (s.nik || '').toLowerCase().includes(q);
      const matchSt = !st || s.status === st;
      return matchQ && matchSt;
    });

    const grid = document.getElementById('santri-grid');
    if (!filtered.length) {
      grid.innerHTML = `<div style="grid-column:1/-1">${renderEmptyState('Belum Ada Data Santri', 'Tambahkan santri baru atau ubah kata kunci pencarian.', '👥')}</div>`;
      return;
    }

    grid.innerHTML = filtered
      .map(
        (s) => `
        <div class="panel-card" style="background:#F8FAFC;border:1px solid #E2E8F0;cursor:pointer" data-santri-id="${s.id}">
          <div class="flex-between">
            <div style="min-width:0">
              <strong style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(s.nama_lengkap)}</strong>
              <small class="text-muted">NIS. ${escapeHtml(s.nis)}</small>
              <div class="text-muted" style="font-size:0.76rem;margin-top:2px">${escapeHtml(s.kelas?.nama || '-')} • ${escapeHtml(s.kamar?.nama || '-')}</div>
            </div>
            ${statusBadge(s.status)}
          </div>
        </div>
      `
      )
      .join('');

    grid.querySelectorAll('[data-santri-id]').forEach((card) => {
      card.onclick = () => openSantriDetail(card.dataset.santriId);
    });
  }

  function openSantriDetail(id) {
    const s = allSantri.find((x) => x.id === id);
    if (!s) return;
    openModal(
      `Detail Santri — ${s.nama_lengkap}`,
      `
      <div class="flex-between mb-2">
        <div>
          <p><strong>NIS:</strong> ${escapeHtml(s.nis)} | <strong>NIK:</strong> ${escapeHtml(s.nik || '-')}</p>
          <p><strong>Kelas / Kamar:</strong> ${escapeHtml(s.kelas?.nama || '-')} / ${escapeHtml(s.kamar?.nama || '-')}</p>
          <p><strong>Wali:</strong> ${escapeHtml(s.nama_ayah || '-')} / ${escapeHtml(s.no_hp_wali || '-')}</p>
          <p><strong>Status:</strong> ${statusBadge(s.status)}</p>
        </div>
        <div id="detail-qr-box" style="padding:8px;background:#fff;border-radius:10px"></div>
      </div>
      ${isAdmin ? `
        <div class="flex-gap mt-2">
          <button type="button" id="btn-edit-santri" class="btn btn-gold btn-sm">✏ Edit Data</button>
          ${s.status === 'aktif' ? `<button type="button" id="btn-archive-santri" class="btn btn-danger btn-sm">📦 Arsipkan (Alumni/Nonaktif)</button>` : ''}
        </div>
      ` : ''}
      `
    );
    renderQrToElement(document.getElementById('detail-qr-box'), s.qr_token, 108);

    if (isAdmin) {
      document.getElementById('btn-edit-santri')?.addEventListener('click', () => openSantriForm(s));
      document.getElementById('btn-archive-santri')?.addEventListener('click', async () => {
        const ok = await confirmAction('Arsipkan Santri', `Ubah status ${s.nama_lengkap} menjadi alumni? Transaksi historis tetap tersimpan aman.`);
        if (!ok) return;
        const { error } = await sb.from('santri').update({ status: 'alumni', tanggal_keluar: new Date().toISOString().slice(0, 10) }).eq('id', s.id);
        if (error) return showToast(error.message, 'error');
        showToast('Santri berhasil diarsipkan.', 'success');
        closeModal();
        loadMasterAndData();
      });
    }
  }

  function openSantriForm(existing = null) {
    openModal(
      existing ? 'Edit Data Santri' : 'Tambah Santri Baru',
      `
      <form id="santri-form">
        <div class="form-grid">
          <div class="form-group"><label>NIS *</label><input type="text" id="sf-nis" required value="${escapeHtml(existing?.nis || '')}" /></div>
          <div class="form-group"><label>NIK</label><input type="text" id="sf-nik" value="${escapeHtml(existing?.nik || '')}" /></div>
          <div class="form-group"><label>Nama Lengkap *</label><input type="text" id="sf-nama" required value="${escapeHtml(existing?.nama_lengkap || '')}" /></div>
          <div class="form-group">
            <label>Jenis Kelamin</label>
            <select id="sf-jk">
              <option value="L" ${existing?.jenis_kelamin === 'L' ? 'selected' : ''}>Laki-laki</option>
              <option value="P" ${existing?.jenis_kelamin === 'P' ? 'selected' : ''}>Perempuan</option>
            </select>
          </div>
          <div class="form-group">
            <label>Kelas</label>
            <select id="sf-kelas">
              <option value="">- Pilih Kelas -</option>
              ${kelasList.map((k) => `<option value="${k.id}" ${existing?.kelas_id === k.id ? 'selected' : ''}>${escapeHtml(k.nama)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Kamar</label>
            <select id="sf-kamar">
              <option value="">- Pilih Kamar -</option>
              ${kamarList.map((km) => `<option value="${km.id}" ${existing?.kamar_id === km.id ? 'selected' : ''}>${escapeHtml(km.nama)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group"><label>Nama Ayah / Wali</label><input type="text" id="sf-ayah" value="${escapeHtml(existing?.nama_ayah || '')}" /></div>
          <div class="form-group"><label>No. HP Wali</label><input type="text" id="sf-hp" value="${escapeHtml(existing?.no_hp_wali || '')}" /></div>
        </div>
        <div class="form-group"><label>Alamat</label><textarea id="sf-alamat" rows="2">${escapeHtml(existing?.alamat || '')}</textarea></div>
        <div class="form-group"><label>Foto Santri (Opsional, Private Bucket)</label><input type="file" id="sf-foto" accept="image/*" /></div>
        <button type="submit" class="btn btn-gold btn-block">Simpan Data Santri</button>
      </form>
      `
    );

    document.getElementById('santri-form').onsubmit = async (e) => {
      e.preventDefault();
      const nis = document.getElementById('sf-nis').value.trim();
      const nik = document.getElementById('sf-nik').value.trim() || null;

      // Deteksi data ganda sebelum simpan
      if (!existing && allSantri.some((x) => x.nis === nis || (nik && x.nik === nik))) {
        return showToast('Deteksi Ganda: NIS atau NIK sudah terdaftar!', 'warning');
      }

      let fotoPath = existing?.foto_path || '';
      const fotoFile = document.getElementById('sf-foto').files[0];
      if (fotoFile) {
        fotoPath = await uploadPrivateFile('foto-santri', `santri/${nis}-${Date.now()}.jpg`, fotoFile);
      }

      const payload = {
        nis,
        nik,
        nama_lengkap: document.getElementById('sf-nama').value.trim(),
        jenis_kelamin: document.getElementById('sf-jk').value,
        kelas_id: document.getElementById('sf-kelas').value || null,
        kamar_id: document.getElementById('sf-kamar').value || null,
        nama_ayah: document.getElementById('sf-ayah').value.trim(),
        no_hp_wali: document.getElementById('sf-hp').value.trim(),
        alamat: document.getElementById('sf-alamat').value.trim(),
        foto_path: fotoPath
      };

      const { error } = existing
        ? await sb.from('santri').update(payload).eq('id', existing.id)
        : await sb.from('santri').insert(payload);

      if (error) return showToast(error.message, 'error');
      showToast('Data santri berhasil disimpan.', 'success');
      closeModal();
      loadMasterAndData();
    };
  }

  document.getElementById('santri-search').oninput = renderGrid;
  document.getElementById('santri-filter-status').onchange = renderGrid;
  document.getElementById('btn-add-santri')?.addEventListener('click', () => openSantriForm(null));

  document.getElementById('btn-export-santri').onclick = () => {
    if (!allSantri.length) return showToast('Tidak ada data untuk diekspor.', 'warning');
    const rows = allSantri.map((s) => ({
      NIS: s.nis,
      NIK: s.nik || '',
      Nama: s.nama_lengkap,
      JK: s.jenis_kelamin,
      Kelas: s.kelas?.nama || '',
      Kamar: s.kamar?.nama || '',
      Status: s.status,
      HP_Wali: s.no_hp_wali || ''
    }));
    const ws = window.XLSX.utils.json_to_sheet(rows);
    const wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, ws, 'DataSantri');
    window.XLSX.writeFile(wb, 'Data_Santri.xlsx');
  };

  document.getElementById('btn-import-santri')?.addEventListener('click', () => {
    openModal(
      'Impor Santri dari CSV/Excel',
      `
      <p class="text-muted mb-2" style="font-size:0.84rem">Format kolom wajib: <code>nis, nama_lengkap, jenis_kelamin</code> (L/P). Kolom opsional: <code>nik, nama_ayah, no_hp_wali, alamat</code>.</p>
      <input type="file" id="imp-file" accept=".csv,.xlsx,.xls" class="mb-2" />
      <button type="button" id="btn-run-import" class="btn btn-gold btn-block">Proses Impor</button>
      `
    );
    document.getElementById('btn-run-import').onclick = async () => {
      const file = document.getElementById('imp-file').files[0];
      if (!file) return showToast('Pilih file terlebih dahulu.', 'warning');
      const buf = await file.arrayBuffer();
      const wb = window.XLSX.read(buf);
      const rows = window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]);
      const clean = rows
        .filter((r) => r.nis && r.nama_lengkap)
        .map((r) => ({
          nis: String(r.nis).trim(),
          nik: r.nik ? String(r.nik).trim() : null,
          nama_lengkap: String(r.nama_lengkap).trim(),
          jenis_kelamin: String(r.jenis_kelamin || 'L').toUpperCase() === 'P' ? 'P' : 'L',
          nama_ayah: r.nama_ayah || '',
          no_hp_wali: r.no_hp_wali ? String(r.no_hp_wali) : '',
          alamat: r.alamat || ''
        }));
      if (!clean.length) return showToast('Tidak ada baris valid.', 'warning');
      const { error } = await sb.from('santri').upsert(clean, { onConflict: 'nis' });
      if (error) return showToast(error.message, 'error');
      showToast(`${clean.length} data santri berhasil diimpor.`, 'success');
      closeModal();
      loadMasterAndData();
    };
  });

  await loadMasterAndData();
}
