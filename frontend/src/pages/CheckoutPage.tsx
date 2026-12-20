import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { createCheckout, getCheckoutStatus, requestRefund, simulatePayment } from '../api';
import { Button } from '../components/ui/Button';
import { InputField, TextareaField } from '../components/ui/Field';
import { AlertTriangleIcon, ArrowLeftIcon, CheckCircleIcon, ClockIcon, RefreshIcon } from '../components/ui/Icons';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import type { Hold } from '../types';
import { errorText, formatCountdown, formatIdr, formatWibDateTime } from '../utils/format';

const HOLD_STORAGE_KEY = 'jadwalin.activeHold';

type StoredHold = Hold & {
  serviceName?: string;
  slotStart?: string;
  priceIdr?: number;
};

type CheckoutViewState = 'idle' | 'submitting' | 'blocked' | 'pending' | 'confirmed' | 'failed' | 'cancelled' | 'refund_requested';

function readStoredHold(routeState: unknown): StoredHold | undefined {
  if (routeState && typeof routeState === 'object' && 'holdId' in routeState) {
    return routeState as StoredHold;
  }
  try {
    const raw = window.sessionStorage.getItem(HOLD_STORAGE_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as Partial<StoredHold>;
    if (typeof parsed.holdId === 'string' && typeof parsed.expiresAt === 'string' && typeof parsed.tenantId === 'string') {
      return parsed as StoredHold;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function classifyServerStatus(bookingStatus: string, paymentStatus: string): { state: CheckoutViewState; message: string } {
  if (bookingStatus === 'confirmed' && paymentStatus === 'paid') {
    return {
      state: 'confirmed',
      message: 'Pembayaran berhasil diverifikasi server. Jadwal booking Anda sudah terkonfirmasi.'
    };
  }
  if (bookingStatus === 'refund_requested') {
    return {
      state: 'refund_requested',
      message: 'Permintaan refund sudah tercatat dan menunggu rekonsiliasi manual oleh tim admin.'
    };
  }
  if (bookingStatus === 'cancelled' || paymentStatus === 'refunded') {
    return {
      state: 'cancelled',
      message: 'Booking ini telah dibatalkan. Jika Anda masih membutuhkan layanan, silakan pilih slot baru.'
    };
  }
  if (paymentStatus === 'failed' || bookingStatus === 'expired') {
    return {
      state: 'failed',
      message: 'Pembayaran gagal atau waktu pembayaran habis. Tidak ada jadwal yang dikonfirmasi; silakan pilih slot kembali.'
    };
  }
  return {
    state: 'pending',
    message: 'Pembayaran masih menunggu konfirmasi webhook dari Xendit. Tekan tombol periksa beberapa saat lagi.'
  };
}

export function CheckoutPage() {
  useDocumentTitle('Checkout Tamu | Jadwalin');

  const location = useLocation();
  const [searchParams] = useSearchParams();
  const hold = readStoredHold(location.state);
  const returnedBookingId = searchParams.get('booking') ?? '';

  const [status, setStatus] = useState<CheckoutViewState>('idle');
  const [message, setMessage] = useState('');
  const [simulating, setSimulating] = useState(false);

  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [consent, setConsent] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ name?: string; email?: string; phone?: string; consent?: string }>({});

  const [bookingStatus, setBookingStatus] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('');
  const [bookingCode, setBookingCode] = useState('');
  const [refundEmail, setRefundEmail] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [refundMessage, setRefundMessage] = useState('');
  const [refundError, setRefundError] = useState('');
  const [refundBusy, setRefundBusy] = useState(false);

  const [remainingMs, setRemainingMs] = useState<number>(() =>
    hold ? Math.max(0, new Date(hold.expiresAt).getTime() - Date.now()) : 0
  );

  useEffect(() => {
    if (!hold || returnedBookingId) return;
    const expiresAtMs = new Date(hold.expiresAt).getTime();
    const tick = () => setRemainingMs(Math.max(0, expiresAtMs - Date.now()));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [hold, returnedBookingId]);

  const holdExpired = Boolean(hold && remainingMs <= 0);

  const refreshPaymentStatus = useCallback(async () => {
    if (!returnedBookingId) return;
    setStatus('submitting');
    try {
      const current = await getCheckoutStatus(returnedBookingId);
      setBookingStatus(current.bookingStatus);
      setPaymentStatus(current.paymentStatus);
      if (current.bookingCode) setBookingCode(current.bookingCode);
      const classified = classifyServerStatus(current.bookingStatus, current.paymentStatus);
      setStatus(classified.state);
      setMessage(classified.message);
    } catch (error) {
      setStatus('blocked');
      setMessage(errorText(error));
    }
  }, [returnedBookingId]);

  useEffect(() => {
    if (returnedBookingId) {
      try { window.sessionStorage.removeItem(HOLD_STORAGE_KEY); } catch { /* ignore */ }
      void refreshPaymentStatus();
    }
  }, [returnedBookingId, refreshPaymentStatus]);

  async function startCheckout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors: { name?: string; email?: string; phone?: string; consent?: string } = {};
    if (customerName.trim().length < 2) nextErrors.name = 'Masukkan nama lengkap minimal 2 karakter.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail.trim())) nextErrors.email = 'Masukkan alamat email yang valid.';
    if (!/^\+?[0-9][0-9\s()-]{7,19}$/.test(customerPhone.trim())) nextErrors.phone = 'Gunakan nomor telepon Indonesia yang valid (08xx atau +628xx).';
    if (!consent) nextErrors.consent = 'Persetujuan penggunaan data kontak wajib dicentang.';
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    if (!hold?.holdId || new Date(hold.expiresAt).getTime() <= Date.now()) {
      setStatus('blocked');
      setMessage('Penahanan waktu tidak ditemukan atau sudah kedaluwarsa. Pilih waktu kembali.');
      return;
    }

    setStatus('submitting');
    setMessage('');
    try {
      const session = await createCheckout({
        holdId: hold.holdId,
        tenantId: hold.tenantId,
        customerName: customerName.trim(),
        customerEmail: customerEmail.trim(),
        customerPhone: customerPhone.trim()
      });
      try { window.sessionStorage.removeItem(HOLD_STORAGE_KEY); } catch { /* ignore */ }
      window.location.assign(session.checkoutUrl);
    } catch (error) {
      setStatus('blocked');
      setMessage(errorText(error));
    }
  }

  async function submitRefund(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRefundMessage('');
    setRefundError('');
    setRefundBusy(true);
    try {
      const result = await requestRefund({
        bookingId: returnedBookingId,
        customerEmail: refundEmail.trim(),
        reason: refundReason.trim()
      });
      setBookingStatus('refund_requested');
      setStatus('refund_requested');
      setRefundMessage(
        result.status === 'manual_review_required'
          ? 'Permintaan diterima dan masuk tinjauan manual karena waktu layanan sudah dimulai.'
          : 'Permintaan diterima. Refund penuh dan pembalikan split akan direkonsiliasi manual sebelum ditandai selesai.'
      );
    } catch (error) {
      setRefundError(errorText(error));
    } finally {
      setRefundBusy(false);
    }
  }

  async function runSimulator() {
    setSimulating(true);
    setMessage('');
    try {
      const result = await simulatePayment();
      setStatus('pending');
      setMessage(`${result.warning}. Status tetap tertunda; tidak ada booking terkonfirmasi.`);
    } catch (error) {
      setStatus('blocked');
      setMessage(errorText(error));
    } finally {
      setSimulating(false);
    }
  }

  return (
    <main id="main-content" className="narrow-container" tabIndex={-1}>
      <Link className="back-link" to="/">
        <ArrowLeftIcon size={16} />
        <span>Kembali ke katalog layanan</span>
      </Link>

      {import.meta.env.DEV && (
        <div className="simulator-warning" role="note">
          <strong>Simulator Pengembangan · Bukan Pembayaran Nyata</strong>
          <p>Checkout produksi tetap fail-closed hingga kredensial Xendit lengkap. Simulator tidak pernah mengonfirmasi booking.</p>
        </div>
      )}

      <div className="page-header">
        <p className="eyebrow">Langkah 2 dari 2 · Pembayaran Xendit</p>
        <h1>Checkout tamu</h1>
      </div>

      {returnedBookingId && (
        <section className="surface-card" aria-live="polite">
          <div>
            <p className="eyebrow">Verifikasi server</p>
            <h2>
              {status === 'confirmed'
                ? 'Booking terkonfirmasi'
                : status === 'failed'
                  ? 'Pembayaran tidak berhasil'
                  : status === 'cancelled'
                    ? 'Booking dibatalkan'
                    : status === 'refund_requested'
                      ? 'Permintaan refund tercatat'
                      : 'Menunggu verifikasi pembayaran'}
            </h2>
          </div>

          <p>{message || 'Memeriksa status pembayaran dari server…'}</p>

          {(bookingStatus || paymentStatus) && (
            <div className="button-row">
              {bookingCode && <span className="slot-pill mono">Kode: {bookingCode}</span>}
              {bookingStatus && <StatusBadge status={bookingStatus} />}
              {paymentStatus && <StatusBadge status={paymentStatus} />}
            </div>
          )}

          <div className="button-row">
            <Button variant="secondary" loading={status === 'submitting'} onClick={() => void refreshPaymentStatus()}>
              <RefreshIcon size={16} />
              <span>{status === 'submitting' ? 'Memeriksa…' : 'Periksa status terbaru'}</span>
            </Button>
            {status === 'confirmed' && (
              <Link className="btn btn--primary" to={`/pesanan/${encodeURIComponent(bookingCode || returnedBookingId)}`}>
                Buka bukti & kalender
              </Link>
            )}
            {(status === 'failed' || status === 'cancelled') && (
              <Link className="btn btn--primary" to="/">Pilih jadwal baru</Link>
            )}
          </div>
        </section>
      )}

      {!returnedBookingId && !hold && (
        <div className="state-card state-card--error" role="alert">
          <h2>Tidak ada penahanan waktu aktif</h2>
          <p>Silakan pilih layanan dan jadwal WIB terlebih dahulu untuk menahan slot selama 10 menit.</p>
          <div className="state-card-actions">
            <Link className="btn btn--primary" to="/">Cari layanan di Jakarta</Link>
          </div>
        </div>
      )}

      {!returnedBookingId && hold && (
        <>
          <div className={holdExpired ? 'hold-banner hold-banner--expired' : 'hold-banner'} role="status" aria-live="polite">
            <div>
              <div className="notice-header">
                {holdExpired ? <AlertTriangleIcon size={18} /> : <ClockIcon size={18} />}
                <span>{holdExpired ? 'Waktu penahanan telah habis' : 'Slot sedang ditahan untuk Anda'}</span>
              </div>
              <p>
                {hold.serviceName ? `${hold.serviceName} · ` : ''}
                {hold.slotStart ? `${formatWibDateTime(hold.slotStart)} · ` : ''}
                {typeof hold.priceIdr === 'number' ? `${formatIdr(hold.priceIdr)} · ` : ''}
                Berlaku sampai {formatWibDateTime(hold.expiresAt)}.
              </p>
            </div>
            <span className="hold-countdown" aria-label={`Sisa waktu ${formatCountdown(remainingMs)}`}>
              {formatCountdown(remainingMs)}
            </span>
          </div>

          {holdExpired && (
            <div className="notice notice--danger spacer-bottom-20" role="alert">
              <p>Penahanan 10 menit telah berakhir. Kembali ke halaman layanan untuk memilih slot yang masih tersedia.</p>
              <div className="notice-actions">
                <Link className="btn btn--primary" to="/">Pilih waktu lain</Link>
              </div>
            </div>
          )}

          <form className="surface-card" noValidate onSubmit={(event) => void startCheckout(event)}>
            <div>
              <p className="eyebrow">Kontak pemesan</p>
              <h2>Data untuk konfirmasi booking</h2>
            </div>

            <div className="form-stack">
              <InputField
                label="Nama lengkap"
                required
                minLength={2}
                maxLength={100}
                autoComplete="name"
                value={customerName}
                error={fieldErrors.name}
                onChange={(event) => {
                  setCustomerName(event.target.value);
                  setFieldErrors((prev) => ({ ...prev, name: undefined }));
                }}
              />
              <InputField
                label="Email"
                type="email"
                required
                maxLength={254}
                autoComplete="email"
                hint="Digunakan untuk bukti booking dan verifikasi permintaan refund."
                value={customerEmail}
                error={fieldErrors.email}
                onChange={(event) => {
                  setCustomerEmail(event.target.value);
                  setFieldErrors((prev) => ({ ...prev, email: undefined }));
                }}
              />
              <InputField
                label="Nomor telepon Indonesia"
                type="tel"
                inputMode="tel"
                required
                autoComplete="tel"
                placeholder="Contoh: 08123456789 atau +628123456789"
                value={customerPhone}
                error={fieldErrors.phone}
                onChange={(event) => {
                  setCustomerPhone(event.target.value);
                  setFieldErrors((prev) => ({ ...prev, phone: undefined }));
                }}
              />

              <label className="consent-label">
                <span className="consent-checkbox-wrap">
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(event) => {
                      setConsent(event.target.checked);
                      setFieldErrors((prev) => ({ ...prev, consent: undefined }));
                    }}
                  />
                </span>
                <span className="consent-text">
                  Saya menyetujui{' '}
                  <Link to="/ketentuan">Syarat & Ketentuan</Link> serta{' '}
                  <Link to="/privasi">Kebijakan Privasi</Link> agar data kontak digunakan untuk mengelola booking dan memproses pembayaran melalui Xendit.
                </span>
              </label>
              {fieldErrors.consent && (
                <span className="field-error" role="alert">
                  <AlertTriangleIcon size={14} />
                  <span>{fieldErrors.consent}</span>
                </span>
              )}

              <Button
                variant="primary"
                type="submit"
                loading={status === 'submitting'}
                disabled={holdExpired || !consent}
              >
                {status === 'submitting' ? 'Menyiapkan halaman Xendit…' : 'Lanjutkan ke pembayaran Xendit'}
              </Button>

              <p className="booking-disclaimer">
                Metode pembayaran yang tampil mengikuti aktivasi akun XenPlatform penyedia. Redirect browser tidak pernah dianggap sebagai konfirmasi bayar sebelum webhook terverifikasi.
              </p>
            </div>
          </form>
        </>
      )}

      {returnedBookingId && status === 'confirmed' && (
        <form className="surface-card" onSubmit={(event) => void submitRefund(event)}>
          <div>
            <p className="eyebrow">Pembatalan & pengembalian dana</p>
            <h2>Ajukan refund manual</h2>
            <p className="booking-panel-sub">
              Masukkan email yang sama saat pemesanan untuk memverifikasi kepemilikan booking. Refund penuh dan pembalikan split direkonsiliasi manual oleh admin di Xendit.
            </p>
          </div>
          <div className="form-stack">
            <InputField
              label="Email saat pemesanan"
              type="email"
              required
              maxLength={254}
              value={refundEmail}
              onChange={(event) => setRefundEmail(event.target.value)}
            />
            <TextareaField
              label="Alasan pembatalan"
              required
              minLength={5}
              maxLength={1000}
              value={refundReason}
              onChange={(event) => setRefundReason(event.target.value)}
            />
            <div>
              <Button variant="secondary" type="submit" loading={refundBusy}>
                {refundBusy ? 'Mengirim pengajuan…' : 'Ajukan refund'}
              </Button>
            </div>
            {refundMessage && (
              <div className="notice notice--success" role="status">
                <div className="notice-header">
                  <CheckCircleIcon size={16} />
                  <span>Pengajuan tercatat</span>
                </div>
                <p>{refundMessage}</p>
              </div>
            )}
            {refundError && (
              <div className="notice notice--danger" role="alert">
                <div className="notice-header">
                  <AlertTriangleIcon size={16} />
                  <span>Gagal mengajukan refund</span>
                </div>
                <p>{refundError}</p>
              </div>
            )}
          </div>
        </form>
      )}

      {import.meta.env.DEV && (
        <section className="surface-card">
          <div>
            <p className="eyebrow">Khusus pengembangan lokal</p>
            <h2>Simulator status tertunda</h2>
            <p className="booking-panel-sub">Hanya berjalan di loopback development/test bila flag simulator aktif di API.</p>
          </div>
          <div>
            <Button variant="secondary" loading={simulating} onClick={runSimulator}>
              {simulating ? 'Memeriksa…' : 'Uji respons tertunda'}
            </Button>
          </div>
        </section>
      )}

      {!returnedBookingId && message && (
        <div
          className={status === 'pending' ? 'notice notice--success spacer-top-20' : 'notice notice--danger spacer-top-20'}
          role={status === 'blocked' ? 'alert' : 'status'}
        >
          <p>{message}</p>
        </div>
      )}
    </main>
  );
}
