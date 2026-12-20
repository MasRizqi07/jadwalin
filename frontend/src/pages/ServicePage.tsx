import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { getAvailability, getListingReviews, getListings, holdSlot } from '../api';
import { Button } from '../components/ui/Button';
import { AlertTriangleIcon, ArrowLeftIcon, CalendarIcon, ClockIcon, RefreshIcon, StarIcon } from '../components/ui/Icons';
import { CardSkeleton } from '../components/ui/Skeleton';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import type { Listing, Review, Slot } from '../types';
import { errorText, formatIdr, formatWibDateTime, formatWibDayHeading, formatWibTimeOnly } from '../utils/format';

const HOLD_STORAGE_KEY = 'jadwalin.activeHold';

export function ServicePage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [listing, setListing] = useState<Listing>();
  const [slots, setSlots] = useState<Slot[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [selectedSlotId, setSelectedSlotId] = useState('');
  const [loading, setLoading] = useState(true);
  const [booking, setBooking] = useState(false);
  const [error, setError] = useState('');
  const [holdError, setHoldError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useDocumentTitle(listing ? `${listing.name} | Jadwalin` : 'Detail Layanan | Jadwalin');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setSelectedSlotId('');
    Promise.all([
      getListings({ city: 'Jakarta', id }),
      getAvailability(id),
      getListingReviews(id).catch(() => [] as Review[])
    ])
      .then(([result, available, reviewItems]) => {
        if (!active) return;
        const found = result.items[0];
        setListing(found);
        setSlots(available);
        setReviews(reviewItems);
        if (!found) setError('Layanan tidak ditemukan di katalog aktif.');
      })
      .catch((cause: unknown) => {
        if (active) setError(errorText(cause));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [id, reloadKey]);

  const groupedSlots = useMemo(() => {
    const groups = new Map<string, Slot[]>();
    for (const slot of slots) {
      const heading = formatWibDayHeading(slot.startAt);
      const list = groups.get(heading) ?? [];
      list.push(slot);
      groups.set(heading, list);
    }
    return Array.from(groups.entries());
  }, [slots]);

  const selectedSlot = slots.find((slot) => slot.id === selectedSlotId);

  async function reserve() {
    if (!listing || !selectedSlotId) return;
    setBooking(true);
    setHoldError('');
    try {
      const hold = await holdSlot(listing.id, selectedSlotId);
      try {
        window.sessionStorage.setItem(HOLD_STORAGE_KEY, JSON.stringify({
          ...hold,
          serviceName: listing.name,
          slotStart: selectedSlot?.startAt,
          priceIdr: listing.priceIdr
        }));
      } catch {
        // Ignore storage failures in private browsing.
      }
      navigate('/checkout', { state: hold });
    } catch (cause) {
      setHoldError(errorText(cause));
    } finally {
      setBooking(false);
    }
  }

  if (loading) {
    return (
      <main id="main-content" className="narrow-container" tabIndex={-1}>
        <CardSkeleton lines={4} label="Memuat detail layanan dan jadwal tersedia" />
      </main>
    );
  }

  if (!listing) {
    return (
      <main id="main-content" className="narrow-container" tabIndex={-1}>
        <div className="state-card state-card--error" role="alert">
          <h1>Layanan belum tersedia</h1>
          <p>{error || 'Data layanan tidak ditemukan.'}</p>
          <div className="state-card-actions">
            <Button variant="primary" onClick={() => navigate('/')}>Kembali ke katalog</Button>
            <Button variant="secondary" onClick={() => setReloadKey((value) => value + 1)}>
              <RefreshIcon size={16} />
              <span>Coba lagi</span>
            </Button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main id="main-content" className="page-container" tabIndex={-1}>
      <Link className="back-link" to="/">
        <ArrowLeftIcon size={16} />
        <span>Semua layanan</span>
      </Link>

      <div className="service-layout">
        <article className="service-article">
          {listing.demo && (
            <div className="spacer-bottom-12">
              <StatusBadge status="demo" label="Profil demonstrasi, bukan penyedia nyata" tone="warning" />
            </div>
          )}
          <p className="eyebrow">{listing.category} · {listing.area}, {listing.city}</p>
          <h1>{listing.name}</h1>
          <p className="service-lede">{listing.description}</p>

          <section className="service-facts" aria-labelledby="facts-heading">
            <p className="eyebrow">Ringkasan layanan</p>
            <h2 id="facts-heading">Detail layanan</h2>
            <dl className="facts-grid">
              <div className="fact-item">
                <dt>Durasi</dt>
                <dd className="tabular">{listing.durationMinutes} menit</dd>
              </div>
              <div className="fact-item">
                <dt>Zona waktu</dt>
                <dd>Asia/Jakarta (WIB)</dd>
              </div>
              <div className="fact-item">
                <dt>Harga layanan</dt>
                <dd className="mono">{formatIdr(listing.priceIdr)}</dd>
              </div>
            </dl>
          </section>

          <section className="service-facts" aria-labelledby="reviews-heading">
            <p className="eyebrow">Ulasan terverifikasi pasca-booking</p>
            <div className="section-heading">
              <h2 id="reviews-heading">Ulasan pelanggan</h2>
              {reviews.length > 0 && listing.averageRating !== null && listing.averageRating !== undefined && (
                <span className="rating-pill mono">
                  <StarIcon filled size={15} />
                  <span>{listing.averageRating.toFixed(1)} dari {reviews.length} ulasan</span>
                </span>
              )}
            </div>

            {reviews.length === 0 ? (
              <div className="state-card" role="status">
                <h3>Belum ada ulasan terverifikasi</h3>
                <p>Hanya pelanggan dengan booking yang telah terkonfirmasi atau selesai yang dapat menuliskan ulasan melalui halaman Cek Pesanan.</p>
              </div>
            ) : (
              <div className="review-list">
                {reviews.map((review) => (
                  <article className="review-card" key={review.id}>
                    <div className="review-card-head">
                      <strong>{review.reviewerName}</strong>
                      <span className="rating-pill mono" aria-label={`Rating ${review.rating} dari 5`}>
                        <StarIcon filled size={13} />
                        <span>{review.rating}/5</span>
                      </span>
                    </div>
                    <p>{review.comment}</p>
                    <span className="field-hint">{formatWibDateTime(review.createdAt)}</span>
                  </article>
                ))}
              </div>
            )}
          </section>
        </article>

        <aside className="booking-panel" aria-labelledby="slot-heading">
          <div>
            <p className="eyebrow">Langkah 1 dari 2</p>
            <h2 id="slot-heading">Pilih waktu WIB</h2>
            <p className="booking-panel-sub">Jadwal di bawah diambil langsung dari ketersediaan aktif penyedia.</p>
          </div>

          {groupedSlots.length === 0 ? (
            <div className="state-card" role="status">
              <h3>Belum ada jadwal tersedia</h3>
              <p>Penyedia belum membuka slot baru dalam 14 hari ke depan.</p>
            </div>
          ) : (
            <div className="slot-groups">
              {groupedSlots.map(([dayHeading, daySlots]) => (
                <div className="slot-day-group" key={dayHeading}>
                  <h3 className="slot-day-title inline-icon-label">
                    <CalendarIcon size={14} />
                    <span>{dayHeading}</span>
                  </h3>
                  <ul className="slot-grid" aria-label={`Slot tersedia pada ${dayHeading}`}>
                    {daySlots.map((slot) => (
                      <li key={slot.id}>
                        <button
                          type="button"
                          className="slot-btn"
                          aria-pressed={selectedSlotId === slot.id}
                          onClick={() => {
                            setSelectedSlotId(slot.id);
                            setHoldError('');
                          }}
                        >
                          {formatWibTimeOnly(slot.startAt)}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}

          {selectedSlot && (
            <div className="notice notice--success" role="status">
              <div className="notice-header">
                <ClockIcon size={16} />
                <span>Jadwal dipilih</span>
              </div>
              <p className="tabular">{formatWibDateTime(selectedSlot.startAt)}</p>
            </div>
          )}

          <Button
            variant="primary"
            fullWidth
            loading={booking}
            disabled={!selectedSlotId || slots.length === 0}
            onClick={reserve}
          >
            {booking ? 'Menahan slot 10 menit…' : 'Tahan waktu 10 menit'}
          </Button>

          <p className="booking-disclaimer">
            Penahanan berlaku 10 menit. Booking baru berstatus terkonfirmasi setelah pembayaran Xendit diverifikasi server.
          </p>

          {holdError && (
            <div className="notice notice--danger" role="alert">
              <div className="notice-header">
                <AlertTriangleIcon size={16} />
                <span>Slot tidak dapat ditahan</span>
              </div>
              <p>{holdError}</p>
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}
