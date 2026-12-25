
// ============================================================================
// qr.js — Generator QR Code Aman & Scanner Kamera/Gambar (html5-qrcode)
// Catatan Keamanan: QR hanya berisi UUID token acak, BUKAN data keuangan terbuka.
// ============================================================================
import { getSupabase } from './supabase-client.js';
import { closeModal, escapeHtml, formatRupiah, openModal, showToast, statusBadge } from './utils.js';

export function renderQrToElement(element, tokenText, size = 128) {
  if (!element) return;
  element.innerHTML = '';
  if (window.QRCode) {
    new window.QRCode(element, {
      text: tokenText,
      width: size,
      height: size,
      colorDark: '#071B3A',
      colorLight: '#FFFFFF',
      correctLevel: window.QRCode.CorrectLevel.M
    });
  } else {
    element.textContent = tokenText;
  }
}

export function openQrScannerModal(onSantriFound) {
  openModal(
    '📷 Scan QR Code Santri',
    `
    <p class="text-muted mb-1" style="font-size:0.84rem">Arahkan kamera ke QR Code pada Kartu atau Buku Pembayaran Santri.</p>
    <div class="qr-scanner-frame mb-2">
      <div id="qr-reader" style="width:100%;min-height:240px"></div>
      <div class="qr-laser"></div>
    </div>
    <div class="form-group">
      <label for="qr-manual-token">Atau Masukkan / Tempel Token QR secara Manual</label>
      <div class="flex-gap">
        <input type="text" id="qr-manual-token" placeholder="UUID Token QR Santri" style="flex:1" />
        <button type="button" id="btn-qr-lookup" class="btn btn-gold">Cari</button>
      </div>
    </div>
    <div id="qr-scan-result"></div>
    `
  );

  let html5Qr = null;
  const stopScanner = async () => {
    if (html5Qr) {
      try { await html5Qr.stop(); } catch (_) {}
      html5Qr = null;
    }
  };

  const handleToken = async (rawText) => {
    const token = String(rawText || '').trim();
    if (!token) return;
    await stopScanner();
    const resEl = document.getElementById('qr-scan-result');
    resEl.innerHTML = '<p class="text-muted">Memverifikasi token QR dengan hak akses Anda...</p>';
    try {
      const sb = getSupabase();
      const { data, error } = await sb.rpc('cari_santri_via_qr', { p_qr_token: token });
      if (error) throw error;

      resEl.innerHTML = `
        <div class="panel-card mt-1" style="background:rgba(16,185,129,0.12);border:1px solid rgba(16,185,129,0.4)">
          <div class="flex-between">
            <div>
              <strong>${escapeHtml(data.nama_lengkap)}</strong>
              <div class="text-muted" style="font-size:0.8rem">NIS: ${escapeHtml(data.nis)} • ${escapeHtml(data.nama_kelas || '-')}</div>
            </div>
            ${statusBadge(data.status)}
          </div>
          <div class="mt-1" style="font-size:0.86rem">
            Tunggakan Aktif: <strong class="text-gold">${formatRupiah(data.ringkasan?.total_tunggakan || 0)}</strong>
          </div>
          ${onSantriFound ? `<button type="button" id="btn-use-qr-santri" class="btn btn-gold btn-sm mt-1">Pilih Santri Ini</button>` : ''}
        </div>
      `;

      if (onSantriFound) {
        document.getElementById('btn-use-qr-santri').onclick = () => {
          closeModal();
          onSantriFound(data);
        };
      }
    } catch (err) {
      resEl.innerHTML = `<div class="alert-box alert-warning">${escapeHtml(err.message)}</div>`;
    }
  };

  document.getElementById('btn-qr-lookup').onclick = () => {
    handleToken(document.getElementById('qr-manual-token').value);
  };

  if (window.Html5Qrcode) {
    html5Qr = new window.Html5Qrcode('qr-reader');
    html5Qr
      .start({ facingMode: 'environment' }, { fps: 10, qrbox: 200 }, (decoded) => handleToken(decoded))
      .catch(() => {
        const reader = document.getElementById('qr-reader');
        if (reader) {
          reader.innerHTML = '<div style="padding:2rem;text-align:center;color:#CBD5E1;font-size:0.84rem">Kamera tidak tersedia atau izin ditolak. Gunakan input token manual di bawah.</div>';
        }
      });
  }

  document.getElementById('modal-close').addEventListener('click', stopScanner, { once: true });
}
