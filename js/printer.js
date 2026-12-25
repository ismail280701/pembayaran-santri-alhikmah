
// ============================================================================
// printer.js — Buku Pembayaran Santri, Kalibrasi Printer & Keterbatasan Browser
// ============================================================================
import { getSupabase } from './supabase-client.js';
import { renderQrToElement } from './qr.js';
import { escapeHtml, formatRupiah, formatTanggalWIB, renderEmptyState, renderSkeleton, showToast } from './utils.js';

function applyPrinterCssVars(profil) {
  if (!profil) return;
  const r = document.documentElement.style;
  r.setProperty('--book-width', `${profil.lebar_buku_mm}mm`);
  r.setProperty('--book-height', `${profil.tinggi_buku_mm}mm`);
  r.setProperty('--margin-top', `${profil.margin_atas_mm}mm`);
  r.setProperty('--margin-right', `${profil.margin_kanan_mm}mm`);
  r.setProperty('--margin-bottom', `${profil.margin_bawah_mm}mm`);
  r.setProperty('--margin-left', `${profil.margin_kiri_mm}mm`);
  r.setProperty('--offset-x', `${profil.offset_x_mm}mm`);
  r.setProperty('--offset-y', `${profil.offset_y_mm}mm`);
  r.setProperty('--font-pt', `${profil.ukuran_font_pt}pt`);
}

export async function printSingleTransactionToBook(transaksiId, state) {
  const sb = getSupabase();
  const [trxRes, profRes] = await Promise.all([
    sb.from('transaksi_pembayaran').select('*, santri(nis, nama_lengkap, kelas(nama))').eq('id', transaksiId).single(),
    sb.from('pengaturan_printer').select('*').eq('aktif', true).limit(1).maybeSingle()
  ]);

  if (trxRes.error || !trxRes.data) return showToast('Transaksi tidak ditemukan.', 'error');
  const trx = trxRes.data;
  const profil = profRes.data;
  applyPrinterCssVars(profil);

  const barisMulai = Number(prompt('Masukkan nomor baris kosong pada buku fisik (1 - 28):', '1') || '1');
  const spacerRows = Array.from({ length: Math.max(barisMulai - 1, 0) })
    .map(() => '<tr><td colspan="4" style="border-color:transparent;height:6mm">&nbsp;</td></tr>')
    .join('');

  const printArea = document.getElementById('print-area');
  printArea.innerHTML = `
    <table class="book-table no-border">
      <tbody>
        ${spacerRows}
        <tr>
          <td style="width:22%">${formatTanggalWIB(trx.waktu_transaksi)}</td>
          <td style="width:36%">${escapeHtml(trx.nomor_transaksi)}</td>
          <td style="width:24%;text-align:right">${formatRupiah(trx.total_bayar)}</td>
          <td style="width:18%;text-align:center">${escapeHtml(trx.metode_kode.toUpperCase())}</td>
        </tr>
      </tbody>
    </table>
  `;

  await sb.from('riwayat_cetak').insert({
    santri_id: trx.santri_id,
    transaksi_id: trx.id,
    jenis_cetak: 'transaksi',
    baris_mulai: barisMulai,
    profil_printer_id: profil?.id || null,
    dicetak_oleh: state.user.id
  });

  window.print();
}

