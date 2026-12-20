import { useCallback, useEffect, useState } from 'react';
import { getTenantBookings, updateTenantBookingStatus } from '../../api';
import type { TenantBooking } from '../../types';
import { buildBookingsCsv, downloadTextFile } from '../../utils/calendar';
import { errorText, formatIdr, formatWibDateTime } from '../../utils/format';
import { Button } from '../ui/Button';
import { InputField, SelectField } from '../ui/Field';
import { CheckCircleIcon, DownloadIcon, RefreshIcon } from '../ui/Icons';
import { CardSkeleton } from '../ui/Skeleton';
import { StatusBadge } from '../ui/StatusBadge';

export function BookingDesk({ tenantId, tenantName }: { tenantId: string; tenantName: string }) {
  const [bookings, setBookings] = useState<TenantBooking[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [queryDraft, setQueryDraft] = useState('');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadBookings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const items = await getTenantBookings(tenantId, {
        status: statusFilter || undefined,
        q: query || undefined
      });
      setBookings(items);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setLoading(false);
    }
  }, [tenantId, statusFilter, query]);

  useEffect(() => {
    void loadBookings();
  }, [loadBookings]);

  async function markStatus(bookingId: string, nextStatus: 'completed' | 'no_show') {
    setBusyId(bookingId);
    setError('');
    setNotice('');
    try {
      await updateTenantBookingStatus(tenantId, bookingId, nextStatus);
      setNotice(nextStatus === 'completed' ? 'Booking ditandai selesai.' : 'Booking ditandai tidak hadir.');
      await loadBookings();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusyId('');
    }
  }

  function exportCsv() {
    const csv = buildBookingsCsv(bookings);
    const slug = tenantName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'jadwalin';
    downloadTextFile(`booking-${slug}.csv`, csv, 'text/csv;charset=utf-8');
  }

  const confirmedCount = bookings.filter((b) => b.status === 'confirmed').length;
  const completedCount = bookings.filter((b) => b.status === 'completed').length;
  const attentionCount = bookings.filter((b) => b.status === 'pending_payment' || b.status === 'refund_requested').length;

  return (
    <section className="form-stack" aria-labelledby="booking-desk-heading">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Meja operasional</p>
          <h2 id="booking-desk-heading">Booking usaha</h2>
        </div>
        <div className="button-row">
          <Button variant="secondary" disabled={bookings.length === 0} onClick={exportCsv}>
            <DownloadIcon size={16} />
            <span>Ekspor CSV</span>
          </Button>
          <Button variant="ghost" disabled={loading} onClick={() => void loadBookings()}>
            <RefreshIcon size={16} />
            <span>Muat ulang</span>
          </Button>
        </div>
      </div>

      <div className="summary-strip" aria-label="Ringkasan status booking">
        <div className="summary-tile">
          <span className="summary-tile-label">Terkonfirmasi</span>
          <span className="summary-tile-value">{confirmedCount}</span>
        </div>
        <div className="summary-tile">
          <span className="summary-tile-label">Selesai</span>
          <span className="summary-tile-value">{completedCount}</span>
        </div>
        <div className="summary-tile">
          <span className="summary-tile-label">Menunggu / Refund</span>
          <span className="summary-tile-value">{attentionCount}</span>
        </div>
      </div>

      <form
        className="filter-bar"
        onSubmit={(event) => {
          event.preventDefault();
          setQuery(queryDraft.trim());
        }}
      >
        <InputField
          label="Cari kode, nama pemesan, atau layanan"
          value={queryDraft}
          onChange={(event) => setQueryDraft(event.target.value)}
          placeholder="Contoh: JDL- atau nama pelanggan"
        />
        <SelectField
          label="Filter status"
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
        >
          <option value="">Semua status</option>
          <option value="confirmed">Terkonfirmasi</option>
          <option value="completed">Selesai</option>
          <option value="pending_payment">Menunggu pembayaran</option>
          <option value="refund_requested">Refund diajukan</option>
          <option value="no_show">Tidak hadir</option>
          <option value="cancelled">Dibatalkan</option>
          <option value="expired">Kedaluwarsa</option>
        </SelectField>
        <Button variant="secondary" type="submit">Terapkan</Button>
      </form>

      {notice && <div className="notice notice--success" role="status"><p>{notice}</p></div>}
      {error && <div className="notice notice--danger" role="alert"><p>{error}</p></div>}

      {loading ? (
        <CardSkeleton lines={3} label="Memuat daftar booking tenant" />
      ) : bookings.length === 0 ? (
        <div className="state-card" role="status">
          <h3>Tidak ada booking ditemukan</h3>
          <p>{statusFilter || query ? 'Ubah kata pencarian atau filter status untuk melihat booking lain.' : 'Booking baru akan tampil di sini setelah pelanggan menyelesaikan pemesanan.'}</p>
        </div>
      ) : (
        <div className="booking-list">
          {bookings.map((booking) => (
            <article className="booking-item booking-item--detailed" key={booking.id}>
              <div className="booking-item-main">
                <div className="button-row">
                  {booking.bookingCode && <span className="slot-pill mono">{booking.bookingCode}</span>}
                  <StatusBadge status={booking.status} />
                  {booking.paymentStatus && <StatusBadge status={booking.paymentStatus} />}
                </div>
                <h3>{booking.serviceName}</h3>
                <p className="tabular">
                  {formatWibDateTime(booking.slotStart)}
                  {booking.amountIdr !== null ? ` · ${formatIdr(booking.amountIdr)}` : ''}
                </p>
                {(booking.customerName || booking.customerPhone || booking.customerEmail) && (
                  <p className="admin-card-meta">
                    Pemesan: {booking.customerName || '-'}
                    {booking.customerPhone ? ` · ${booking.customerPhone}` : ''}
                    {booking.customerEmail ? ` · ${booking.customerEmail}` : ''}
                  </p>
                )}
              </div>

              {booking.status === 'confirmed' && (
                <div className="button-row">
                  <Button
                    variant="primary"
                    loading={busyId === booking.id}
                    onClick={() => void markStatus(booking.id, 'completed')}
                  >
                    <CheckCircleIcon size={15} />
                    <span>Tandai selesai</span>
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={busyId === booking.id}
                    onClick={() => void markStatus(booking.id, 'no_show')}
                  >
                    Tidak hadir
                  </Button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
