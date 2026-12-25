
// ============================================================================
// audit.js — Audit Log, Kesehatan Sistem, Backup JSON, Bantuan & Pengaturan
// ============================================================================
import { getSupabase } from './supabase-client.js';
import {
  escapeHtml,
  formatTanggalWIB,
  renderEmptyState,
  renderSkeleton,
  showToast,
  statusBadge
} from './utils.js';

export async function renderAuditPage(container) {
  container.innerHTML = `
    <div class="surface-card panel-card">
      <div class="flex-between mb-2">
        <div>
          <h2 style="font-size:1.25rem;font-weight:800">🛡 Audit Log &amp; Keamanan</h2>
          <p class="text-muted" style="font-size:0.84rem">Rekam jejak seluruh perubahan data sensitif (pelaku, waktu, nilai sebelum &amp; sesudah).</p>
        </div>
      </div>
      <div id="audit-table-wrap" class="table-wrap">${renderSkeleton(5)}</div>
    </div>
  `;

  const sb = getSupabase();
  const { data, error } = await sb.from('audit_log').select('*').order('waktu', { ascending: false }).limit(100);
  const wrap = document.getElementById('audit-table-wrap');
  if (error) {
    wrap.innerHTML = renderEmptyState('Gagal Memuat Audit Log', error.message, '⚠️');
    return;
  }
  if (!data?.length) {
    wrap.innerHTML = renderEmptyState('Belum Ada Log', 'Aktivitas sistem akan tercatat di sini.', '🛡');
    return;
  }

  wrap.innerHTML = `
    <table class="data-table">
      <thead><tr><th>Waktu</th><th>Pelaku</th><th>Aksi</th><th>Tabel</th><th>Keterangan</th></tr></thead>
      <tbody>
        ${data
          .map(
            (a) => `
            <tr>
              <td>${formatTanggalWIB(a.waktu, true)}</td>
              <td><strong>${escapeHtml(a.pelaku_nama)}</strong><div class="text-muted" style="font-size:0.72rem">${escapeHtml(a.pelaku_peran)}</div></td>
              <td><span class="badge-pill badge-info">${escapeHtml(a.aksi)}</span></td>
              <td><code>${escapeHtml(a.nama_tabel)}</code></td>
              <td>${escapeHtml(a.keterangan || '-')}</td>
            </tr>
          `
          )
          .join('')}
      </tbody>
    </table>
  `;
}

