
// ============================================================================
// transaksi.js — Pembayaran Tunai/Transfer, Multi-Tagihan, Verifikasi, Batal
// ============================================================================
import { getSignedFileUrl, getSupabase, uploadPrivateFile } from './supabase-client.js';
import { openQrScannerModal } from './qr.js';
import { printSingleTransactionToBook } from './printer.js';
import {
  closeModal,
  confirmAction,
  escapeHtml,
  formatRupiah,
  formatTanggalWIB,
  generateUUID,
  openModal,
  renderEmptyState,
  renderSkeleton,
  showToast,
  statusBadge
} from './utils.js';

export async function renderTransaksiPage(container, state, mode = 'transaksi') {
  const peran = state.profil.peran_kode;
  const canInput = ['admin', 'petugas'].includes(peran);
  const isWali = peran === 'wali';
  const isAdminOrPimpinan = ['admin', 'pimpinan'].includes(peran);

  container.innerHTML = `
    <div class="glass-panel panel-card mb-2">
      <div class="flex-between">
        <div>
          <h2 style="font-size:1.25rem;font-weight:800">${mode === 'riwayat' ? 'Riwayat Pembayaran' : 'Transaksi Pembayaran'}</h2>
          <p class="text-muted" style="font-size:0.84rem">Pembayaran tunai/transfer multi-tagihan dengan pencegahan transaksi ganda.</p>
        </div>
        <div class="flex-gap">
          ${canInput ? `<button type="button" id="btn-trx-qr" class="btn btn-outline-gold btn-sm">📷 Scan QR Santri</button>` : ''}
          ${(canInput || isWali) ? `<button type="button" id="btn-new-trx" class="btn btn-gold btn-sm ripple">${isWali ? '📤 Konfirmasi Transfer' : '+ Input Pembayaran'}</button>` : ''}
        </div>
      </div>
    </div>

    <div class="surface-card panel-card">
      <div id="trx-list-wrap" class="table-wrap">${renderSkeleton(5)}</div>
    </div>
  `;

  const sb = getSupabase();
  let trxList = [];

  async function loadTransactions() {
    const { data, error } = await sb
      .from('transaksi_pembayaran')
      .select('*, santri(id, nis, nama_lengkap), bukti_transfer(*)')
      .order('waktu_transaksi', { ascending: false })
      .limit(150);

    const wrap = document.getElementById('trx-list-wrap');
    if (error) {
      wrap.innerHTML = renderEmptyState('Gagal Memuat Transaksi', error.message, '⚠️');
      return;
    }

    trxList = data || [];
    if (!trxList.length) {
      wrap.innerHTML = renderEmptyState('Belum Ada Transaksi', 'Transaksi yang tercatat akan muncul di sini.', '💳');
      return;
    }

    wrap.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>No. Transaksi</th>
            <th>Santri</th>
            <th>Metode</th>
            <th>Total</th>
            <th>Status</th>
            <th>Aksi</th>
          </tr>
        </thead>
        <tbody>
          ${trxList
            .map(
              (t) => `
              <tr>
                <td><strong>${escapeHtml(t.nomor_transaksi)}</strong><div class="text-muted" style="font-size:0.72rem">${formatTanggalWIB(t.waktu_transaksi, true)}</div></td>
                <td>${escapeHtml(t.santri?.nama_lengkap || '-')}<div class="text-muted" style="font-size:0.72rem">${escapeHtml(t.santri?.nis || '')}</div></td>
                <td>${escapeHtml(t.metode_kode.toUpperCase())}</td>
                <td><strong>${formatRupiah(t.total_bayar)}</strong></td>
                <td>${statusBadge(t.status)}</td>
                <td>
                  <div class="flex-gap">
                    <button type="button" class="btn btn-ghost btn-sm btn-trx-detail" data-id="${t.id}" style="color:#0F172A;border:1px solid #CBD5E1">Detail</button>
                    ${canInput && t.status === 'berhasil' ? `<button type="button" class="btn btn-outline-gold btn-sm btn-trx-print" data-id="${t.id}" style="color:#9E7727">🖨 Buku</button>` : ''}
                  </div>
                </td>
              </tr>
            `
            )
            .join('')}
        </tbody>
      </table>
    `;

    wrap.querySelectorAll('.btn-trx-detail').forEach((b) => {
      b.onclick = () => openTrxDetail(b.dataset.id);
    });
    wrap.querySelectorAll('.btn-trx-print').forEach((b) => {
      b.onclick = () => printSingleTransactionToBook(b.dataset.id, state);
    });
  }

  async function openTrxDetail(trxId) {
    const t = trxList.find((x) => x.id === trxId);
    if (!t) return;
    const bukti = t.bukti_transfer?.[0];
    let buktiUrl = null;
    if (bukti?.file_path) {
      buktiUrl = await getSignedFileUrl('bukti-transfer', bukti.file_path);
    }

    openModal(
      `Detail Transaksi — ${t.nomor_transaksi}`,
      `
      <p><strong>Santri:</strong> ${escapeHtml(t.santri?.nama_lengkap)} (${escapeHtml(t.santri?.nis)})</p>
      <p><strong>Total Bayar:</strong> ${formatRupiah(t.total_bayar)} (${escapeHtml(t.metode_kode.toUpperCase())})</p>
      <p><strong>Waktu:</strong> ${formatTanggalWIB(t.waktu_transaksi, true)}</p>
      <p><strong>Status:</strong> ${statusBadge(t.status)}</p>
      ${t.catatan ? `<p class="mt-1"><strong>Catatan:</strong> ${escapeHtml(t.catatan)}</p>` : ''}
      ${buktiUrl ? `<div class="mt-2"><strong>Bukti Transfer:</strong><br/><a href="${buktiUrl}" target="_blank" class="btn btn-outline-gold btn-sm mt-1">📎 Lihat Bukti Transfer</a></div>` : ''}

      <div class="flex-gap mt-2">
        ${canInput && t.status === 'menunggu_verifikasi' ? `
          <button type="button" id="btn-acc-tf" class="btn btn-gold btn-sm">✅ Setujui Transfer</button>
          <button type="button" id="btn-rej-tf" class="btn btn-danger btn-sm">❌ Tolak</button>
        ` : ''}
        ${isAdminOrPimpinan && t.status === 'berhasil' ? `
          <button type="button" id="btn-cancel-trx" class="btn btn-danger btn-sm">🚫 Batalkan Transaksi</button>
        ` : ''}
        ${isWali ? `
          <button type="button" id="btn-req-koreksi" class="btn btn-ghost btn-sm">✏ Ajukan Koreksi</button>
        ` : ''}
      </div>
      `
    );

    document.getElementById('btn-acc-tf')?.addEventListener('click', async () => {
      const { error } = await sb.rpc('verifikasi_transfer_wali', { p_transaksi_id: t.id, p_disetujui: true, p_catatan: 'Diverifikasi petugas/admin' });
      if (error) return showToast(error.message, 'error');
      showToast('Transfer disetujui & tagihan diperbarui.', 'success');
      closeModal();
      loadTransactions();
    });

    document.getElementById('btn-rej-tf')?.addEventListener('click', async () => {
      const alasan = prompt('Masukkan alasan penolakan transfer:');
      if (!alasan) return;
      const { error } = await sb.rpc('verifikasi_transfer_wali', { p_transaksi_id: t.id, p_disetujui: false, p_catatan: alasan });
      if (error) return showToast(error.message, 'error');
      showToast('Transfer ditolak.', 'info');
      closeModal();
      loadTransactions();
    });

    document.getElementById('btn-cancel-trx')?.addEventListener('click', async () => {
      const alasan = prompt('Alasan pembatalan resmi (wajib untuk Audit Log):');
      if (!alasan) return;
      const ok = await confirmAction('Konfirmasi Pembatalan', `Batalkan transaksi ${t.nomor_transaksi}? Saldo tagihan akan dikembalikan.`);
      if (!ok) return;
      const { error } = await sb.rpc('batalkan_transaksi_aman', { p_transaksi_id: t.id, p_alasan: alasan });
      if (error) return showToast(error.message, 'error');
      showToast('Transaksi dibatalkan dan tercatat di Audit Log.', 'success');
      closeModal();
      loadTransactions();
    });

    document.getElementById('btn-req-koreksi')?.addEventListener('click', async () => {
      const alasan = prompt('Jelaskan koreksi yang diajukan (mis. nominal atau tagihan keliru):');
      if (!alasan) return;
      const { error } = await sb.from('pengajuan_persetujuan').insert({
        tipe: 'koreksi_pembayaran',
        referensi_id: t.id,
        santri_id: t.santri_id,
        diajukan_oleh: state.user.id,
        alasan
      });
      if (error) return showToast(error.message, 'error');
      showToast('Pengajuan koreksi dikirim ke Admin.', 'success');
      closeModal();
    });
  }

  async function openInputPaymentModal(preselectedSantri = null) {
    const { data: santriList } = await sb
      .from('santri')
      .select('id, nis, nama_lengkap')
      .eq('status', 'aktif')
      .order('nama_lengkap');

    if (!santriList?.length) {
      return showToast('Belum ada data santri aktif.', 'warning');
    }

    const idempotencyKey = generateUUID();

    openModal(
      isWali ? 'Konfirmasi Transfer Wali Santri' : 'Input Pembayaran Santri',
      `
      <form id="payment-form">
        <div class="form-group">
          <label>Pilih Santri *</label>
          <select id="pay-santri" required>
            <option value="">-- Pilih Santri --</option>
            ${santriList.map((s) => `<option value="${s.id}" ${preselectedSantri?.id === s.id ? 'selected' : ''}>${escapeHtml(s.nama_lengkap)} (${escapeHtml(s.nis)})</option>`).join('')}
          </select>
        </div>

        <div id="pay-bills-container" class="mb-2">
          <p class="text-muted" style="font-size:0.84rem">Pilih santri untuk memuat tagihan aktif.</p>
        </div>

        <div class="form-grid">
          <div class="form-group">
            <label>Metode Pembayaran *</label>
            <select id="pay-metode" ${isWali ? 'disabled' : ''}>
              ${!isWali ? '<option value="tunai">Tunai (Cash)</option>' : ''}
              <option value="transfer" ${isWali ? 'selected' : ''}>Transfer Bank</option>
              ${!isWali ? '<option value="qris_manual">QRIS Pesantren</option>' : ''}
            </select>
          </div>
          <div class="form-group">
            <label>Total Dibayar</label>
            <input type="text" id="pay-total-display" readonly value="Rp 0" />
          </div>
        </div>

        <div id="pay-transfer-box" class="${isWali ? '' : 'hidden'}">
          <div class="form-grid">
            <div class="form-group"><label>Bank Pengirim</label><input type="text" id="tf-bank" placeholder="BSI / BRI / Mandiri" /></div>
            <div class="form-group"><label>Nama Pengirim</label><input type="text" id="tf-nama" placeholder="Nama pemilik rekening" /></div>
          </div>
          <div class="form-group"><label>Upload Bukti Transfer (JPG/PNG/PDF)</label><input type="file" id="tf-file" accept="image/*,application/pdf" /></div>
        </div>

        <div class="form-group">
          <label>Catatan (Opsional)</label>
          <input type="text" id="pay-catatan" placeholder="Catatan tambahan..." />
        </div>

        <button type="submit" id="btn-submit-pay" class="btn btn-gold btn-block ripple">
          ${isWali ? 'Kirim Konfirmasi Transfer' : 'Simpan Pembayaran Sekarang'}
        </button>
      </form>
      `
    );

    const billsBox = document.getElementById('pay-bills-container');
    const metodeEl = document.getElementById('pay-metode');
    const tfBox = document.getElementById('pay-transfer-box');

    metodeEl.onchange = () => {
      tfBox.classList.toggle('hidden', metodeEl.value === 'tunai');
    };

    function updateTotalDisplay() {
      let sum = 0;
      billsBox.querySelectorAll('.bill-check:checked').forEach((chk) => {
        const amtInput = billsBox.querySelector(`.bill-amount[data-id="${chk.value}"]`);
        sum += Number(amtInput?.value || 0);
      });
      document.getElementById('pay-total-display').value = formatRupiah(sum);
    }

    async function loadSantriBills(santriId) {
      if (!santriId) {
        billsBox.innerHTML = '<p class="text-muted">Pilih santri terlebih dahulu.</p>';
        return;
      }
      billsBox.innerHTML = renderSkeleton(3);
      const { data: bills } = await sb
        .from('tagihan')
        .select('id, kode_tagihan, total_wajib, total_terbayar, jenis_pembayaran(nama), periode_pembayaran(nama)')
        .eq('santri_id', santriId)
        .in('status', ['belum_bayar', 'sebagian']);

      if (!bills?.length) {
        billsBox.innerHTML = '<div class="alert-box alert-warning">Santri ini tidak memiliki tagihan aktif.</div>';
        updateTotalDisplay();
        return;
      }

      billsBox.innerHTML = bills
        .map((b) => {
          const sisa = Math.max(Number(b.total_wajib) - Number(b.total_terbayar), 0);
          return `
          <div class="flex-between mb-1" style="padding:0.5rem;border:1px solid rgba(212,175,95,0.2);border-radius:8px">
            <label class="flex-gap" style="font-size:0.84rem;cursor:pointer">
              <input type="checkbox" class="bill-check" value="${b.id}" checked />
              <span><strong>${escapeHtml(b.jenis_pembayaran?.nama)}</strong> (${escapeHtml(b.periode_pembayaran?.nama || 'Non-bulanan')})</span>
            </label>
            <input type="number" class="bill-amount" data-id="${b.id}" value="${sisa}" min="1" max="${sisa}" style="width:125px;padding:0.3rem 0.5rem;border-radius:6px" />
          </div>
        `;
        })
        .join('');

      billsBox.querySelectorAll('.bill-check, .bill-amount').forEach((el) => {
        el.oninput = updateTotalDisplay;
        el.onchange = updateTotalDisplay;
      });
      updateTotalDisplay();
    }

    const santriSelect = document.getElementById('pay-santri');
    santriSelect.onchange = () => loadSantriBills(santriSelect.value);
    if (santriSelect.value) loadSantriBills(santriSelect.value);

    document.getElementById('payment-form').onsubmit = async (e) => {
      e.preventDefault();
      const submitBtn = document.getElementById('btn-submit-pay');
      submitBtn.disabled = true;
      submitBtn.textContent = 'Menyimpan ke Database...';

      try {
        const alokasi = [];
        billsBox.querySelectorAll('.bill-check:checked').forEach((chk) => {
          const nominal = Number(billsBox.querySelector(`.bill-amount[data-id="${chk.value}"]`)?.value || 0);
          if (nominal > 0) alokasi.push({ tagihan_id: chk.value, nominal });
        });
        if (!alokasi.length) throw new Error('Pilih minimal satu tagihan.');

        const metode = metodeEl.value;
        let buktiPayload = null;
        if (metode !== 'tunai') {
          const file = document.getElementById('tf-file').files[0];
          if (isWali && !file) throw new Error('Wajib mengunggah foto/PDF bukti transfer.');
          let filePath = null;
          if (file) {
            filePath = await uploadPrivateFile('bukti-transfer', `tf/${santriSelect.value}-${Date.now()}-${file.name}`, file);
          }
          if (filePath) {
            buktiPayload = {
              bank_pengirim: document.getElementById('tf-bank').value.trim() || '-',
              nama_pengirim: document.getElementById('tf-nama').value.trim() || '-',
              nominal_transfer: alokasi.reduce((a, b) => a + b.nominal, 0),
              tanggal_transfer: new Date().toISOString().slice(0, 10),
              file_path: filePath
            };
          }
        }

        const { data, error } = await sb.rpc('proses_pembayaran_atomik', {
          p_idempotency_key: idempotencyKey,
          p_santri_id: santriSelect.value,
          p_metode_kode: metode,
          p_alokasi: alokasi,
          p_catatan: document.getElementById('pay-catatan').value.trim(),
          p_bukti_transfer: buktiPayload
        });
        if (error) throw error;

        openModal(
          'Pembayaran Tercatat',
          `
          <div class="text-center">
            <div class="success-checkmark">✓</div>
            <h3>${escapeHtml(data.nomor_transaksi)}</h3>
            <p class="mt-1">Total: <strong class="text-gold">${formatRupiah(data.total_bayar)}</strong></p>
            <p class="text-muted mt-1">${data.status === 'menunggu_verifikasi' ? 'Menunggu verifikasi petugas/admin.' : 'Pembayaran sah tersimpan di database.'}</p>
            <button type="button" id="btn-done-trx" class="btn btn-gold mt-2">Tutup</button>
          </div>
          `
        );
        document.getElementById('btn-done-trx').onclick = () => {
          closeModal();
          loadTransactions();
        };
      } catch (err) {
        showToast(err.message, 'error');
        submitBtn.disabled = false;
        submitBtn.textContent = isWali ? 'Kirim Konfirmasi Transfer' : 'Simpan Pembayaran Sekarang';
      }
    };
  }

  document.getElementById('btn-new-trx')?.addEventListener('click', () => openInputPaymentModal(null));
  document.getElementById('btn-trx-qr')?.addEventListener('click', () => {
    openQrScannerModal((santri) => openInputPaymentModal(santri));
  });

  await loadTransactions();
}
