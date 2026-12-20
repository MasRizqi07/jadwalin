import { useEffect, useState, type FormEvent } from 'react';
import { Link, NavLink, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Button, Field, Input, Text } from '@fluentui/react-components';
import {
  addTenantAvailability, ApiError, createCheckout, createTenantListing, getAdminBusinessApplications, getAdminRefundRequests, getAuthPrincipal,
  getAvailability, getCheckoutStatus, getListings, getOwnBusinessApplication, getTenantBookings,
  getPaymentReconciliations, getTenantListings, getTenantMemberships, holdSlot, requestRefund, resolvePaymentReconciliation,
  resolveRefundRequest, reviewBusinessApplication,
  simulatePayment, submitBusinessApplication
} from './api';
import type { BusinessApplication, Hold, Listing, PaymentReconciliation, RefundRequest, Slot, TenantBooking, TenantListing, TenantMembership } from './types';

function formatIdr(value: number) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(value);
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : 'Terjadi kesalahan. Silakan coba kembali.';
}

function Header() {
  return (
    <header className="site-header">
      <Link className="wordmark" to="/" aria-label="Jadwalin, beranda">Jadwalin<span>.</span></Link>
      <nav aria-label="Navigasi utama">
        <NavLink to="/" end>Cari layanan</NavLink>
        <NavLink to="/dashboard">Dasbor usaha</NavLink>
        <a className="header-login" href="/.auth/login/entra-external-id?post_login_redirect_uri=/dashboard">Masuk</a>
      </nav>
    </header>
  );
}

function Footer() {
  return (
    <footer className="site-footer">
      <Link className="wordmark" to="/" aria-label="Jadwalin, beranda">Jadwalin<span>.</span></Link>
      <p>Temukan layanan lokal, atur waktunya dengan lebih mudah.</p>
      <Link to="/dashboard">Untuk pemilik usaha</Link>
    </footer>
  );
}

