
// ============================================================================
// laporan.js — Laporan & Analitik Keuangan + Ekspor PDF (Kop) & Excel
// ============================================================================
import { getSupabase } from './supabase-client.js';
import { escapeHtml, formatRupiah, formatTanggalWIB, renderEmptyState, renderSkeleton, showToast, statusBadge } from './utils.js';

export async function renderLaporanPage(container, state) {
  container.innerHTML = `
    <div class="surface-card panel-card">
      <div class="flex-between mb-2">
        <div>
          <h2 style="font-size:1.25rem;font-weight:800">Laporan &amp; Analitik Keuangan</h2>
          <p class="text-muted" style="font-size:0.84rem">Filter rentang tanggal harian/mingguan/bulanan/tahunan dan ekspor PDF/Excel berkop pesantren.</p>
        </div>
        <div class="flex-gap">
          <button type="button" id="btn-exp-pdf" class="btn btn-gold btn-sm">📄 Ekspor PDF</button>
          <button type="button" id="btn-exp-xlsx" class="btn btn-primary btn-sm">📊 Ekspor Excel</button>
        </div>
      </div>

      <div class="form-grid mb-2">
        <div class="form-group">
          <label>Jenis Laporan</label>
          <select id="lap-jenis">
            <option value="transaksi">Transaksi Pembayaran</option>
            <option value="tunggakan">Daftar Tunggakan Santri</option>
            <option value="kas">Kas Masuk &amp; Keluar</option>
            <option value="setoran">Setoran Petugas &amp; Admin</option>
          </select>
        </div>
        <div class="form-group">
          <label>Periode Cepat</label>
          <select id="lap-periode">
            <option value="harian">Hari Ini</option>
            <option value="mingguan">7 Hari Terakhir</option>
            <option value="bulanan" selected>Bulan Ini</option>
            <option value="tahunan">Tahun Ini</option>
            <option value="semua">Semua Waktu</option>
          </select>
        </div>
      </div>

      <div id="lap-summary" class="mb-2"></div>
      <div id="lap-table-wrap" class="table-wrap">${renderSkeleton(5)}</div>
    </div>
  `;

  const sb = getSupabase();
  let currentRows = [];
  let currentTitle = 'Laporan Keuangan';

  function getStartDate(mode) {
    const now = new Date();
    if (mode === 'harian') return new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (mode === 'mingguan') return new Date(now.getTime() - 7 * 86400000);
    if (mode === 'bulanan') return new Date(now.getFullYear(), now.getMonth(), 1);
    if (mode === 'tahunan') return new Date(now.getFullYear(), 0, 1);
    return null;
  }

  async function loadReport() {
    const jenis = document.getElementById('lap-jenis').value;
    const per = document.getElementById('lap-periode').value;
    const start = getStartDate(per);
    const wrap = document.getElementById('lap-table-wrap');
    const sumEl = document.getElementById('lap-summary');
    wrap.innerHTML = renderSkeleton(4);

    if (jenis === 'transaksi') {
      currentTitle = 'Laporan Transaksi Pembayaran';
      let q = sb.from('transaksi_pembayaran').select('nomor_transaksi, total_bayar, metode_kode, status, waktu_transaksi, santri(nis, nama_lengkap)').order('waktu_transaksi', { ascending: false });
      if (start) q = q.gte('waktu_transaksi', start.toISOString());
      const { data } = await q.limit(500);
      currentRows = (data || []).map((r) => ({
        Nomor: r.nomor_transaksi,
        Tanggal: formatTanggalWIB(r.waktu_transaksi, true),
        NIS: r.santri?.nis || '-',
        Santri: r.santri?.nama_lengkap || '-',
        Metode: r.metode_kode.toUpperCase(),
        Nominal: Number(r.total_bayar),
        Status: r.status
      }));
    } else if (jenis === 'tunggakan') {
      currentTitle = 'Laporan Tunggakan Santri';
      const { data } = await sb
        .from('tagihan')
        .select('kode_tagihan, total_wajib, total_terbayar, status, santri(nis, nama_lengkap), jenis_pembayaran(nama)')
        .in('status', ['belum_bayar', 'sebagian'])
        .limit(500);
      currentRows = (data || []).map((r) => ({
        Kode: r.kode_tagihan,
        NIS: r.santri?.nis || '-',
        Santri: r.santri?.nama_lengkap || '-',
        Jenis: r.jenis_pembayaran?.nama || '-',
        Wajib: Number(r.total_wajib),
        Terbayar: Number(r.total_terbayar),
        Tunggakan: Math.max(Number(r.total_wajib) - Number(r.total_terbayar), 0),
        Status: r.status
      }));
    } else if (jenis === 'kas') {
      currentTitle = 'Laporan Kas Masuk & Keluar';
      let q = sb.from('kas_keuangan').select('*').order('tanggal_kas', { ascending: false });
      if (start) q = q.gte('tanggal_kas', start.toISOString().slice(0, 10));
      const { data } = await q.limit(500);
      currentRows = (data || []).map((r) => ({
        Kode: r.kode_kas,
        Tanggal: formatTanggalWIB(r.tanggal_kas),
        Jenis: r.jenis.toUpperCase(),
        Kategori: r.kategori,
        Keterangan: r.keterangan,
        Nominal: Number(r.nominal)
      }));
    } else {
      currentTitle = 'Laporan Setoran';
      const { data } = await sb.from('setoran').select('*').order('waktu_setor', { ascending: false }).limit(300);
      currentRows = (data || []).map((r) => ({
        Nomor: r.nomor_setoran,
        Tipe: r.tipe_setoran,
        Tanggal: formatTanggalWIB(r.waktu_setor, true),
        Sistem: Number(r.nominal_sistem),
        Fisik: Number(r.nominal_fisik),
        Selisih: Number(r.selisih),
        Status: r.status
      }));
    }

    if (!currentRows.length) {
      sumEl.innerHTML = '';
      wrap.innerHTML = renderEmptyState('Data Laporan Kosong', 'Tidak ada catatan pada filter periode ini.', '📊');
      return;
    }

    const cols = Object.keys(currentRows[0]);
    const totalNom = currentRows.reduce((acc, r) => acc + Number(r.Nominal ?? r.Tunggakan ?? r.Fisik ?? 0), 0);
    sumEl.innerHTML = `<div class="badge-pill badge-info" style="padding:0.45rem 0.9rem">Total Rekaman: ${currentRows.length} | Akumulasi Nilai: ${formatRupiah(totalNom)}</div>`;

    wrap.innerHTML = `
      <table class="data-table">
        <thead><tr>${cols.map((c) => `<th>${escapeHtml(c)}</th>`).join('')}</tr></thead>
        <tbody>
          ${currentRows
            .map(
              (row) => `<tr>${cols.map((c) => {
                const val = row[c];
                if (['Nominal', 'Wajib', 'Terbayar', 'Tunggakan', 'Sistem', 'Fisik', 'Selisih'].includes(c)) return `<td>${formatRupiah(val)}</td>`;
                if (c === 'Status') return `<td>${statusBadge(val)}</td>`;
                return `<td>${escapeHtml(val)}</td>`;
              }).join('')}</tr>`
            )
            .join('')}
        </tbody>
      </table>
    `;
  }

  document.getElementById('lap-jenis').onchange = loadReport;
  document.getElementById('lap-periode').onchange = loadReport;

  document.getElementById('btn-exp-xlsx').onclick = () => {
    if (!currentRows.length) return showToast('Tidak ada data untuk diekspor.', 'warning');
    const ws = window.XLSX.utils.json_to_sheet(currentRows);
    const wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, ws, 'Laporan');
    window.XLSX.writeFile(wb, `${currentTitle.replace(/\s+/g, '_')}.xlsx`);
  };

  document.getElementById('btn-exp-pdf').onclick = () => {
    if (!currentRows.length) return showToast('Tidak ada data untuk diekspor.', 'warning');
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'landscape' });
    const namaPesantren = state.lembaga?.nama_pesantren || 'Pondok Pesantren';
    const alamat = state.lembaga?.alamat || '';

    doc.setFontSize(14);
    doc.text(namaPesantren, 14, 15);
    doc.setFontSize(9);
    if (alamat) doc.text(alamat, 14, 21);
    doc.setFontSize(11);
    doc.text(`${currentTitle} (Dicetak: ${formatTanggalWIB(new Date().toISOString(), true)})`, 14, 28);

    const cols = Object.keys(currentRows[0]);
    const body = currentRows.map((r) => cols.map((c) => (typeof r[c] === 'number' ? formatRupiah(r[c]) : String(r[c]))));

    doc.autoTable({
      head: [cols],
      body,
      startY: 33,
      styles: { fontSize: 8 }
    });
    doc.save(`${currentTitle.replace(/\s+/g, '_')}.pdf`);
  };

  await loadReport();
}