export async function renderPrinterPage(container, state) {
  const isAdmin = state.profil.peran_kode === 'admin';

  container.innerHTML = `
    <div class="cards-grid-2">
      <!-- Panel Kalibrasi & Profil Printer -->
      <div class="surface-card panel-card">
        <h2 style="font-size:1.2rem;font-weight:800">🖨 Buku Pembayaran &amp; Kalibrasi Printer</h2>
        <p class="text-muted mb-2" style="font-size:0.83rem">Atur ukuran buku fisik (mm), margin, offset X/Y, dan ukuran font agar hasil cetak tepat di kolom buku.</p>

        <form id="printer-config-form">
          <div class="form-group">
            <label>Profil Printer Aktif</label>
            <select id="pr-select"></select>
          </div>
          <div class="form-grid">
            <div class="form-group"><label>Lebar Buku (mm)</label><input type="number" step="0.5" id="pr-w" required /></div>
            <div class="form-group"><label>Tinggi Buku (mm)</label><input type="number" step="0.5" id="pr-h" required /></div>
            <div class="form-group"><label>Margin Atas (mm)</label><input type="number" step="0.5" id="pr-mt" required /></div>
            <div class="form-group"><label>Margin Kiri (mm)</label><input type="number" step="0.5" id="pr-ml" required /></div>
            <div class="form-group"><label>Offset X (mm, geser kanan/kiri)</label><input type="number" step="0.5" id="pr-ox" required /></div>
            <div class="form-group"><label>Offset Y (mm, geser atas/bawah)</label><input type="number" step="0.5" id="pr-oy" required /></div>
            <div class="form-group"><label>Ukuran Huruf (pt)</label><input type="number" step="0.5" id="pr-pt" required /></div>
            <div class="form-group"><label>Baris per Halaman</label><input type="number" id="pr-rows" required /></div>
          </div>
          <div class="flex-gap">
            ${isAdmin ? `<button type="submit" class="btn btn-gold btn-sm">💾 Simpan Kalibrasi</button>` : ''}
            <button type="button" id="btn-test-calib" class="btn btn-primary btn-sm">📐 Cetak Uji Kalibrasi</button>
          </div>
        </form>

        <div class="alert-box mt-2" style="background:#FEF3C7;color:#92400E;border:1px solid #F59E0B;font-size:0.8rem">
          <strong>Catatan Keterbatasan Printer &amp; Browser:</strong><br/>
          1. Chrome Android menggunakan Android Print Spooler (Mopria/Wi-Fi/Bluetooth/Plugin vendor seperti Epson/Canon).<br/>
          2. Printer dot-matrix/passbook lawas (mis. Epson LQ-310) umumnya memerlukan PC Windows/Linux.<br/>
          3. Saat dialog cetak muncul, matikan <em>Headers and footers</em> dan atur skala <strong>100% (Actual Size)</strong>.
        </div>
      </div>

      <!-- Panel Cetak Identitas / Riwayat Buku Santri -->
      <div class="surface-card panel-card">
        <h3 class="mb-1">📖 Cetak Halaman Buku Santri</h3>
        <div class="form-group">
          <label>Pilih Santri</label>
          <select id="pr-santri-select"><option value="">Memuat santri...</option></select>
        </div>
        <div class="flex-gap mb-2">
          <button type="button" id="btn-print-id" class="btn btn-gold btn-sm">🪪 Cetak Halaman Identitas + QR</button>
          <button type="button" id="btn-print-history" class="btn btn-outline-gold btn-sm" style="color:#9E7727">📜 Cetak Riwayat Pembayaran</button>
        </div>

        <h4 class="mb-1">Pratinjau Cetak</h4>
        <div id="book-preview-box" style="border:1px dashed #94A3B8;padding:1rem;background:#FFFFFF;color:#000;border-radius:8px;min-height:220px;font-family:'Courier New',monospace;font-size:0.8rem">
          Pilih santri atau klik Cetak Uji Kalibrasi untuk melihat pratinjau.
        </div>
      </div>
    </div>
  `;

  const sb = getSupabase();
  let profiles = [];
  let activeProfile = null;
  let santriList = [];

  async function initPrinter() {
    const [pRes, sRes] = await Promise.all([
      sb.from('pengaturan_printer').select('*').order('nama_profil'),
      sb.from('santri').select('id, nis, nama_lengkap, alamat, qr_token, kelas(nama), kamar(nama)').eq('status', 'aktif').order('nama_lengkap')
    ]);
    profiles = pRes.data || [];
    santriList = sRes.data || [];

    const sel = document.getElementById('pr-select');
    sel.innerHTML = profiles.map((p) => `<option value="${p.id}" ${p.aktif ? 'selected' : ''}>${escapeHtml(p.nama_profil)}</option>`).join('');
    activeProfile = profiles.find((p) => p.aktif) || profiles[0];
    fillForm(activeProfile);

    const sSel = document.getElementById('pr-santri-select');
    sSel.innerHTML = `<option value="">-- Pilih Santri --</option>` + santriList.map((s) => `<option value="${s.id}">${escapeHtml(s.nama_lengkap)} (${escapeHtml(s.nis)})</option>`).join('');
  }

  function fillForm(p) {
    if (!p) return;
    document.getElementById('pr-w').value = p.lebar_buku_mm;
    document.getElementById('pr-h').value = p.tinggi_buku_mm;
    document.getElementById('pr-mt').value = p.margin_atas_mm;
    document.getElementById('pr-ml').value = p.margin_kiri_mm;
    document.getElementById('pr-ox').value = p.offset_x_mm;
    document.getElementById('pr-oy').value = p.offset_y_mm;
    document.getElementById('pr-pt').value = p.ukuran_font_pt;
    document.getElementById('pr-rows').value = p.baris_per_halaman;
    applyPrinterCssVars(p);
  }

  document.getElementById('pr-select').onchange = (e) => {
    activeProfile = profiles.find((p) => p.id === e.target.value);
    fillForm(activeProfile);
  };

  document.getElementById('printer-config-form').onsubmit = async (e) => {
    e.preventDefault();
    if (!activeProfile) return;
    const updated = {
      lebar_buku_mm: Number(document.getElementById('pr-w').value),
      tinggi_buku_mm: Number(document.getElementById('pr-h').value),
      margin_atas_mm: Number(document.getElementById('pr-mt').value),
      margin_kiri_mm: Number(document.getElementById('pr-ml').value),
      offset_x_mm: Number(document.getElementById('pr-ox').value),
      offset_y_mm: Number(document.getElementById('pr-oy').value),
      ukuran_font_pt: Number(document.getElementById('pr-pt').value),
      baris_per_halaman: Number(document.getElementById('pr-rows').value),
      aktif: true
    };
    await sb.from('pengaturan_printer').update({ aktif: false }).neq('id', activeProfile.id);
    const { error } = await sb.from('pengaturan_printer').update(updated).eq('id', activeProfile.id);
    if (error) return showToast(error.message, 'error');
    Object.assign(activeProfile, updated);
    applyPrinterCssVars(activeProfile);
    showToast('Kalibrasi printer disimpan.', 'success');
  };

  document.getElementById('btn-test-calib').onclick = () => {
    const html = `
      <div class="calibration-grid">
        <strong>UJI KALIBRASI BUKU PEMBAYARAN</strong><br/>
        Ukuran: ${document.getElementById('pr-w').value} x ${document.getElementById('pr-h').value} mm |
        Offset X/Y: ${document.getElementById('pr-ox').value} / ${document.getElementById('pr-oy').value} mm
        <table class="book-table" style="margin-top:4mm">
          <thead><tr><th>No</th><th>Tanggal</th><th>Uraian</th><th>Nominal</th></tr></thead>
          <tbody>
            <tr><td>1</td><td>25/12/2026</td><td>Baris Uji 1 (SPP)</td><td style="text-align:right">Rp 250.000</td></tr>
            <tr><td>2</td><td>25/12/2026</td><td>Baris Uji 2 (Makan)</td><td style="text-align:right">Rp 300.000</td></tr>
          </tbody>
        </table>
      </div>
    `;
    document.getElementById('book-preview-box').innerHTML = html;
    document.getElementById('print-area').innerHTML = html;
    window.print();
  };

  document.getElementById('btn-print-id').onclick = async () => {
    const s = santriList.find((x) => x.id === document.getElementById('pr-santri-select').value);
    if (!s) return showToast('Pilih santri terlebih dahulu.', 'warning');
    const pesantren = state.lembaga?.nama_pesantren || 'Pondok Pesantren';
    const html = `
      <div style="border:1pt solid #000;padding:4mm">
        <div style="text-align:center;border-bottom:1pt solid #000;padding-bottom:2mm;margin-bottom:3mm">
          <strong>KARTU &amp; BUKU PEMBAYARAN SANTRI</strong><br/>
          <span>${escapeHtml(pesantren)}</span>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center">
          <div>
            <p><strong>Nama:</strong> ${escapeHtml(s.nama_lengkap)}</p>
            <p><strong>NIS:</strong> ${escapeHtml(s.nis)}</p>
            <p><strong>Kelas:</strong> ${escapeHtml(s.kelas?.nama || '-')}</p>
            <p><strong>Kamar:</strong> ${escapeHtml(s.kamar?.nama || '-')}</p>
          </div>
          <div id="print-qr-target"></div>
        </div>
      </div>
    `;
    document.getElementById('book-preview-box').innerHTML = html;
    renderQrToElement(document.getElementById('print-qr-target'), s.qr_token, 84);
    document.getElementById('print-area').innerHTML = document.getElementById('book-preview-box').innerHTML;
    window.print();
  };

  document.getElementById('btn-print-history').onclick = async () => {
    const sId = document.getElementById('pr-santri-select').value;
    const s = santriList.find((x) => x.id === sId);
    if (!s) return showToast('Pilih santri terlebih dahulu.', 'warning');
    const { data: trxs } = await sb
      .from('transaksi_pembayaran')
      .select('nomor_transaksi, total_bayar, metode_kode, waktu_transaksi')
      .eq('santri_id', s.id)
      .eq('status', 'berhasil')
      .order('waktu_transaksi', { ascending: true });

    const html = `
      <strong>RIWAYAT PEMBAYARAN — ${escapeHtml(s.nama_lengkap)} (${escapeHtml(s.nis)})</strong>
      <table class="book-table" style="margin-top:3mm">
        <thead><tr><th>Tanggal</th><th>No. Transaksi</th><th>Metode</th><th>Nominal</th></tr></thead>
        <tbody>
          ${(trxs || []).length ? trxs.map((t) => `<tr><td>${formatTanggalWIB(t.waktu_transaksi)}</td><td>${escapeHtml(t.nomor_transaksi)}</td><td>${escapeHtml(t.metode_kode.toUpperCase())}</td><td style="text-align:right">${formatRupiah(t.total_bayar)}</td></tr>`).join('') : '<tr><td colspan="4">Belum ada transaksi.</td></tr>'}
        </tbody>
      </table>
    `;
    document.getElementById('book-preview-box').innerHTML = html;
    document.getElementById('print-area').innerHTML = html;
    window.print();
  };

  await initPrinter();
}
