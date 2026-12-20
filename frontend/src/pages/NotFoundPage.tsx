import { Link } from 'react-router-dom';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export function NotFoundPage() {
  useDocumentTitle('Halaman Tidak Ditemukan | Jadwalin');

  return (
    <main id="main-content" className="narrow-container" tabIndex={-1}>
      <div className="state-card">
        <p className="eyebrow">Kesalahan 404</p>
        <h1>Halaman tidak ditemukan</h1>
        <p>Tautan yang Anda buka tidak tersedia di Jadwalin. Kembali ke katalog layanan untuk mencari jadwal di Jakarta.</p>
        <div className="state-card-actions">
          <Link className="btn btn--primary" to="/">Kembali ke pencarian layanan</Link>
        </div>
      </div>
    </main>
  );
}
