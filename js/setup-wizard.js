
// ============================================================================
// setup-wizard.js — Setup Wizard Pesantren Pertama Kali (10 Langkah Terpadu)
// ============================================================================
import { getSupabase, uploadPrivateFile } from './supabase-client.js';
import { escapeHtml, showToast } from './utils.js';

export function renderSetupWizard(container, state, onComplete) {
  let step = 1;
  const totalSteps = 5; // Dikelompokkan ringkas menjadi 5 layar yang mencakup 10 poin konfigurasi

  function renderStep() {
    container.innerHTML = `
      <div class="glass-panel panel-card" style="max-width:720px;margin:1rem auto">
        <div class="flex-between mb-2">
          <div>
            <h2 style="font-size:1.3rem;font-weight:800">🚀 Setup Wizard Pesantren</h2>
            <p class="text-muted" style="font-size:0.84rem">Langkah ${step} dari ${totalSteps} — Konfigurasi awal sebelum mulai mencatat pembayaran.</p>
          </div>
          <span class="badge-pill badge-info">${Math.round((step / totalSteps) * 100)}%</span>
        </div>

        <div style="height:6px;background:rgba(255,255,255,0.1);border-radius:999px;margin-bottom:1.25rem;overflow:hidden">
          <div style="width:${(step / totalSteps) * 100}%;height:100%;background:linear-gradient(90deg,#D4AF5F,#F4D78C);transition:width 250ms"></div>
        </div>

        <div id="wizard-body"></div>
      </div>
    `;

    const body = document.getElementById('wizard-body');

    if (step === 1) {
      body.innerHTML = `
        <h3 class="mb-1">1. Identitas, Logo &amp; Alamat Pesantren</h3>
        <form id="wiz-1">
          <div class="form-group"><label>Nama Pondok Pesantren *</label><input type="text" id="w-nama" required value="${escapeHtml(state.lembaga?.nama_pesantren?.includes('Belum') ? '' : state.lembaga?.nama_pesantren || '')}" placeholder="Contoh: Pondok Pesantren Al-Hikmah" /></div>
          <div class="form-grid">
            <div class="form-group"><label>Kota / Kabupaten</label><input type="text" id="w-kota" placeholder="Yogyakarta" /></div>
            <div class="form-group"><label>No. Telepon / WA</label><input type="text" id="w-telp" placeholder="0812..." /></div>
          </div>
          <div class="form-group"><label>Alamat Lengkap</label><textarea id="w-alamat" rows="2"></textarea></div>
          <div class="form-group"><label>Logo Pesantren (Opsional)</label><input type="file" id="w-logo" accept="image/*" /></div>
          <button type="submit" class="btn btn-gold">Simpan &amp; Lanjut →</button>
        </form>
      `;
      document.getElementById('wiz-1').onsubmit = async (e) => {
        e.preventDefault();
        const sb = getSupabase();
        let logoPath = state.lembaga?.logo_path || '';
        const logoFile = document.getElementById('w-logo').files[0];
        if (logoFile) {
          logoPath = await uploadPrivateFile('aset-lembaga', `logo-${Date.now()}.png`, logoFile);
        }
        const { error } = await sb
          .from('profil_lembaga')
          .update({
            nama_pesantren: document.getElementById('w-nama').value.trim(),
            kota: document.getElementById('w-kota').value.trim(),
            telepon: document.getElementById('w-telp').value.trim(),
            alamat: document.getElementById('w-alamat').value.trim(),
            logo_path: logoPath
          })
          .eq('id', state.lembaga.id);
        if (error) return showToast(error.message, 'error');
        step = 2;
        renderStep();
      };
    } else if (step === 2) {
      body.innerHTML = `
        <h3 class="mb-1">2. Tahun Ajaran, Kelas &amp; Kamar Awal</h3>
        <form id="wiz-2">
          <div class="form-grid">
            <div class="form-group"><label>Kode Tahun Ajaran *</label><input type="text" id="w-ta-kode" required value="2026/2027" /></div>
            <div class="form-group"><label>Nama Tahun Ajaran *</label><input type="text" id="w-ta-nama" required value="Tahun Ajaran 2026/2027" /></div>
            <div class="form-group"><label>Tanggal Mulai</label><input type="date" id="w-ta-mulai" value="2026-07-01" required /></div>
            <div class="form-group"><label>Tanggal Selesai</label><input type="date" id="w-ta-selesai" value="2027-06-30" required /></div>
          </div>
          <div class="form-group"><label>Daftar Kelas (pisahkan dengan koma)</label><input type="text" id="w-kelas" value="7A, 7B, 8A, 9A" /></div>
          <div class="form-group"><label>Daftar Kamar (pisahkan dengan koma)</label><input type="text" id="w-kamar" value="Kamar 1, Kamar 2, Kamar 3" /></div>
          <div class="flex-between">
            <button type="button" class="btn btn-ghost" id="wiz-back">← Kembali</button>
            <button type="submit" class="btn btn-gold">Simpan &amp; Lanjut →</button>
          </div>
        </form>
      `;
      document.getElementById('wiz-back').onclick = () => { step = 1; renderStep(); };
      document.getElementById('wiz-2').onsubmit = async (e) => {
        e.preventDefault();
        const sb = getSupabase();
        const { error: taErr } = await sb.from('tahun_ajaran').upsert({
          kode: document.getElementById('w-ta-kode').value.trim(),
          nama: document.getElementById('w-ta-nama').value.trim(),
          tanggal_mulai: document.getElementById('w-ta-mulai').value,
          tanggal_selesai: document.getElementById('w-ta-selesai').value,
          aktif: true
        }, { onConflict: 'kode' });
        if (taErr) return showToast(taErr.message, 'error');

        const kelasArr = document.getElementById('w-kelas').value.split(',').map((s) => s.trim()).filter(Boolean).map((nama) => ({ nama }));
        if (kelasArr.length) await sb.from('kelas').upsert(kelasArr, { onConflict: 'nama' });

        const kamarArr = document.getElementById('w-kamar').value.split(',').map((s) => s.trim()).filter(Boolean).map((nama) => ({ nama }));
        if (kamarArr.length) await sb.from('kamar').upsert(kamarArr, { onConflict: 'nama' });

        step = 3;
        renderStep();
      };
    } else if (step === 3) {
      body.innerHTML = `
        <h3 class="mb-1">3. Jenis Pembayaran &amp; Periode Awal</h3>
        <form id="wiz-3">
          <div class="form-grid">
            <div class="form-group"><label>Nominal SPP Bulanan (Rp)</label><input type="number" id="w-spp" value="250000" required /></div>
            <div class="form-group"><label>Nominal Uang Makan (Rp)</label><input type="number" id="w-makan" value="350000" required /></div>
            <div class="form-group"><label>Nominal Uang Pembangunan (Rp)</label><input type="number" id="w-bangun" value="1000000" required /></div>
            <div class="form-group"><label>Periode Pertama</label><input type="text" id="w-periode" value="Juli 2026" required /></div>
          </div>
          <div class="flex-between">
            <button type="button" class="btn btn-ghost" id="wiz-back">← Kembali</button>
            <button type="submit" class="btn btn-gold">Simpan &amp; Lanjut →</button>
          </div>
        </form>
      `;
      document.getElementById('wiz-back').onclick = () => { step = 2; renderStep(); };
      document.getElementById('wiz-3').onsubmit = async (e) => {
        e.preventDefault();
        const sb = getSupabase();
        await sb.from('jenis_pembayaran').upsert([
          { kode: 'SPP', nama: 'SPP Bulanan', kategori: 'spp', sifat: 'bulanan', nominal_default: Number(document.getElementById('w-spp').value), otomatis_bulanan: true },
          { kode: 'MAKAN', nama: 'Uang Makan', kategori: 'makan', sifat: 'bulanan', nominal_default: Number(document.getElementById('w-makan').value), otomatis_bulanan: true },
          { kode: 'PEMBANGUNAN', nama: 'Uang Pembangunan', kategori: 'pembangunan', sifat: 'non_bulanan', nominal_default: Number(document.getElementById('w-bangun').value) }
        ], { onConflict: 'kode' });

        const { data: ta } = await sb.from('tahun_ajaran').select('id').eq('aktif', true).limit(1).maybeSingle();
        if (ta) {
          await sb.from('periode_pembayaran').upsert({
            tahun_ajaran_id: ta.id,
            nama: document.getElementById('w-periode').value.trim(),
            bulan: 7,
            tahun: 2026,
            urutan: 1,
            tanggal_jatuh_tempo: '2026-07-10'
          }, { onConflict: 'tahun_ajaran_id,nama' });
        }
        step = 4;
        renderStep();
      };
    } else if (step === 4) {
      body.innerHTML = `
        <h3 class="mb-1">4. Pengaturan Printer Buku Pembayaran</h3>
        <p class="text-muted mb-2" style="font-size:0.84rem">Default menggunakan buku ukuran A5 (148 x 210 mm). Anda dapat menyesuaikannya lagi nanti di menu Buku Pembayaran.</p>
        <div class="flex-between">
          <button type="button" class="btn btn-ghost" id="wiz-back">← Kembali</button>
          <button type="button" class="btn btn-gold" id="wiz-next4">Lanjut ke Pemeriksaan Sistem →</button>
        </div>
      `;
      document.getElementById('wiz-back').onclick = () => { step = 3; renderStep(); };
      document.getElementById('wiz-next4').onclick = () => { step = 5; renderStep(); };
    } else {
      body.innerHTML = `
        <h3 class="mb-1">5. Pemeriksaan Sistem &amp; Selesai</h3>
        <div id="wiz-health" class="mb-2">Memeriksa koneksi Supabase...</div>
        <button type="button" id="wiz-finish" class="btn btn-gold btn-block">✅ Selesaikan Setup &amp; Masuk Dashboard</button>
      `;
      const sb = getSupabase();
      sb.rpc('cek_kesehatan_dan_kapasitas').then(({ data }) => {
        document.getElementById('wiz-health').innerHTML = data
          ? `<div class="alert-box" style="background:rgba(16,185,129,0.16);border:1px solid #10B981">✅ Koneksi Database, Auth, dan Storage aktif (v${escapeHtml(data.versi_aplikasi)}).</div>`
          : `<div class="alert-box alert-warning">⚠️ Koneksi perlu diperiksa.</div>`;
      });

      document.getElementById('wiz-finish').onclick = async () => {
        await sb.from('profil_lembaga').update({ setup_selesai: true }).eq('id', state.lembaga.id);
        state.lembaga.setup_selesai = true;
        showToast('Setup Pesantren selesai! Selamat bekerja.', 'success');
        onComplete();
      };
    }
  }

  renderStep();
}
