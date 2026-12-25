
// ============================================================================
// tagihan.js — Jenis Pembayaran, Periode, Tagihan Massal/Individual, Diskon
// ============================================================================
import { getSupabase } from './supabase-client.js';
import {
  closeModal,
  confirmAction,
  escapeHtml,
  formatRupiah,
  formatTanggalWIB,
  openModal,
  renderEmptyState,
  renderSkeleton,
  showToast,
  statusBadge
} from './utils.js';

export async function renderTagihanPage(container, state) {
  const peran = state.profil.peran_kode;
  const isAdmin = peran === 'admin';
  const isSantriOrWali = ['santri', 'wali'].includes(peran);

  container.innerHTML = `
    <div class="surface-card panel-card">
      <div class="flex-between mb-2">
        <div>
          <h2 style="font-size:1.25rem;font-weight:800">${isSantriOrWali ? 'Tagihan &amp; Tunggakan' : 'Jenis Pembayaran &amp; Tagihan'}</h2>
          <p class="text-muted" style="font-size:0.84rem">Kelola tagihan SPP bulanan, nonbulanan, cicilan, diskon, dan tunggakan.</p>
        </div>
        ${isAdmin ? `
          <div class="flex-gap">
            <button type="button" id="btn-manage-jenis" class="btn btn-ghost btn-sm" style="color:#0F172A;border:1px solid #CBD5E1">⚙ Jenis Pembayaran</button>
            <button type="button" id="btn-create-batch-bill" class="btn btn-gold btn-sm ripple">+ Terbitkan Tagihan</button>
          </div>
        ` : ''}
      </div>

      <div class="flex-gap mb-2">
        <select id="filter-tagihan-status" style="padding:0.5rem 0.75rem;border-radius:10px;border:1px solid #CBD5E1">
          <option value="">Semua Status</option>
          <option value="belum_bayar">Belum Bayar</option>
          <option value="sebagian">Sebagian (Cicilan)</option>
          <option value="lunas">Lunas</option>
          <option value="dibebaskan">Dibebaskan</option>
        </select>
        <input type="search" id="filter-tagihan-q" placeholder="Cari kode tagihan atau nama santri..." style="flex:1;min-width:180px;padding:0.5rem 0.75rem;border-radius:10px;border:1px solid #CBD5E1" />
      </div>

      <div id="tagihan-table-wrap" class="table-wrap">${renderSkeleton(5)}</div>
    </div>
  `;

  const sb = getSupabase();
  let tagihanList = [];

  async function loadTagihan() {
    const { data, error } = await sb
      .from('tagihan')
      .select('*, santri(nis, nama_lengkap), jenis_pembayaran(nama, sifat), periode_pembayaran(nama)')
      .neq('status', 'dibatalkan')
      .order('dibuat_pada', { ascending: false })
      .limit(300);

    if (error) {
      document.getElementById('tagihan-table-wrap').innerHTML = renderEmptyState('Gagal Memuat Tagihan', error.message, '⚠️');
      return;
    }
    tagihanList = data || [];
    renderTable();
  }

  function renderTable() {
    const st = document.getElementById('filter-tagihan-status').value;
    const q = document.getElementById('filter-tagihan-q').value.trim().toLowerCase();
    const filtered = tagihanList.filter((t) => {
      const mSt = !st || t.status === st;
      const mQ =
        !q ||
        t.kode_tagihan.toLowerCase().includes(q) ||
        (t.santri?.nama_lengkap || '').toLowerCase().includes(q) ||
        (t.jenis_pembayaran?.nama || '').toLowerCase().includes(q);
      return mSt && mQ;
    });

    const wrap = document.getElementById('tagihan-table-wrap');
    if (!filtered.length) {
      wrap.innerHTML = renderEmptyState('Belum Ada Tagihan', 'Belum ada tagihan yang sesuai filter saat ini.', '🧾');
      return;
    }

    wrap.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Kode</th>
            <th>Santri</th>
            <th>Jenis &amp; Periode</th>
            <th>Wajib</th>
            <th>Terbayar</th>
            <th>Sisa</th>
            <th>Status</th>
            ${isAdmin ? '<th>Aksi</th>' : ''}
          </tr>
        </thead>
        <tbody>
          ${filtered
            .map((t) => {
              const sisa = Math.max(Number(t.total_wajib) - Number(t.total_terbayar), 0);
              return `
              <tr>
                <td><strong>${escapeHtml(t.kode_tagihan)}</strong><div class="text-muted" style="font-size:0.72rem">JT: ${formatTanggalWIB(t.tanggal_jatuh_tempo)}</div></td>
                <td>${escapeHtml(t.santri?.nama_lengkap || '-')}<div class="text-muted" style="font-size:0.72rem">${escapeHtml(t.santri?.nis || '')}</div></td>
                <td>${escapeHtml(t.jenis_pembayaran?.nama || '-')}<div class="text-muted" style="font-size:0.72rem">${escapeHtml(t.periode_pembayaran?.nama || 'Non-bulanan')}</div></td>
                <td>${formatRupiah(t.total_wajib)}</td>
                <td>${formatRupiah(t.total_terbayar)}</td>
                <td><strong>${formatRupiah(sisa)}</strong></td>
                <td>${statusBadge(t.status)}</td>
                ${isAdmin ? `
                  <td>
                    <button type="button" class="btn btn-ghost btn-sm btn-diskon" data-id="${t.id}" style="color:#0F172A;border:1px solid #CBD5E1">Diskon/Bebas</button>
                  </td>
                ` : ''}
              </tr>
            `;
            })
            .join('')}
        </tbody>
      </table>
    `;

    if (isAdmin) {
      wrap.querySelectorAll('.btn-diskon').forEach((btn) => {
        btn.onclick = () => openDiskonModal(btn.dataset.id);
      });
    }
  }

  async function openDiskonModal(tagihanId) {
    const t = tagihanList.find((x) => x.id === tagihanId);
    if (!t) return;
    openModal(
      `Diskon / Pembebasan — ${t.kode_tagihan}`,
      `
      <p class="mb-2">Santri: <strong>${escapeHtml(t.santri?.nama_lengkap)}</strong> | Nominal Awal: <strong>${formatRupiah(t.nominal_awal)}</strong></p>
      <form id="diskon-form">
        <div class="form-group">
          <label>Nominal Diskon (Rp)</label>
          <input type="number" id="df-diskon" min="0" max="${t.nominal_awal}" value="${t.diskon || 0}" required />
        </div>
        <div class="form-group">
          <label>Alasan Otorisasi *</label>
          <input type="text" id="df-alasan" required placeholder="Contoh: Beasiswa yatim / keringanan pengurus" value="${escapeHtml(t.alasan_diskon || '')}" />
        </div>
        <label class="flex-gap mb-2" style="font-size:0.85rem">
          <input type="checkbox" id="df-bebas" /> Bebaskan penuh (lunaskan dengan diskon 100%)
        </label>
        <button type="submit" class="btn btn-gold btn-block">Terapkan Diskon</button>
      </form>
      `
    );

    document.getElementById('df-bebas').onchange = (e) => {
      if (e.target.checked) document.getElementById('df-diskon').value = t.nominal_awal;
    };

    document.getElementById('diskon-form').onsubmit = async (e) => {
      e.preventDefault();
      const diskon = Number(document.getElementById('df-diskon').value);
      const alasan = document.getElementById('df-alasan').value.trim();
      const bebas = document.getElementById('df-bebas').checked || diskon >= Number(t.nominal_awal);

      const { error } = await sb
        .from('tagihan')
        .update({
          diskon,
          alasan_diskon: alasan,
          diotorisasi_oleh: state.user.id,
          status: bebas ? 'dibebaskan' : t.status
        })
        .eq('id', t.id);

      if (error) return showToast(error.message, 'error');
      showToast('Diskon/pembebasan tagihan diperbarui.', 'success');
      closeModal();
      loadTagihan();
    };
  }

  async function openBatchBillModal() {
    const [jRes, taRes, pRes, kRes] = await Promise.all([
      sb.from('jenis_pembayaran').select('*').eq('aktif', true).order('nama'),
      sb.from('tahun_ajaran').select('*').order('tanggal_mulai', { ascending: false }),
      sb.from('periode_pembayaran').select('*').order('urutan'),
      sb.from('kelas').select('*').eq('aktif', true).order('nama')
    ]);

    const jenis = jRes.data || [];
    const ta = taRes.data || [];
    const periode = pRes.data || [];
    const kelas = kRes.data || [];

    if (!jenis.length || !ta.length) {
      return showToast('Lengkapi Tahun Ajaran dan Jenis Pembayaran terlebih dahulu.', 'warning');
    }

    openModal(
      'Terbitkan Tagihan (Massal / Per Kelas)',
      `
      <form id="batch-bill-form">
        <div class="form-group">
          <label>Jenis Pembayaran *</label>
          <select id="bb-jenis" required>
            ${jenis.map((j) => `<option value="${j.id}" data-nom="${j.nominal_default}">${escapeHtml(j.nama)} (${escapeHtml(j.sifat)})</option>`).join('')}
          </select>
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label>Tahun Ajaran *</label>
            <select id="bb-ta" required>
              ${ta.map((x) => `<option value="${x.id}" ${x.aktif ? 'selected' : ''}>${escapeHtml(x.nama)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Periode (Opsional)</label>
            <select id="bb-periode">
              <option value="">- Non-Bulanan / Tanpa Periode -</option>
              ${periode.map((p) => `<option value="${p.id}">${escapeHtml(p.nama)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Target Kelas</label>
            <select id="bb-kelas">
              <option value="">Semua Santri Aktif</option>
              ${kelas.map((k) => `<option value="${k.id}">${escapeHtml(k.nama)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Nominal (Rp) *</label>
            <input type="number" id="bb-nominal" min="0" required value="${jenis[0]?.nominal_default || 0}" />
          </div>
        </div>
        <div class="form-group">
          <label>Tanggal Jatuh Tempo *</label>
          <input type="date" id="bb-jt" required value="${new Date().toISOString().slice(0, 10)}" />
        </div>
        <button type="submit" class="btn btn-gold btn-block">Terbitkan Tagihan Sekarang</button>
      </form>
      `
    );

    document.getElementById('bb-jenis').onchange = (e) => {
      const opt = e.target.selectedOptions[0];
      document.getElementById('bb-nominal').value = opt?.dataset?.nom || 0;
    };

    document.getElementById('batch-bill-form').onsubmit = async (e) => {
      e.preventDefault();
      const { data, error } = await sb.rpc('buat_tagihan_massal', {
        p_jenis_pembayaran_id: document.getElementById('bb-jenis').value,
        p_tahun_ajaran_id: document.getElementById('bb-ta').value,
        p_periode_id: document.getElementById('bb-periode').value || null,
        p_nominal: Number(document.getElementById('bb-nominal').value),
        p_tanggal_jatuh_tempo: document.getElementById('bb-jt').value,
        p_kelas_id: document.getElementById('bb-kelas').value || null
      });
      if (error) return showToast(error.message, 'error');
      showToast(`Selesai! ${data.dibuat} tagihan dibuat, ${data.dilewati} dilewati (sudah ada).`, 'success');
      closeModal();
      loadTagihan();
    };
  }

  async function openManageJenisModal() {
    const { data: jenis } = await sb.from('jenis_pembayaran').select('*').order('nama');
    openModal(
      'Kelola Jenis Pembayaran',
      `
      <form id="add-jenis-form" class="mb-2">
        <div class="form-grid">
          <div class="form-group"><label>Kode *</label><input type="text" id="jp-kode" required placeholder="SPP-BULAN" /></div>
          <div class="form-group"><label>Nama *</label><input type="text" id="jp-nama" required placeholder="SPP Bulanan" /></div>
          <div class="form-group">
            <label>Kategori</label>
            <select id="jp-kat">
              <option value="spp">SPP Bulanan</option>
              <option value="makan">Uang Makan</option>
              <option value="ujian">Uang Ujian</option>
              <option value="pembangunan">Uang Pembangunan</option>
              <option value="kegiatan">Uang Kegiatan</option>
              <option value="pendaftaran">Uang Pendaftaran</option>
              <option value="custom">Custom</option>
            </select>
          </div>
          <div class="form-group">
            <label>Sifat</label>
            <select id="jp-sifat">
              <option value="bulanan">Bulanan</option>
              <option value="non_bulanan">Non-Bulanan</option>
            </select>
          </div>
          <div class="form-group"><label>Nominal Default (Rp)</label><input type="number" id="jp-nom" min="0" value="250000" required /></div>
        </div>
        <button type="submit" class="btn btn-gold btn-sm">+ Tambah Jenis</button>
      </form>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Kode</th><th>Nama</th><th>Sifat</th><th>Default</th></tr></thead>
          <tbody>
            ${(jenis || []).map((j) => `<tr><td>${escapeHtml(j.kode)}</td><td>${escapeHtml(j.nama)}</td><td>${escapeHtml(j.sifat)}</td><td>${formatRupiah(j.nominal_default)}</td></tr>`).join('')}
          </tbody>
        </table>
      </div>
      `
    );

    document.getElementById('add-jenis-form').onsubmit = async (e) => {
      e.preventDefault();
      const { error } = await sb.from('jenis_pembayaran').insert({
        kode: document.getElementById('jp-kode').value.trim().toUpperCase(),
        nama: document.getElementById('jp-nama').value.trim(),
        kategori: document.getElementById('jp-kat').value,
        sifat: document.getElementById('jp-sifat').value,
        nominal_default: Number(document.getElementById('jp-nom').value)
      });
      if (error) return showToast(error.message, 'error');
      showToast('Jenis pembayaran ditambahkan.', 'success');
      openManageJenisModal();
    };
  }

  document.getElementById('filter-tagihan-status').onchange = renderTable;
  document.getElementById('filter-tagihan-q').oninput = renderTable;
  document.getElementById('btn-create-batch-bill')?.addEventListener('click', openBatchBillModal);
  document.getElementById('btn-manage-jenis')?.addEventListener('click', openManageJenisModal);

  await loadTagihan();
}