export async function renderHealthAndBackupPage(container, state) {
  const isAdmin = state.profil.peran_kode === 'admin';
  container.innerHTML = `
    <div class="cards-grid-2">
      <div class="glass-panel panel-card">
        <h3 class="mb-2">🩺 Pemeriksaan Kesehatan Sistem</h3>
        <div id="health-box">${renderSkeleton(4)}</div>
      </div>
      <div class="glass-panel panel-card">
        <h3 class="mb-2">💾 Backup &amp; Pengaturan Lembaga</h3>
        ${isAdmin ? `
          <button type="button" id="btn-backup-json" class="btn btn-gold btn-block mb-1">⬇ Unduh Backup Data JSON</button>
          <button type="button" id="btn-toggle-maint" class="btn btn-outline-gold btn-block mb-2">🚧 Toggle Mode Pemeliharaan</button>
          <div class="form-group">
            <label>Buat Undangan Akun Baru (Petugas / Wali / Santri)</label>
            <div class="form-grid">
              <input type="text" id="inv-nama" placeholder="Nama Lengkap" />
              <input type="email" id="inv-email" placeholder="Email" />
              <select id="inv-role">
                <option value="petugas">Petugas Pembayaran</option>
                <option value="wali">Wali Santri</option>
                <option value="santri">Santri</option>
                <option value="pimpinan">Pimpinan</option>
              </select>
              <button type="button" id="btn-create-invite" class="btn btn-primary btn-sm">+ Buat Kode Aktivasi</button>
            </div>
            <div id="invite-result" class="mt-1"></div>
          </div>
        ` : '<p class="text-muted">Backup dan undangan akun hanya dapat dijalankan oleh Admin.</p>'}
      </div>
    </div>
  `;

  const sb = getSupabase();
  const { data: h, error } = await sb.rpc('cek_kesehatan_dan_kapasitas');
  const hBox = document.getElementById('health-box');
  if (error || !h) {
    hBox.innerHTML = `<div class="alert-box alert-warning">Gagal memeriksa kesehatan: ${escapeHtml(error?.message || 'Koneksi terputus')}</div>`;
  } else {
    hBox.innerHTML = `
      <p><strong>Supabase Database:</strong> ${statusBadge('aktif')} (${escapeHtml(h.status_database)})</p>
      <p class="mt-1"><strong>Supabase Auth:</strong> ${statusBadge('aktif')} (Sesi Terautentikasi)</p>
      <p class="mt-1"><strong>Supabase Storage:</strong> ${statusBadge('aktif')} (${(h.storage_terpakai_bytes / 1048576).toFixed(2)} MB / 1024 MB)</p>
      <p class="mt-1"><strong>Versi Aplikasi:</strong> v${escapeHtml(h.versi_aplikasi)}</p>
      <p class="mt-1"><strong>Waktu Server (WIB):</strong> ${formatTanggalWIB(h.waktu_server, true)}</p>
    `;
  }

  document.getElementById('btn-backup-json')?.addEventListener('click', async () => {
    const [santri, tagihan, trx, kas] = await Promise.all([
      sb.from('santri').select('*'),
      sb.from('tagihan').select('*'),
      sb.from('transaksi_pembayaran').select('*'),
      sb.from('kas_keuangan').select('*')
    ]);
    const payload = {
      exported_at: new Date().toISOString(),
      santri: santri.data || [],
      tagihan: tagihan.data || [],
      transaksi: trx.data || [],
      kas: kas.data || []
    };
    const jsonStr = JSON.stringify(payload, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `backup-santri-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();

    await sb.from('metadata_backup').insert({
      jenis: 'ekspor_json',
      nama_file: a.download,
      jumlah_tabel: 4,
      ukuran_byte: jsonStr.length,
      dibuat_oleh: state.user.id
    });
    showToast('Backup JSON berhasil diunduh dan dicatat.', 'success');
  });

  document.getElementById('btn-toggle-maint')?.addEventListener('click', async () => {
    const current = Boolean(state.lembaga?.mode_pemeliharaan);
    const { error: uErr } = await sb.from('profil_lembaga').update({ mode_pemeliharaan: !current }).eq('id', state.lembaga.id);
    if (uErr) return showToast(uErr.message, 'error');
    state.lembaga.mode_pemeliharaan = !current;
    showToast(`Mode pemeliharaan ${!current ? 'DIAKTIFKAN' : 'DIMATIKAN'}.`, 'info');
  });

  document.getElementById('btn-create-invite')?.addEventListener('click', async () => {
    const nama = document.getElementById('inv-nama').value.trim();
    const email = document.getElementById('inv-email').value.trim();
    const role = document.getElementById('inv-role').value;
    if (!nama || !email) return showToast('Nama dan email wajib diisi.', 'warning');
    const kode = `INV-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
    const { error: iErr } = await sb.from('undangan_akun').insert({
      email,
      peran_kode: role,
      nama_lengkap: nama,
      kode_aktivasi: kode,
      dibuat_oleh: state.user.id
    });
    if (iErr) return showToast(iErr.message, 'error');
    document.getElementById('invite-result').innerHTML = `
      <div class="alert-box" style="background:rgba(16,185,129,0.16);border:1px solid #10B981">
        Kode Aktivasi: <strong>${kode}</strong><br/>
        <small>Berikan kode ini kepada ${escapeHtml(nama)} untuk aktivasi di tab "Aktivasi Kode Undangan".</small>
      </div>
    `;
  });
}

export function renderHelpAndProfilePage(container, state, mode = 'profil') {
  if (mode === 'bantuan') {
    container.innerHTML = `
      <div class="glass-panel panel-card">
        <h2 class="mb-2">❓ Pusat Bantuan</h2>
        <div class="accordion-item">
          <button type="button" class="accordion-trigger">1. Bagaimana cara mencetak ke buku pembayaran fisik? ▾</button>
          <div class="accordion-content">Buka menu <strong>Buku Pembayaran</strong>, sesuaikan lebar/tinggi buku (mm) dan offset X/Y, lalu tekan <em>Cetak Uji Kalibrasi</em> sebelum mencetak transaksi asli.</div>
        </div>
        <div class="accordion-item">
          <button type="button" class="accordion-trigger">2. Mengapa pembayaran tidak bisa dilakukan dua kali untuk tagihan lunas? ▾</button>
          <div class="accordion-content">Sistem menggunakan <code>idempotency_key</code> dan penguncian baris PostgreSQL (<code>FOR UPDATE</code>) untuk mencegah pembayaran ganda saat koneksi lambat.</div>
        </div>
        <div class="accordion-item">
          <button type="button" class="accordion-trigger">3. Bagaimana wali santri memantau beberapa anak? ▾</button>
          <div class="accordion-content">Admin menghubungkan akun wali dengan beberapa santri melalui tabel relasi wali-santri. Setelah terhubung, semua anak otomatis muncul di dashboard wali.</div>
        </div>
      </div>
    `;
    return;
  }

  container.innerHTML = `
    <div class="glass-panel panel-card">
      <h2 class="mb-2">👤 Profil &amp; Preferensi Tampilan</h2>
      <p><strong>Nama:</strong> ${escapeHtml(state.profil.nama_lengkap)}</p>
      <p><strong>Email:</strong> ${escapeHtml(state.profil.email)}</p>
      <p><strong>Peran:</strong> ${escapeHtml(state.profil.peran_kode.toUpperCase())}</p>

      <div class="form-group mt-2" style="max-width:300px">
        <label>Kepadatan Tabel</label>
        <select id="pref-density">
          <option value="ringkas" ${state.profil.kepadatan_tabel === 'ringkas' ? 'selected' : ''}>Ringkas</option>
          <option value="nyaman" ${state.profil.kepadatan_tabel === 'nyaman' ? 'selected' : ''}>Nyaman (Default)</option>
          <option value="lega" ${state.profil.kepadatan_tabel === 'lega' ? 'selected' : ''}>Lega</option>
        </select>
      </div>
      <button type="button" id="btn-save-pref" class="btn btn-gold btn-sm">Simpan Preferensi</button>
    </div>
  `;

  document.getElementById('btn-save-pref').onclick = async () => {
    const sb = getSupabase();
    const density = document.getElementById('pref-density').value;
    const { error } = await sb.from('profil_pengguna').update({ kepadatan_tabel: density }).eq('id', state.profil.id);
    if (error) return showToast(error.message, 'error');
    state.profil.kepadatan_tabel = density;
    document.body.classList.remove('density-ringkas', 'density-nyaman', 'density-lega');
    document.body.classList.add(`density-${density}`);
    showToast('Preferensi tampilan disimpan.', 'success');
  };
}
