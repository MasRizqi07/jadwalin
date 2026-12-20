import { Link } from 'react-router-dom';
import { ArrowLeftIcon } from '../components/ui/Icons';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export function TermsPage() {
  useDocumentTitle('Syarat & Ketentuan | Jadwalin');

  return (
    <main id="main-content" className="narrow-container" tabIndex={-1}>
      <Link className="back-link" to="/">
        <ArrowLeftIcon size={16} />
        <span>Kembali ke katalog layanan</span>
      </Link>

      <div className="page-header">
        <p className="eyebrow">Draf Pilot Jakarta · Dokumen Operasional</p>
        <h1>Syarat & Ketentuan</h1>
      </div>

      <article className="prose-card">
        <div className="notice notice--warning" role="note">
          <strong>Status Draf Pilot</strong>
          <p>Jadwalin masih dalam tahap pilot Jakarta. Teks hukum final akan disahkan oleh pengelola layanan sebelum peluncuran komersial penuh.</p>
        </div>

        <section>
          <h2>1. Peran Jadwalin</h2>
          <p>
            Jadwalin menyediakan direktori dan pemesanan jadwal untuk penyedia layanan lokal di Jakarta. Pelaksanaan layanan sepenuhnya menjadi tanggung jawab penyedia usaha yang terdaftar.
          </p>
        </section>

        <section>
          <h2>2. Penahanan Waktu & Pembayaran</h2>
          <ul>
            <li>Setiap slot yang dipilih ditahan sementara selama 10 menit sebelum sesi pembayaran dimulai.</li>
            <li>Pembayaran diproses melalui halaman pembayaran Xendit XenPlatform atas nama akun merchant penyedia, dengan komisi platform flat IDR 10.000 sesuai aturan split.</li>
            <li>Booking baru berstatus terkonfirmasi setelah server Jadwalin menerima dan memverifikasi webhook pembayaran dari Xendit.</li>
          </ul>
        </section>

        <section>
          <h2>3. Pembatalan & Refund Manual</h2>
          <p>
            Permintaan refund dilakukan secara manual dengan verifikasi email pemesan. Admin Jadwalin memproses pengembalian dana penuh dan rekonsiliasi split di Xendit sebelum menandai refund selesai. Permintaan setelah waktu layanan dimulai masuk tinjauan manual.
          </p>
        </section>
      </article>
    </main>
  );
}

export function PrivacyPage() {
  useDocumentTitle('Kebijakan Privasi | Jadwalin');

  return (
    <main id="main-content" className="narrow-container" tabIndex={-1}>
      <Link className="back-link" to="/">
        <ArrowLeftIcon size={16} />
        <span>Kembali ke katalog layanan</span>
      </Link>

      <div className="page-header">
        <p className="eyebrow">Draf Pilot Jakarta · Perlindungan Data</p>
        <h1>Kebijakan Privasi</h1>
      </div>

      <article className="prose-card">
        <div className="notice notice--warning" role="note">
          <strong>Status Draf Pilot</strong>
          <p>Dokumen ini menjelaskan praktik pemrosesan data yang benar-benar diterapkan di kode Jadwalin saat ini selama masa pilot Jakarta.</p>
        </div>

        <section>
          <h2>1. Data yang Dikumpulkan</h2>
          <ul>
            <li><strong>Tamu pemesan:</strong> nama lengkap, alamat email, dan nomor telepon Indonesia yang Anda masukkan saat checkout.</li>
            <li><strong>Pemilik usaha:</strong> identitas login Microsoft Entra External ID, profil usaha, serta detail kontak yang dikirimkan pada pengajuan pendaftaran.</li>
          </ul>
        </section>

        <section>
          <h2>2. Tujuan Penggunaan & Pihak Ketiga</h2>
          <ul>
            <li>Mengelola penahanan slot, konfirmasi jadwal, dan verifikasi kepemilikan permintaan refund.</li>
            <li>Meneruskan informasi kontak dan nominal transaksi ke Xendit untuk memproses sesi pembayaran.</li>
            <li>Mengirimkan email konfirmasi pembayaran terverifikasi melalui Azure Communication Services apabila konfigurasi email aktif.</li>
          </ul>
        </section>

        <section>
          <h2>3. Isolasi Data & Keamanan Akses</h2>
          <p>
            Data operasional usaha dipisahkan per tenant melalui pemeriksaan keanggotaan di server dan PostgreSQL Row-Level Security (RLS). Halaman checkout tidak menyimpan nomor kartu atau kredensial pembayaran di server Jadwalin.
          </p>
        </section>
      </article>
    </main>
  );
}
