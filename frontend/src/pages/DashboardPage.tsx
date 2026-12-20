import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { getOwnBusinessApplication, getTenantMemberships, submitBusinessApplication } from '../api';
import { AdminConsole } from '../components/dashboard/AdminConsole';
import { BookingDesk } from '../components/dashboard/BookingDesk';
import { TenantLedger } from '../components/dashboard/TenantLedger';
import { TenantServices } from '../components/dashboard/TenantServices';
import { TenantStaff } from '../components/dashboard/TenantStaff';
import { Button } from '../components/ui/Button';
import { InputField, SelectField, TextareaField } from '../components/ui/Field';
import { ArrowLeftIcon, RefreshIcon } from '../components/ui/Icons';
import { CardSkeleton } from '../components/ui/Skeleton';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useAuth } from '../hooks/AuthContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import type { BusinessApplication, TenantMembership } from '../types';
import { errorText } from '../utils/format';

type OwnerTab = 'bookings' | 'services' | 'ledger' | 'staff';

export function DashboardPage() {
  useDocumentTitle('Dasbor Usaha | Jadwalin');

  const { principal, loading: authLoading, error: authError, refresh: refreshAuth } = useAuth();
  const [memberships, setMemberships] = useState<TenantMembership[]>([]);
  const [selectedTenantId, setSelectedTenantId] = useState('');
  const [activeTab, setActiveTab] = useState<OwnerTab>('bookings');
  const [application, setApplication] = useState<BusinessApplication | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [pageError, setPageError] = useState('');
  const [submittingApplication, setSubmittingApplication] = useState(false);

  const isAdmin = Boolean(principal?.userRoles.includes('administrator'));
  const selectedTenant = memberships.find((m) => m.tenantId === selectedTenantId);
  const isOwner = selectedTenant?.role === 'owner';

  useEffect(() => {
    if (!principal) {
      setMemberships([]);
      setSelectedTenantId('');
      setApplication(null);
      return;
    }

    let active = true;
    setDataLoading(true);
    setPageError('');

    Promise.all([getTenantMemberships(), getOwnBusinessApplication()])
      .then(([tenants, ownApp]) => {
        if (!active) return;
        setMemberships(tenants);
        setApplication(ownApp);
        if (tenants[0]) setSelectedTenantId(tenants[0].tenantId);
      })
      .catch((cause) => {
        if (active) setPageError(errorText(cause));
      })
      .finally(() => {
        if (active) setDataLoading(false);
      });

    return () => { active = false; };
  }, [principal]);

  async function handleApplication(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPageError('');
    setSubmittingApplication(true);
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
      setPageError(errorText(error));
    } finally {
      setSubmittingApplication(false);
    }
  }

  const ownerTabs: Array<{ id: OwnerTab; label: string }> = [
    { id: 'bookings', label: 'Booking' },
    { id: 'services', label: 'Layanan & Jadwal' },
    { id: 'ledger', label: 'Keuangan' },
    ...(isOwner ? [{ id: 'staff' as const, label: 'Tim Usaha' }] : [])
  ];

  return (
    <main id="main-content" className="narrow-container" tabIndex={-1}>
      <Link className="back-link" to="/">
        <ArrowLeftIcon size={16} />
        <span>Kembali ke pencarian layanan</span>
      </Link>

      <div className="dashboard-toolbar">
        <div>
          <p className="eyebrow">Area operasional usaha</p>
          <h1>Dasbor usaha</h1>
        </div>
        {principal && (
          <a className="btn btn--secondary" href="/.auth/logout?post_logout_redirect_uri=/">
            Keluar
          </a>
        )}
      </div>

      {(authLoading || dataLoading) && <CardSkeleton lines={4} label="Memeriksa sesi dan data usaha" />}

      {!authLoading && !principal && (
        <div className="state-card">
          <h2>Masuk untuk mengelola usaha</h2>
          <p>{authError || 'Pemilik usaha masuk menggunakan email/password atau email OTP melalui Microsoft Entra External ID.'}</p>
          <div className="state-card-actions">
            <a className="btn btn--primary" href="/.auth/login/entra-external-id?post_login_redirect_uri=/dashboard">
              Masuk dengan email
            </a>
            {authError && (
              <Button variant="secondary" onClick={() => void refreshAuth()}>
                <RefreshIcon size={16} />
                <span>Periksa sesi lagi</span>
              </Button>
            )}
          </div>
        </div>
      )}

      {!authLoading && !dataLoading && principal && memberships.length > 0 && selectedTenant && (
        <section className="dashboard-section dashboard-section--first">
          <div className="tenant-listing-top">
            <div>
              <p className="eyebrow">Akses tenant terverifikasi · {selectedTenant.role === 'owner' ? 'Pemilik' : 'Staf'}</p>
              <h2>{selectedTenant.name}</h2>
            </div>
            {memberships.length > 1 && (
              <SelectField
                label="Pilih usaha"
                value={selectedTenantId}
                onChange={(event) => {
                  setSelectedTenantId(event.target.value);
                  setActiveTab('bookings');
                }}
              >
                {memberships.map((tenant) => (
                  <option key={tenant.tenantId} value={tenant.tenantId}>{tenant.name}</option>
                ))}
              </SelectField>
            )}
          </div>

          <div className="tab-list" role="tablist" aria-label="Menu operasional usaha">
            {ownerTabs.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                className="tab-btn"
                aria-selected={activeTab === item.id}
                onClick={() => setActiveTab(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div role="tabpanel">
            {activeTab === 'bookings' && <BookingDesk tenantId={selectedTenant.tenantId} tenantName={selectedTenant.name} />}
            {activeTab === 'services' && <TenantServices tenantId={selectedTenant.tenantId} isOwner={isOwner} />}
            {activeTab === 'ledger' && <TenantLedger tenantId={selectedTenant.tenantId} />}
            {activeTab === 'staff' && isOwner && <TenantStaff tenantId={selectedTenant.tenantId} />}
          </div>
        </section>
      )}

      {!authLoading && !dataLoading && principal && memberships.length === 0 && application && (
        <section className="surface-card">
          <div className="tenant-listing-top">
            <div>
              <p className="eyebrow">Status pendaftaran</p>
              <h2>{application.businessName}</h2>
              <p className="admin-card-meta">{application.category} · {application.area}, {application.city}</p>
            </div>
            <StatusBadge status={application.status} />
          </div>
          {application.status === 'pending_review' && (
            <p>Admin Jadwalin sedang memeriksa profil usaha Anda dan menyiapkan tautan akun merchant XenPlatform secara manual.</p>
          )}
          {application.status === 'rejected' && (
            <p>Pengajuan Anda belum disetujui. Periksa kelengkapan profil usaha atau hubungi tim Jadwalin sebelum mengajukan ulang.</p>
          )}
        </section>
      )}

      {!authLoading && !dataLoading && principal && memberships.length === 0 && !application && (
        <section className="surface-card">
          <div>
            <p className="eyebrow">Pendaftaran mitra usaha</p>
            <h2>Ajukan usaha untuk bergabung</h2>
            <p className="booking-panel-sub">
              Setiap pengajuan ditinjau admin. Layanan baru tampil di katalog publik setelah onboarding akun merchant XenPlatform selesai.
            </p>
          </div>
          <form className="form-stack" onSubmit={(event) => void handleApplication(event)}>
            <div className="form-grid-2">
              <InputField name="businessName" label="Nama usaha" required minLength={2} maxLength={120} />
              <InputField name="category" label="Kategori" required minLength={2} maxLength={80} placeholder="Contoh: Rambut, Kesehatan" />
              <InputField name="city" label="Kota" defaultValue="Jakarta" required minLength={2} maxLength={100} />
              <InputField name="area" label="Area" required minLength={2} maxLength={100} placeholder="Contoh: Tebet, Senopati" />
              <InputField
                name="contactEmail"
                label="Email kontak terverifikasi"
                required
                type="email"
                defaultValue={principal.userDetails.includes('@') ? principal.userDetails : ''}
                maxLength={254}
                hint="Harus sama dengan email yang Anda gunakan untuk login."
              />
              <InputField name="contactPhone" label="Nomor telepon Indonesia" required type="tel" placeholder="08xx atau +628xx" />
              <TextareaField className="form-span-full" name="description" label="Deskripsi usaha" required minLength={20} maxLength={2000} />
            </div>
            <div>
              <Button type="submit" variant="primary" loading={submittingApplication}>
                {submittingApplication ? 'Mengirim pengajuan…' : 'Kirim pengajuan untuk review'}
              </Button>
            </div>
          </form>
        </section>
      )}

      {pageError && (
        <div className="notice notice--danger spacer-top-20" role="alert">
          <p>{pageError}</p>
        </div>
      )}

      {isAdmin && <AdminConsole />}
    </main>
  );
}