function Directory() {
  const [queryDraft, setQueryDraft] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [city, setCity] = useState('Jakarta');
  const [items, setItems] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    getListings({ city, category: category || undefined, q: query || undefined })
      .then((result) => { if (active) setItems(result.items); })
      .catch((cause: unknown) => { if (active) { setItems([]); setError(errorText(cause)); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [city, category, query]);

  return (
    <main>
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">Direktori layanan lokal · Jakarta</p>
          <h1>Yang terbaik sering kali ada di sekitar.</h1>
          <p className="hero-intro">Temukan layanan yang pas, lihat waktu yang tersedia, lalu atur jadwal tanpa berputar-putar.</p>
        </div>
        <aside className="hero-index" aria-label="Tentang Jadwalin">
          <span className="index-label">JKT / 01</span>
          <span className="index-number" aria-hidden="true">01</span>
          <p>Ruang temu untuk layanan lokal dan waktu yang lebih tertata.</p>
        </aside>
        <form className="search-panel" role="search" onSubmit={(event) => { event.preventDefault(); setQuery(queryDraft.trim()); }}>
          <Field label="Layanan atau nama"><Input value={queryDraft} onChange={(_, data) => setQueryDraft(data.value)} placeholder="Contoh: pangkas, pijat" /></Field>
          <div className="search-field">
            <label htmlFor="category-filter">Kategori</label>
            <select id="category-filter" value={category} onChange={(event) => setCategory(event.target.value)}>
              <option value="">Semua kategori</option><option>Rambut</option><option>Kesehatan</option><option>Perbaikan</option>
            </select>
          </div>
          <div className="search-field">
            <label htmlFor="city-filter">Kota</label>
            <select id="city-filter" value={city} onChange={(event) => setCity(event.target.value)}><option>Jakarta</option></select>
          </div>
          <div className="search-actions">
            <Button appearance="primary" type="submit">Cari layanan</Button>
            <Button appearance="transparent" type="button" onClick={() => { setQueryDraft(''); setQuery(''); setCategory(''); setCity('Jakarta'); }}>Atur ulang</Button>
          </div>
        </form>
      </section>
      <section className="directory" aria-busy={loading}>
        <div className="section-heading">
          <div><p className="eyebrow">Temukan yang cocok</p><h2>Layanan di {city}</h2></div>
          <Text className="results-count" aria-live="polite">{error ? 'Data tidak tersedia' : loading ? 'Memuat layanan…' : `${items.length} layanan`}</Text>
        </div>
        {error && <div className="error" role="alert"><h3>Layanan belum dapat dimuat</h3><p>{error}</p><p>Daftar hanya menampilkan data dari API; tidak ada contoh lokal sebagai pengganti.</p></div>}
        {!error && loading && <p role="status">Sedang memuat daftar layanan…</p>}
        {!error && !loading && items.length === 0 && <div className="empty">
          <span className="empty-index" aria-hidden="true">00</span>
          <div><h3>Belum ada layanan yang cocok</h3><p>Coba kata pencarian atau kategori lain. Daftar ini akan terisi dari katalog layanan yang aktif.</p></div>
          {(query || category) && <Button appearance="secondary" onClick={() => { setQueryDraft(''); setQuery(''); setCategory(''); }}>Hapus filter</Button>}
        </div>}
        {!error && !loading && items.length > 0 && <div className="listing-list">{items.map((item) => (
          <Link className="listing" key={item.id} to={`/layanan/${item.id}`}>
            <div className="listing-copy">{item.demo && <span className="demo-label">Konten demonstrasi</span>}<p className="listing-category">{item.category} <span aria-hidden="true">/</span> {item.area}, {item.city}</p><h3>{item.name}</h3></div>
            <div className="listing-meta"><strong>{formatIdr(item.priceIdr)}</strong><Text>{item.durationMinutes} menit</Text><span className="listing-arrow" aria-hidden="true">↗</span></div>
          </Link>
        ))}</div>}
      </section>
    </main>
  );
}

function ServicePage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [listing, setListing] = useState<Listing>();
  const [slots, setSlots] = useState<Slot[]>([]);
  const [selected, setSelected] = useState('');
  const [loading, setLoading] = useState(true);
  const [booking, setBooking] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    Promise.all([getListings({ city: 'Jakarta', id }), getAvailability(id)])
      .then(([result, available]) => {
        if (!active) return;
        const found = result.items[0];
        setListing(found);
        setSlots(available);
        if (!found) setError('Layanan tidak ditemukan di katalog aktif.');
      })
      .catch((cause: unknown) => { if (active) setError(errorText(cause)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id]);

  async function reserve() {
    if (!listing || !selected) return;
    setBooking(true);
    setError('');
    try {
      const hold = await holdSlot(listing.id, selected);
      navigate('/checkout', { state: hold });
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBooking(false);
    }
  }

  if (loading) return <main className="narrow"><p role="status">Memuat detail layanan dan ketersediaan…</p></main>;
  if (!listing) return <main className="narrow"><div className="error" role="alert"><h1>Layanan belum tersedia</h1><p>{error || 'Data layanan tidak ditemukan.'}</p><Button onClick={() => navigate('/')}>Kembali ke pencarian</Button></div></main>;

  return (
    <main className="service-layout">
      <article>
        <Link className="back-link" to="/">← Semua layanan</Link>
        {listing.demo && <span className="demo-label">Profil demonstrasi, bukan penyedia nyata</span>}
        <p className="eyebrow">{listing.category} · {listing.area}, {listing.city}</p>
        <h1>{listing.name}</h1>
        <p className="lede">{listing.description}</p>
        <section className="details"><p className="eyebrow">Informasi layanan</p><h2>Detail layanan</h2><dl><div><dt>Durasi</dt><dd>{listing.durationMinutes} menit</dd></div><div><dt>Zona waktu</dt><dd>Asia/Jakarta (WIB)</dd></div><div><dt>Harga mulai</dt><dd>{formatIdr(listing.priceIdr)}</dd></div></dl></section>
      </article>
      <aside className="booking-card">
        <p className="eyebrow">Langkah berikutnya</p>
        <h2>Pilih waktu</h2>
        <p>Jadwal yang tampil berasal dari ketersediaan layanan di server.</p>
        {slots.length === 0 ? <p className="empty">Belum ada waktu tersedia untuk layanan ini.</p> :
          <ul className="slots" aria-label="Waktu layanan tersedia">
            {slots.map((slot) => <li key={slot.id}><button type="button" aria-pressed={selected === slot.id} className={selected === slot.id ? 'slot selected' : 'slot'} onClick={() => { setSelected(slot.id); setError(''); }}>
              {new Date(slot.startAt).toLocaleString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })}
            </button></li>)}
          </ul>}
        <Button className="hold-button" appearance="primary" size="large" disabled={!selected || booking || slots.length === 0} onClick={reserve}>{booking ? 'Menahan waktu…' : 'Tahan waktu 10 menit'}</Button>
        <p className="booking-disclaimer">Waktu ditahan selama 10 menit. Booking baru terkonfirmasi setelah pembayaran diverifikasi.</p>
        {error && <div className="notice" role="alert">{error}</div>}
      </aside>
    </main>
  );
}

