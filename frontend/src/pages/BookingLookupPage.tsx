import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { lookupBooking, requestRefund, submitReview } from '../api';
import { Button } from '../components/ui/Button';
import { InputField, TextareaField } from '../components/ui/Field';
import {
  AlertTriangleIcon, ArrowLeftIcon, CheckCircleIcon, DownloadIcon,
  PrinterIcon, SearchIcon, StarIcon
} from '../components/ui/Icons';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import type { BookingReceipt } from '../types';
import { buildBookingIcs, downloadTextFile } from '../utils/calendar';
import { errorText, formatIdr, formatWibDateTime } from '../utils/format';

const EVENT_LABELS: Record<string, string> = {
  checkout_started: 'Sesi pembayaran Xendit dimulai',
  payment_confirmed: 'Pembayaran diverifikasi server',
  payment_failed: 'Pembayaran gagal',
  checkout_expired: 'Batas waktu pembayaran berakhir',
  booking_completed: 'Layanan selesai dikerjakan',
  booking_no_show: 'Ditandai tidak hadir oleh penyedia',
  refund_requested: 'Permintaan refund dikirim',
  refund_reviewed: 'Review refund oleh admin selesai',
  split_reconciled: 'Rekonsiliasi split Xendit selesai'
};

export function BookingLookupPage() {
  useDocumentTitle('Cek Pesanan & Bukti Booking | Jadwalin');

  const { code = '' } = useParams();
  const [bookingCodeOrId, setBookingCodeOrId] = useState(code);
  const [customerEmail, setCustomerEmail] = useState('');
  const [receipt, setReceipt] = useState<BookingReceipt | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewNotice, setReviewNotice] = useState('');
  const [reviewError, setReviewError] = useState('');

  const [refundReason, setRefundReason] = useState('');
  const [refundBusy, setRefundBusy] = useState(false);
  const [refundNotice, setRefundNotice] = useState('');
  const [refundError, setRefundError] = useState('');

  async function handleLookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError('');
    setReceipt(null);
    setReviewNotice('');
    setReviewError('');
    setRefundNotice('');
    setRefundError('');
    try {
      const found = await lookupBooking({
        bookingCodeOrId: bookingCodeOrId.trim(),
        customerEmail: customerEmail.trim()
      });
      setReceipt(found);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setLoading(false);
    }
  }

  async function handleReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!receipt) return;
    setReviewBusy(true);
    setReviewError('');
    setReviewNotice('');
    try {
      await submitReview({
        bookingId: receipt.bookingId,
        customerEmail: customerEmail.trim(),
        rating,
        comment: comment.trim()
      });
      setReceipt({ ...receipt, canReview: false, hasReviewed: true });
      setComment('');
      setReviewNotice('Terima kasih. Ulasan terverifikasi Anda kini tampil di halaman layanan.');
    } catch (cause) {
      setReviewError(errorText(cause));
    } finally {
      setReviewBusy(false);
    }
  }

  async function handleRefund(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!receipt) return;
    setRefundBusy(true);
    setRefundError('');
    setRefundNotice('');
    try {
      const result = await requestRefund({
        bookingId: receipt.bookingId,
        customerEmail: customerEmail.trim(),
        reason: refundReason.trim()
      });
      setReceipt({ ...receipt, bookingStatus: 'refund_requested' });
      setRefundReason('');
      setRefundNotice(
        result.status === 'manual_review_required'
          ? 'Permintaan refund dicatat untuk tinjauan manual karena waktu layanan telah dimulai.'
          : 'Permintaan refund dicatat. Admin akan memproses refund dan rekonsiliasi split manual di Xendit.'
      );
    } catch (cause) {
      setRefundError(errorText(cause));
    } finally {
      setRefundBusy(false);
    }
  }

  function handleDownloadIcs() {
    if (!receipt) return;
    const ics = buildBookingIcs(receipt);
    downloadTextFile(`${receipt.bookingCode}.ics`, ics, 'text/calendar;charset=utf-8');
  }

  return (
    <main id="main-content" className="narrow-container" tabIndex={-1}>
      <Link className="back-link no-print" to="/">
        <ArrowLeftIcon size={16} />
        <span>Kembali ke katalog layanan</span>
      </Link>

      <div className="page-header no-print">
        <p className="eyebrow">Layanan mandiri pelanggan</p>
        <h1>Cek pesanan & bukti booking</h1>
        <p className="booking-panel-sub">
          Masukkan kode booking (contoh: JDL-913665FC) atau ID booking beserta email saat pemesanan untuk melihat status, mengunduh jadwal kalender, mengirim ulasan, atau mengajukan refund.
        </p>
      </div>

      <form className="surface-card no-print" onSubmit={(event) => void handleLookup(event)}>
        <div className="form-grid-2">
          <InputField
            label="Kode atau ID booking"
            required
            minLength={6}
            maxLength={64}
            placeholder="Contoh: JDL-913665FC"
            value={bookingCodeOrId}
            onChange={(event) => setBookingCodeOrId(event.target.value)}
          />
          <InputField
            label="Email saat pemesanan"
            type="email"
            required
            maxLength={254}
            value={customerEmail}
            onChange={(event) => setCustomerEmail(event.target.value)}
          />
        </div>
        <div>
          <Button variant="primary" type="submit" loading={loading}>
            <SearchIcon size={16} />
            <span>{loading ? 'Mencari pesanan…' : 'Cari pesanan'}</span>
          </Button>
        </div>
        {error && (
          <div className="notice notice--danger" role="alert">
            <div className="notice-header">
              <AlertTriangleIcon size={16} />
              <span>Pesanan tidak dapat dibuka</span>
            </div>
            <p>{error}</p>
          </div>
        )}
      </form>

      {receipt && (
        <>
          <article className="surface-card receipt-card" aria-label="Bukti pemesanan Jadwalin">
            <div className="tenant-listing-top">
              <div>
                <p className="eyebrow mono">Kode booking · {receipt.bookingCode}</p>
                <h2>{receipt.serviceName}</h2>
                <p className="admin-card-meta">{receipt.category} · {receipt.area}, {receipt.city}</p>
              </div>
              <div className="button-row">
                <StatusBadge status={receipt.bookingStatus} />
                <StatusBadge status={receipt.paymentStatus} />
              </div>
            </div>

            <dl className="facts-grid">
              <div className="fact-item">
                <dt>Jadwal layanan</dt>
                <dd className="tabular">{formatWibDateTime(receipt.slotStart)}</dd>
              </div>
              <div className="fact-item">
                <dt>Durasi</dt>
                <dd className="tabular">{receipt.durationMinutes} menit</dd>
              </div>
              <div className="fact-item">
                <dt>Total pembayaran</dt>
                <dd className="mono">{receipt.amountIdr !== null ? formatIdr(receipt.amountIdr) : '-'}</dd>
              </div>
            </dl>

            <div className="button-row no-print">
              <Button variant="secondary" onClick={handleDownloadIcs}>
                <DownloadIcon size={16} />
                <span>Simpan ke kalender (.ics)</span>
              </Button>
              <Button variant="secondary" onClick={() => window.print()}>
                <PrinterIcon size={16} />
                <span>Cetak bukti</span>
              </Button>
              <Link className="btn btn--ghost" to={`/layanan/${receipt.listingId}`}>
                Lihat halaman layanan
              </Link>
            </div>

            {receipt.events.length > 0 && (
              <section className="timeline-section" aria-labelledby="timeline-heading">
                <h3 id="timeline-heading">Riwayat status booking</h3>
                <ol className="timeline-list">
                  {receipt.events.map((ev, index) => (
                    <li className="timeline-item" key={`${ev.eventType}-${index}`}>
                      <strong>{EVENT_LABELS[ev.eventType] ?? ev.eventType}</strong>
                      <span className="field-hint tabular">{formatWibDateTime(ev.createdAt)}</span>
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </article>

          {receipt.canReview && (
            <form className="surface-card no-print" onSubmit={(event) => void handleReview(event)}>
              <div>
                <p className="eyebrow">Ulasan terverifikasi</p>
                <h2>Bagikan pengalaman layanan Anda</h2>
              </div>
              <div className="star-picker" role="radiogroup" aria-label="Pilih rating layanan 1 sampai 5">
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={rating === value}
                    className={value <= rating ? 'star-btn star-btn--active' : 'star-btn'}
                    onClick={() => setRating(value)}
                  >
                    <StarIcon filled={value <= rating} size={18} />
                    <span className="mono">{value}</span>
                  </button>
                ))}
              </div>
              <TextareaField
                label="Komentar ulasan"
                required
                minLength={5}
                maxLength={1000}
                placeholder="Ceritakan ketepatan waktu, hasil layanan, dan pengalaman Anda."
                value={comment}
                onChange={(event) => setComment(event.target.value)}
              />
              <div>
                <Button variant="primary" type="submit" loading={reviewBusy}>
                  {reviewBusy ? 'Mengirim ulasan…' : 'Kirim ulasan terverifikasi'}
                </Button>
              </div>
              {reviewError && <div className="notice notice--danger" role="alert"><p>{reviewError}</p></div>}
            </form>
          )}

          {reviewNotice && (
            <div className="notice notice--success spacer-top-20 no-print" role="status">
              <div className="notice-header">
                <CheckCircleIcon size={16} />
                <span>Ulasan tersimpan</span>
              </div>
              <p>{reviewNotice}</p>
            </div>
          )}

          {receipt.bookingStatus === 'confirmed' && (
            <form className="surface-card no-print" onSubmit={(event) => void handleRefund(event)}>
              <div>
                <p className="eyebrow">Pembatalan booking</p>
                <h2>Ajukan refund manual</h2>
                <p className="booking-panel-sub">Refund diproses manual oleh tim admin beserta rekonsiliasi split Xendit.</p>
              </div>
              <TextareaField
                label="Alasan pembatalan"
                required
                minLength={5}
                maxLength={1000}
                value={refundReason}
                onChange={(event) => setRefundReason(event.target.value)}
              />
              <div>
                <Button variant="danger" type="submit" loading={refundBusy}>
                  {refundBusy ? 'Mengirim permintaan…' : 'Ajukan refund'}
                </Button>
              </div>
              {refundError && <div className="notice notice--danger" role="alert"><p>{refundError}</p></div>}
            </form>
          )}

          {refundNotice && (
            <div className="notice notice--success spacer-top-20 no-print" role="status">
              <p>{refundNotice}</p>
            </div>
          )}
        </>
      )}
    </main>
  );
}
