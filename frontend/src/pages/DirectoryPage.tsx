import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { getListings } from '../api';
import { Button } from '../components/ui/Button';
import { InputField, SelectField } from '../components/ui/Field';
import { ArrowUpRightIcon, RefreshIcon, SearchIcon, StarIcon } from '../components/ui/Icons';
import { ListingSkeletonList } from '../components/ui/Skeleton';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import type { DiscoverySort, Listing } from '../types';
import { errorText, formatIdr } from '../utils/format';

const DEFAULT_CATEGORIES = ['Rambut', 'Kesehatan', 'Perbaikan'];
const PAGE_LIMIT = 12;

export function DirectoryPage() {
  useDocumentTitle('Jadwalin | Cari Layanan Lokal Jakarta');

  const [queryDraft, setQueryDraft] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [area, setArea] = useState('');
  const [sort, setSort] = useState<DiscoverySort>('name');
  const [city, setCity] = useState('Jakarta');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [items, setItems] = useState<Listing[]>([]);
  const [categories, setCategories] = useState<string[]>(DEFAULT_CATEGORIES);
  const [areas, setAreas] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const loadListings = useCallback(async (signal: { active: boolean }) => {
    setLoading(true);
    setError('');
    try {
      const result = await getListings({
        city,
        category: category || undefined,
        area: area || undefined,
        q: query || undefined,
        sort,
        page,
        limit: PAGE_LIMIT
      });
      if (!signal.active) return;
      setItems(result.items);
      setTotal(result.total ?? result.items.length);
      setTotalPages(result.totalPages ?? 1);
      if (Array.isArray(result.categories) && result.categories.length > 0) {
        setCategories(result.categories);
      }
      if (Array.isArray(result.areas)) {
        setAreas(result.areas);
      }
    } catch (cause: unknown) {
      if (!signal.active) return;
      setItems([]);
      setTotal(0);
      setTotalPages(1);
      setError(errorText(cause));
    } finally {
      if (signal.active) setLoading(false);
    }
  }, [city, category, area, query, sort, page]);

  useEffect(() => {
    const signal = { active: true };
    void loadListings(signal);
    return () => { signal.active = false; };
  }, [loadListings, reloadKey]);

  const hasActiveFilter = Boolean(query || category || area || sort !== 'name');

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setQuery(queryDraft.trim());
  }

  function resetFilters() {
    setQueryDraft('');
    setQuery('');
    setCategory('');
    setArea('');
    setSort('name');
    setCity('Jakarta');
    setPage(1);
  }

  return (
    <main id="main-content" tabIndex={-1}>
      <section className="hero-band">
        <div className="hero-inner">
          <div className="hero-grid">
            <div className="hero-copy">
              <p className="eyebrow">Pilot Jakarta · Pemesanan Layanan Lokal</p>
              <h1>Pesan jadwal layanan lokal di Jakarta tanpa antre panjang.</h1>
              <p className="hero-intro">
                Lihat slot waktu WIB yang benar-benar tersedia di server penyedia, tahan slot selama 10 menit, dan selesaikan pembayaran lewat Xendit.
              </p>
            </div>

            <aside className="flow-guide" aria-label="Alur pemesanan Jadwalin">
              <h2 className="flow-guide-title">Cara kerja pemesanan</h2>
              <ol className="flow-steps">
                <li>
                  <span className="flow-step-num">01</span>
                  <span><strong>Pilih slot WIB</strong> langsung dari jadwal aktif penyedia.</span>
                </li>
                <li>
                  <span className="flow-step-num">02</span>
                  <span><strong>Tahan 10 menit</strong> agar slot tidak diambil orang lain saat mengisi kontak.</span>
                </li>
                <li>
                  <span className="flow-step-num">03</span>
                  <span><strong>Bayar via Xendit</strong> dan simpan bukti atau file kalender <span className="mono">.ics</span> di halaman Cek Pesanan.</span>
                </li>
              </ol>
            </aside>
          </div>

          <form className="search-panel search-panel--extended" role="search" aria-label="Pencarian layanan" onSubmit={handleSearchSubmit}>
            <InputField
              className="search-query-field"
              label="Nama layanan atau area"
              value={queryDraft}
              onChange={(event) => setQueryDraft(event.target.value)}
              placeholder="Contoh: pangkas Tebet, pijat Kemang"
            />
            <SelectField
              label="Kategori"
              value={category}
              onChange={(event) => {
                setCategory(event.target.value);
                setPage(1);
              }}
            >
              <option value="">Semua kategori</option>
              {categories.map((entry) => (
                <option key={entry} value={entry}>{entry}</option>
              ))}
            </SelectField>
            <SelectField
              label="Area"
              value={area}
              onChange={(event) => {
                setArea(event.target.value);
                setPage(1);
              }}
            >
              <option value="">Semua area</option>
              {areas.map((entry) => (
                <option key={entry} value={entry}>{entry}</option>
              ))}
            </SelectField>
            <SelectField
              label="Urutkan"
              value={sort}
              onChange={(event) => {
                setSort(event.target.value as DiscoverySort);
                setPage(1);
              }}
            >
              <option value="name">Nama (A sampai Z)</option>
              <option value="price_asc">Harga terendah</option>
              <option value="price_desc">Harga tertinggi</option>
              <option value="newest">Terbaru</option>
              <option value="rating">Rating tertinggi</option>
            </SelectField>
            <div className="search-actions">
              <Button variant="primary" type="submit">
                <SearchIcon size={16} />
                <span>Cari</span>
              </Button>
              {hasActiveFilter && (
                <Button variant="ghost" onClick={resetFilters}>
                  Atur ulang
                </Button>
              )}
            </div>
          </form>
        </div>
      </section>

      <section className="page-container" aria-busy={loading} aria-labelledby="directory-heading">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Katalog aktif · {city}</p>
            <h2 id="directory-heading">Layanan tersedia di {area || city}</h2>
          </div>
          <p className="results-count mono" aria-live="polite">
            {error ? 'API tidak tersedia' : loading ? 'Memuat…' : `${total} layanan`}
          </p>
        </div>

        <div className="category-chips" role="group" aria-label="Filter cepat kategori">
          <button
            type="button"
            className="chip"
            aria-pressed={category === ''}
            onClick={() => { setCategory(''); setPage(1); }}
          >
            Semua
          </button>
          {categories.map((entry) => (
            <button
              key={entry}
              type="button"
              className="chip"
              aria-pressed={category === entry}
              onClick={() => {
                setCategory((current) => (current === entry ? '' : entry));
                setPage(1);
              }}
            >
              {entry}
            </button>
          ))}
        </div>

        {error && (
          <div className="state-card state-card--error" role="alert">
            <h3>Daftar layanan belum dapat dimuat</h3>
            <p>{error}</p>
            <p>Katalog hanya menampilkan data langsung dari API PostgreSQL. Tidak ada data contoh fiktif sebagai pengganti.</p>
            <div className="state-card-actions">
              <Button variant="secondary" onClick={() => setReloadKey((value) => value + 1)}>
                <RefreshIcon size={16} />
                <span>Coba muat ulang</span>
              </Button>
            </div>
          </div>
        )}

        {!error && loading && <ListingSkeletonList count={4} />}

        {!error && !loading && items.length === 0 && (
          <div className="state-card" role="status">
            {hasActiveFilter ? (
              <>
                <h3>Tidak ada layanan yang cocok dengan filter</h3>
                <p>
                  Coba ubah kata pencarian{category ? `, kategori ${category}` : ''}{area ? `, atau area ${area}` : ''}. Katalog hanya memuat penyedia yang sudah disetujui dan aktif.
                </p>
                <div className="state-card-actions">
                  <Button variant="secondary" onClick={resetFilters}>Hapus semua filter</Button>
                </div>
              </>
            ) : (
              <>
                <h3>Belum ada layanan aktif di {city}</h3>
                <p>
                  Katalog publik akan tampil di sini segera setelah pemilik usaha disetujui admin dan menerbitkan jadwal layanan.
                </p>
                <div className="state-card-actions">
                  <Link className="btn btn--primary" to="/dashboard">Daftarkan usaha Anda</Link>
                </div>
              </>
            )}
          </div>
        )}

        {!error && !loading && items.length > 0 && (
          <>
            <div className="listing-list">
              {items.map((item) => (
                <Link className="listing-row" key={item.id} to={`/layanan/${item.id}`}>
                  <div className="listing-copy">
                    <div className="listing-meta-kicker">
                      <span>{item.category}</span>
                      <span aria-hidden="true">/</span>
                      <span>{item.area}, {item.city}</span>
                      {typeof item.reviewCount === 'number' && item.reviewCount > 0 && item.averageRating !== null && item.averageRating !== undefined && (
                        <span className="rating-pill mono">
                          <StarIcon filled size={13} />
                          <span>{item.averageRating.toFixed(1)} ({item.reviewCount})</span>
                        </span>
                      )}
                      {item.demo && <StatusBadge status="demo" label="Konten demonstrasi" tone="warning" />}
                    </div>
                    <h3>{item.name}</h3>
                    {item.description && <p className="listing-snippet">{item.description}</p>}
                  </div>
                  <div className="listing-pricing">
                    <strong className="listing-price">{formatIdr(item.priceIdr)}</strong>
                    <span className="listing-duration tabular">{item.durationMinutes} menit</span>
                    <span className="listing-arrow" aria-hidden="true">
                      <ArrowUpRightIcon size={20} />
                    </span>
                  </div>
                </Link>
              ))}
            </div>

            {totalPages > 1 && (
              <nav className="pagination-bar" aria-label="Navigasi halaman katalog">
                <Button variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                  Sebelumnya
                </Button>
                <span className="mono results-count">Halaman {page} dari {totalPages}</span>
                <Button variant="secondary" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
                  Berikutnya
                </Button>
              </nav>
            )}
          </>
        )}
      </section>
    </main>
  );
}