function Checkout() {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const hold = location.state as Hold | undefined;
  const returnedBookingId = searchParams.get('booking') ?? '';
  const [status, setStatus] = useState<'idle' | 'submitting' | 'blocked' | 'pending' | 'confirmed'>('idle');
  const [message, setMessage] = useState('');
  const [simulating, setSimulating] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [consent, setConsent] = useState(false);
  const [bookingStatus, setBookingStatus] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [refundMessage, setRefundMessage] = useState('');

  async function startCheckout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hold?.holdId || new Date(hold.expiresAt).getTime() <= Date.now()) {
      setStatus('blocked');
      setMessage('Penahanan waktu tidak ditemukan atau sudah kedaluwarsa. Pilih waktu kembali.');
      return;
    }
    if (!consent) {
      setStatus('blocked');
      setMessage('Persetujuan penggunaan data kontak untuk mengelola booking dan pembayaran wajib diberikan.');
      return;
    }
    setStatus('submitting');
    try {
      const session = await createCheckout({
        holdId: hold.holdId, tenantId: hold.tenantId, customerName, customerEmail, customerPhone
      });
      window.location.assign(session.checkoutUrl);
    } catch (error) {
      setStatus('blocked');
      setMessage(errorText(error));
    }
  }

  async function refreshPaymentStatus() {
    if (!returnedBookingId) return;
    setStatus('submitting');
    try {
      const current = await getCheckoutStatus(returnedBookingId);
      setBookingStatus(current.bookingStatus);
      setPaymentStatus(current.paymentStatus);
      setStatus(current.paymentStatus === 'paid' && current.bookingStatus === 'confirmed' ? 'confirmed' : 'pending');
      setMessage(current.paymentStatus === 'paid' && current.bookingStatus === 'confirmed'
        ? 'Pembayaran berhasil diverifikasi. Jadwal booking Anda sudah dikonfirmasi.'
        : 'Pembayaran masih menunggu konfirmasi server dari Xendit. Kembali lagi sebentar untuk memeriksa status terbaru.');
    } catch (error) {
      setStatus('blocked');
      setMessage(errorText(error));
    }
  }

  useEffect(() => {
    if (returnedBookingId) void refreshPaymentStatus();
  }, [returnedBookingId]);

  async function submitRefund(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRefundMessage('');
    try {
      const result = await requestRefund({ bookingId: returnedBookingId, reason: refundReason });
      setRefundMessage(result.status === 'manual_review_required'
        ? 'Permintaan diterima dan masuk review manual karena waktu layanan sudah dimulai.'
        : 'Permintaan diterima. Refund penuh dan pembalikan split akan direkonsiliasi manual sebelum ditandai selesai.');
    } catch (error) {
      setRefundMessage(errorText(error));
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
    <main className="narrow checkout">
      <Link className="back-link" to="/">← Kembali ke layanan</Link>
      {import.meta.env.DEV && <div className="simulator-warning" role="note">
        <strong>SIMULATOR PENGEMBANGAN · BUKAN PEMBAYARAN NYATA</strong>
        <p>Checkout produksi dinonaktifkan. Status simulator tidak pernah berarti pembayaran berhasil atau booking terkonfirmasi.</p>
      </div>}
      <h1>Checkout tamu</h1>
      {returnedBookingId && <section className="payment-block" aria-live="polite">
        <p className="eyebrow">Status pembayaran</p><h2>{status === 'confirmed' ? 'Booking terkonfirmasi' : 'Menunggu verifikasi'}</h2>
        <p>{message || 'Memeriksa status pembayaran dari server…'}</p>
        {bookingStatus && <p className="status-detail">Booking: {bookingStatus} · Pembayaran: {paymentStatus}</p>}
        <Button appearance="secondary" disabled={status === 'submitting'} onClick={() => void refreshPaymentStatus()}>
          {status === 'submitting' ? 'Memeriksa…' : 'Periksa status terbaru'}
        </Button>
      </section>}
      {!returnedBookingId && !hold && <div className="notice" role="alert">Tidak ada penahanan waktu aktif. <Link to="/">Pilih layanan dan waktu terlebih dahulu.</Link></div>}
      {!returnedBookingId && hold && <>
        <div className="hold-summary"><span className="eyebrow">Waktu berhasil ditahan</span><p>Penahanan berlaku sampai {new Date(hold.expiresAt).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB.</p></div>
        <form className="checkout-form" onSubmit={(event) => void startCheckout(event)}>
          <p className="eyebrow">Pembayaran aman melalui Xendit</p>
          <h2>Kontak untuk booking</h2>
          <label>Nama lengkap<input required minLength={2} maxLength={100} autoComplete="name" value={customerName} onChange={(event) => setCustomerName(event.target.value)} /></label>
          <label>Email<input required type="email" maxLength={254} autoComplete="email" value={customerEmail} onChange={(event) => setCustomerEmail(event.target.value)} /></label>
          <label>Nomor telepon Indonesia<input required type="tel" inputMode="tel" autoComplete="tel" placeholder="08xx atau +628xx" value={customerPhone} onChange={(event) => setCustomerPhone(event.target.value)} /></label>
          <label className="consent-row"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
            <span>Saya setuju data kontak digunakan untuk mengelola booking dan diteruskan ke Xendit untuk memproses pembayaran.</span>
          </label>
          <Button appearance="primary" type="submit" disabled={status === 'submitting' || !consent}>
            {status === 'submitting' ? 'Menyiapkan pembayaran…' : 'Lanjutkan ke pembayaran'}
          </Button>
          <p className="booking-disclaimer">Metode pembayaran yang tersedia ditentukan oleh aktivasi XenPlatform merchant. Booking hanya dikonfirmasi setelah webhook pembayaran diverifikasi.</p>
        </form>
      </>}
      {returnedBookingId && status === 'confirmed' && <form className="refund-form" onSubmit={(event) => void submitRefund(event)}>
        <h2>Perlu membatalkan booking?</h2>
        <p>Refund sebelum layanan dimulai memerlukan rekonsiliasi manual karena split Xendit tidak dibalik otomatis.</p>
        <label>Alasan pembatalan<textarea required minLength={5} maxLength={1000} value={refundReason} onChange={(event) => setRefundReason(event.target.value)} /></label>
        <Button appearance="secondary" type="submit">Ajukan refund</Button>
        {refundMessage && <p role="status">{refundMessage}</p>}
      </form>}
      {import.meta.env.DEV && <section className="simulator-panel">
        <h2>Simulator lokal saja</h2>
        <p>Hanya untuk pengembangan yang diizinkan. API juga menolak simulator di luar development/test.</p>
        <Button appearance="secondary" disabled={simulating} onClick={runSimulator}>{simulating ? 'Memeriksa…' : 'Uji status tertunda'}</Button>
      </section>}
      {message && <div className={status === 'pending' ? 'notice success' : 'notice'} role={status === 'blocked' ? 'alert' : 'status'}>{message}</div>}
    </main>
  );
}

function Dashboard() {
  const [principal, setPrincipal] = useState<{ userDetails: string; userRoles: string[] }>();
  const [memberships, setMemberships] = useState<TenantMembership[]>([]);
  const [selectedTenantId, setSelectedTenantId] = useState('');
  const [bookings, setBookings] = useState<TenantBooking[]>([]);
  const [application, setApplication] = useState<BusinessApplication | null>(null);
  const [adminApplications, setAdminApplications] = useState<BusinessApplication[]>([]);
  const [refunds, setRefunds] = useState<RefundRequest[]>([]);
  const [reconciliations, setReconciliations] = useState<PaymentReconciliation[]>([]);
  const [applicationError, setApplicationError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    getAuthPrincipal()
      .then(async (identity) => {
        if (!active) return;
        if (!identity) { setPrincipal(undefined); return; }
        setPrincipal(identity);
        const [tenants, ownApplication] = await Promise.all([getTenantMemberships(), getOwnBusinessApplication()]);
        if (!active) return;
        setMemberships(tenants);
        setApplication(ownApplication);
        if (tenants[0]) setSelectedTenantId(tenants[0].tenantId);
        if (identity.userRoles.includes('administrator')) {
          const [applications, refundRequests, paymentReconciliations] = await Promise.all([
            getAdminBusinessApplications(), getAdminRefundRequests(), getPaymentReconciliations()
          ]);
          if (active) {
            setAdminApplications(applications);
            setRefunds(refundRequests);
            setReconciliations(paymentReconciliations);
          }
        }
      })
      .catch(() => { if (active) setApplicationError('Sesi belum dapat diverifikasi. Masuk kembali atau coba lagi.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!selectedTenantId) return;
    let active = true;
    getTenantBookings(selectedTenantId)
      .then((items) => { if (active) setBookings(items); })
      .catch(() => { if (active) setApplicationError('Booking tenant belum dapat dimuat.'); });
    return () => { active = false; };
  }, [selectedTenantId]);

  async function handleApplication(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setApplicationError('');
    const form = new FormData(event.currentTarget);
    try {
      const submitted = await submitBusinessApplication({
        businessName: String(form.get('businessName') ?? ''),
        category: String(form.get('category') ?? ''),
        city: String(form.get('city') ?? ''),
        area: String(form.get('area') ?? ''),
        description: String(form.get('description') ?? ''),
        contactEmail: String(form.get('contactEmail') ?? ''),
        contactPhone: String(form.get('contactPhone') ?? '')
      });
      setApplication(submitted);
    } catch (error) {
      setApplicationError(errorText(error));
    }
  }

  async function refreshAdminLists() {
    const [applications, refundRequests, paymentReconciliations] = await Promise.all([
      getAdminBusinessApplications(), getAdminRefundRequests(), getPaymentReconciliations()
    ]);
    setAdminApplications(applications);
    setRefunds(refundRequests);
    setReconciliations(paymentReconciliations);
  }

  return (
    <main className="narrow dashboard">
      <p className="eyebrow">Area operasional usaha</p><h1>Dasbor usaha</h1>
      {loading && <div className="notice" role="status"><h2>Memeriksa sesi aman…</h2></div>}
      {principal && <a className="logout-link" href="/.auth/logout?post_logout_redirect_uri=/">Keluar</a>}
      {!loading && !principal && <div className="notice">
        <h2>Masuk untuk mengelola usaha</h2><p>{applicationError || 'Login pemilik usaha menggunakan email/password atau email OTP melalui Entra External ID.'}</p>
        <a className="action-link" href="/.auth/login/entra-external-id?post_login_redirect_uri=/dashboard">Masuk dengan email</a>
      </div>}
      {principal && memberships.length > 0 && <section className="dashboard-section">
        <div className="section-heading"><div><p className="eyebrow">Akses terverifikasi</p><h2>Booking usaha</h2></div>
          {memberships.length > 1 && <label className="tenant-select">Usaha<select value={selectedTenantId} onChange={(event) => setSelectedTenantId(event.target.value)}>
            {memberships.map((tenant) => <option key={tenant.tenantId} value={tenant.tenantId}>{tenant.name}</option>)}
          </select></label>}
        </div>
        {bookings.length === 0 ? <p className="empty">Belum ada booking untuk usaha ini.</p> :
          <div className="booking-list">{bookings.map((booking) => <article key={booking.id}>
            <div><h3>{booking.serviceName}</h3><p>{new Date(booking.slotStart).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' })} WIB</p></div>
            <span>{booking.status}</span>
          </article>)}</div>}
        {selectedTenantId && <TenantServices tenantId={selectedTenantId} />}
      </section>}
      {principal && memberships.length === 0 && application && <div className="notice">
        <h2>{application.status === 'pending_review' ? 'Pengajuan menunggu review' : application.status === 'rejected' ? 'Pengajuan belum disetujui' : 'Pengajuan usaha'}</h2>
        <p>{application.businessName} · {application.city}</p>
        {application.status === 'pending_review' && <p>Admin akan memeriksa profil usaha dan menghubungkan akun merchant XenPlatform secara manual.</p>}
        {application.status === 'rejected' && <p>Hubungi tim Jadwalin jika ingin memperbarui pengajuan.</p>}
      </div>}
      {principal && memberships.length === 0 && !application && <section className="application-section">
        <p className="eyebrow">Pendaftaran usaha</p><h2>Ajukan usaha untuk bergabung</h2>
        <p>Setiap pengajuan ditinjau admin. Listing belum dipublikasikan dan akses tenant belum diberikan sebelum persetujuan serta onboarding merchant.</p>
        <form className="application-form" onSubmit={(event) => void handleApplication(event)}>
          <label>Nama usaha<input name="businessName" required minLength={2} maxLength={120} /></label>
          <label>Kategori<input name="category" required minLength={2} maxLength={80} placeholder="Contoh: Rambut" /></label>
          <label>Kota<input name="city" defaultValue="Jakarta" required minLength={2} maxLength={100} /></label>
          <label>Area<input name="area" required minLength={2} maxLength={100} placeholder="Contoh: Tebet" /></label>
          <label>Deskripsi<textarea name="description" required minLength={20} maxLength={2000} /></label>
          <label>Email kontak<input name="contactEmail" required type="email" defaultValue={principal.userDetails.includes('@') ? principal.userDetails : ''} maxLength={254} /></label>
          <label>Nomor telepon<input name="contactPhone" required type="tel" placeholder="08xx atau +628xx" /></label>
          <Button type="submit" appearance="primary">Kirim untuk review</Button>
        </form>
      </section>}
      {applicationError && <p className="notice" role="alert">{applicationError}</p>}
      {principal?.userRoles.includes('administrator') && <AdminConsole
        applications={adminApplications} refunds={refunds} reconciliations={reconciliations} refresh={refreshAdminLists}
      />}
      <Link className="back-link" to="/">← Kembali ke pencarian layanan</Link>
    </main>
  );
}

function TenantServices({ tenantId }: { tenantId: string }) {
  const [listings, setListings] = useState<TenantListing[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    getTenantListings(tenantId)
      .then((items) => { if (active) setListings(items); })
      .catch((cause: unknown) => { if (active) setError(errorText(cause)); });
    return () => { active = false; };
  }, [tenantId]);

  async function submitListing(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const created = await createTenantListing(tenantId, {
        name: String(form.get('name') ?? ''),
        category: String(form.get('category') ?? ''),
        city: String(form.get('city') ?? ''),
        area: String(form.get('area') ?? ''),
        description: String(form.get('description') ?? ''),
        durationMinutes: Number(form.get('durationMinutes')),
        priceIdr: Number(form.get('priceIdr'))
      });
      setListings((items) => [created, ...items]);
      formElement.reset();
      setNotice('Layanan berhasil diterbitkan.');
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  async function submitAvailability(event: FormEvent<HTMLFormElement>, listingId: string) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const localStart = String(form.get('startAt') ?? '');
    if (!localStart) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const startAt = new Date(`${localStart}:00+07:00`);
      if (!Number.isFinite(startAt.getTime())) throw new Error('Waktu WIB tidak valid.');
      await addTenantAvailability(tenantId, listingId, startAt.toISOString());
      formElement.reset();
      setNotice('Slot ketersediaan ditambahkan.');
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="tenant-services" aria-labelledby="tenant-services-heading">
      <div className="section-heading"><div><p className="eyebrow">Katalog usaha</p><h2 id="tenant-services-heading">Layanan & jadwal</h2></div></div>
      <form className="application-form service-editor" onSubmit={(event) => void submitListing(event)}>
        <h3>Terbitkan layanan</h3>
        <label>Nama layanan<input name="name" required minLength={2} maxLength={120} /></label>
        <label>Kategori<input name="category" required minLength={2} maxLength={80} placeholder="Contoh: Rambut" /></label>
        <label>Kota<input name="city" required minLength={2} maxLength={100} defaultValue="Jakarta" /></label>
        <label>Area<input name="area" required minLength={2} maxLength={100} placeholder="Contoh: Tebet" /></label>
        <label>Deskripsi<textarea name="description" required minLength={20} maxLength={2000} /></label>
        <label>Durasi (menit)<input name="durationMinutes" required type="number" min={10} max={480} step={5} defaultValue={45} /></label>
        <label>Harga (IDR)<input name="priceIdr" required type="number" min={1} step={1000} /></label>
        <Button type="submit" appearance="primary" disabled={busy}>{busy ? 'Menyimpan…' : 'Terbitkan layanan'}</Button>
      </form>
      {listings.length === 0 ? <p className="empty">Belum ada layanan. Terbitkan layanan agar usaha dapat ditemukan.</p> :
        <div className="tenant-listing-list">{listings.map((listing) => <article className="tenant-listing" key={listing.id}>
          <div><p className="eyebrow">{listing.category} · {listing.area}, {listing.city}</p><h3>{listing.name}</h3>
            <p>{listing.durationMinutes} menit · {formatIdr(listing.priceIdr)}</p></div>
          <form className="schedule-form" onSubmit={(event) => void submitAvailability(event, listing.id)}>
            <label>Tambah waktu mulai (WIB)<input name="startAt" type="datetime-local" step={60} required /></label>
            <Button type="submit" appearance="secondary" disabled={busy}>Tambah slot</Button>
          </form>
        </article>)}</div>}
      {error && <p className="notice" role="alert">{error}</p>}
      {notice && <p className="notice success" role="status">{notice}</p>}
    </section>
  );
}

function AdminConsole({ applications, refunds, reconciliations, refresh }: {
  applications: BusinessApplication[]; refunds: RefundRequest[]; reconciliations: PaymentReconciliation[]; refresh: () => Promise<void>;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  async function reviewApplication(event: FormEvent<HTMLFormElement>, applicationId: string) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(applicationId);
    setError('');
    try {
      await reviewBusinessApplication({
        id: applicationId, decision: 'approved',
        xenditAccountId: String(form.get('xenditAccountId') ?? ''),
        notes: String(form.get('notes') ?? '')
      });
      await refresh();
    } catch (cause) { setError(errorText(cause)); }
    finally { setBusy(''); }
  }

  async function rejectApplication(applicationId: string) {
    setBusy(applicationId);
    setError('');
    try { await reviewBusinessApplication({ id: applicationId, decision: 'rejected', notes: 'Tidak disetujui pada review admin.' }); await refresh(); }
    catch (cause) { setError(errorText(cause)); }
    finally { setBusy(''); }
  }

  async function resolveRefund(refundId: string, decision: 'refunded' | 'rejected', notes: string) {
    setBusy(refundId);
    setError('');
    try {
      await resolveRefundRequest({ id: refundId, decision, notes });
      await refresh();
    } catch (cause) { setError(errorText(cause)); }
    finally { setBusy(''); }
  }

  async function resolveSplit(paymentAttemptId: string, notes: string) {
    setBusy(paymentAttemptId);
    setError('');
    try {
      await resolvePaymentReconciliation({ paymentAttemptId, notes });
      await refresh();
    } catch (cause) { setError(errorText(cause)); }
    finally { setBusy(''); }
  }

  return <section className="admin-console">
    <p className="eyebrow">Akses administrator</p><h2>Review dan rekonsiliasi</h2>
    <section className="dashboard-section"><h3>Pengajuan usaha</h3>
      {applications.length === 0 ? <p>Tidak ada pengajuan baru.</p> : applications.map((application) => <article className="admin-card" key={application.id}>
        <h4>{application.businessName}</h4><p>{application.category} · {application.area}, {application.city}</p>
        <p>{application.description}</p><p>{application.contactEmail} · {application.contactPhone}</p>
        <form className="application-form" onSubmit={(event) => void reviewApplication(event, application.id)}>
          <label>ID merchant Xendit<input name="xenditAccountId" required minLength={8} maxLength={100} /></label>
          <label>Catatan review<textarea name="notes" maxLength={1000} /></label>
          <Button appearance="primary" type="submit" disabled={busy === application.id}>Setujui dan aktifkan</Button>
          <Button appearance="secondary" type="button" disabled={busy === application.id} onClick={() => void rejectApplication(application.id)}>Tolak</Button>
        </form>
      </article>)}
    </section>
    <section className="dashboard-section"><h3>Refund dan split</h3>
      <h4>Split gagal — butuh rekonsiliasi</h4>
      {reconciliations.length === 0 ? <p>Tidak ada split gagal yang menunggu rekonsiliasi.</p> : reconciliations.map((item) => <article className="admin-card" key={item.paymentAttemptId}>
        <h4>{item.serviceName}</h4>
        <p>Booking {item.bookingId} · {formatIdr(item.amountIdr)} · Split gagal</p>
        <form className="application-form" onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          void resolveSplit(item.paymentAttemptId, String(form.get('notes') ?? ''));
        }}>
          <label>Catatan rekonsiliasi manual<textarea name="notes" required minLength={10} placeholder="Transfer atau koreksi split telah direkonsiliasi di Xendit." /></label>
          <Button appearance="primary" type="submit" disabled={busy === item.paymentAttemptId}>Tandai telah direkonsiliasi</Button>
        </form>
      </article>)}
      {refunds.length === 0 ? <p>Tidak ada refund yang menunggu review.</p> : refunds.map((refund) => <article className="admin-card" key={refund.id}>
        <h4>{refund.serviceName}</h4><p>Status {refund.status} · Split {refund.splitStatus}</p><p>{refund.reason}</p>
        <form className="application-form" onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          void resolveRefund(refund.id, 'refunded', String(form.get('notes') ?? ''));
        }}>
          <label>Catatan verifikasi manual<textarea name="notes" required minLength={10} placeholder="Refund dan split telah direkonsiliasi di Xendit." /></label>
          <Button appearance="primary" type="submit" disabled={busy === refund.id}>Tandai selesai setelah refund & split</Button>
          <Button appearance="secondary" type="button" disabled={busy === refund.id} onClick={() => void resolveRefund(refund.id, 'rejected', 'Ditolak setelah review manual admin.')}>Tolak permintaan</Button>
        </form>
      </article>)}
    </section>
    {error && <p className="notice" role="alert">{error}</p>}
  </section>;
}

export default function App() {
  return <><Header /><Routes><Route path="/" element={<Directory />} /><Route path="/layanan/:id" element={<ServicePage />} /><Route path="/checkout" element={<Checkout />} /><Route path="/dashboard" element={<Dashboard />} /><Route path="*" element={<main className="narrow"><h1>Halaman tidak ditemukan</h1><Link to="/">Kembali ke pencarian</Link></main>} /></Routes><Footer /></>;
}
