import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  getAdminBusinessApplications, getAdminOutbox, getAdminOverview, getAdminRefundRequests,
  getAdminTenants, getPaymentReconciliations, requeueAdminOutbox, resolvePaymentReconciliation,
  resolveRefundRequest, reviewBusinessApplication, updateAdminTenantStatus
} from '../../api';
import type {
  AdminOutboxRecord, AdminOverview, AdminTenant, BusinessApplication,
  PaymentReconciliation, RefundRequest
} from '../../types';
import { errorText, formatIdr, formatWibDateTime } from '../../utils/format';
import { Button } from '../ui/Button';
import { InputField, SelectField, TextareaField } from '../ui/Field';
import { RefreshIcon } from '../ui/Icons';
import { CardSkeleton } from '../ui/Skeleton';
import { StatusBadge } from '../ui/StatusBadge';

type AdminTab = 'overview' | 'applications' | 'tenants' | 'reconciliations' | 'outbox';

export function AdminConsole() {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [applications, setApplications] = useState<BusinessApplication[]>([]);
  const [appFilter, setAppFilter] = useState<'pending_review' | 'all'>('pending_review');
  const [tenants, setTenants] = useState<AdminTenant[]>([]);
  const [refunds, setRefunds] = useState<RefundRequest[]>([]);
  const [refundFilter, setRefundFilter] = useState<'open' | 'all'>('open');
  const [reconciliations, setReconciliations] = useState<PaymentReconciliation[]>([]);
  const [outbox, setOutbox] = useState<AdminOutboxRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [ov, apps, tenantRows, refundRows, reconRows, outboxRows] = await Promise.all([
        getAdminOverview().catch(() => null),
        getAdminBusinessApplications(appFilter),
        getAdminTenants().catch(() => [] as AdminTenant[]),
        getAdminRefundRequests(refundFilter),
        getPaymentReconciliations(),
        getAdminOutbox().catch(() => [] as AdminOutboxRecord[])
      ]);
      setOverview(ov);
      setApplications(apps);
      setTenants(tenantRows);
      setRefunds(refundRows);
      setReconciliations(reconRows);
      setOutbox(outboxRows);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setLoading(false);
    }
  }, [appFilter, refundFilter]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function approveApplication(event: FormEvent<HTMLFormElement>, applicationId: string) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusyId(applicationId);
    setError('');
    setNotice('');
    try {
      await reviewBusinessApplication({
        id: applicationId,
        decision: 'approved',
        xenditAccountId: String(form.get('xenditAccountId') ?? ''),
        notes: String(form.get('notes') ?? '')
      });
      await loadAll();
      setNotice('Pengajuan usaha disetujui dan tenant diaktifkan.');
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusyId('');
    }
  }

  async function rejectApplication(applicationId: string) {
    setBusyId(applicationId);
    setError('');
    setNotice('');
    try {
      await reviewBusinessApplication({ id: applicationId, decision: 'rejected', notes: 'Tidak disetujui pada review admin.' });
      await loadAll();
      setNotice('Pengajuan usaha ditandai ditolak.');
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusyId('');
    }
  }

  async function toggleTenantStatus(tenant: AdminTenant, event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    setBusyId(tenant.id);
    setError('');
    setNotice('');
    try {
      if (tenant.status === 'active') {
        const form = event ? new FormData(event.currentTarget) : undefined;
        const reason = String(form?.get('reason') ?? '').trim();
        await updateAdminTenantStatus(tenant.id, { status: 'suspended', reason });
        setNotice(`Tenant ${tenant.name} ditangguhkan.`);
      } else {
        await updateAdminTenantStatus(tenant.id, { status: 'active' });
        setNotice(`Tenant ${tenant.name} diaktifkan kembali.`);
      }
      await loadAll();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusyId('');
    }
  }

  async function handleResolveRefund(refundId: string, decision: 'refunded' | 'rejected', notes: string) {
    setBusyId(refundId);
    setError('');
    setNotice('');
    try {
      await resolveRefundRequest({ id: refundId, decision, notes });
      await loadAll();
      setNotice(decision === 'refunded' ? 'Permintaan refund ditandai selesai.' : 'Permintaan refund ditolak.');
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusyId('');
    }
  }

  async function handleResolveSplit(paymentAttemptId: string, notes: string) {
    setBusyId(paymentAttemptId);
    setError('');
    setNotice('');
    try {
      await resolvePaymentReconciliation({ paymentAttemptId, notes });
      await loadAll();
      setNotice('Kasus rekonsiliasi split ditandai selesai.');
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusyId('');
    }
  }

  async function handleRequeueOutbox(outboxId: string) {
    setBusyId(outboxId);
    setError('');
    setNotice('');
    try {
      await requeueAdminOutbox(outboxId);
      await loadAll();
      setNotice('Notifikasi email dimasukkan kembali ke antrean kirim.');
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusyId('');
    }
  }

  const tabs: Array<{ id: AdminTab; label: string }> = [
    { id: 'overview', label: 'Ringkasan' },
    { id: 'applications', label: `Pengajuan (${applications.length})` },
    { id: 'tenants', label: `Tenant (${tenants.length})` },
    { id: 'reconciliations', label: `Split & Refund (${reconciliations.length + refunds.length})` },
    { id: 'outbox', label: `Antrean Email (${outbox.length})` }
  ];

  return (
    <section className="dashboard-section" aria-labelledby="admin-console-heading">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Akses administrator</p>
          <h2 id="admin-console-heading">Review dan rekonsiliasi</h2>
        </div>
        <Button variant="ghost" disabled={loading} onClick={() => void loadAll()}>
          <RefreshIcon size={16} />
          <span>Muat ulang</span>
        </Button>
      </div>

      <div className="tab-list" role="tablist" aria-label="Menu administrator">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            className="tab-btn"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {notice && <div className="notice notice--success" role="status"><p>{notice}</p></div>}
      {error && <div className="notice notice--danger" role="alert"><p>{error}</p></div>}

      {loading && <CardSkeleton lines={3} label="Memuat data konsol administrator" />}

      {!loading && tab === 'overview' && overview && (
        <div className="summary-strip">
          <div className="summary-tile">
            <span className="summary-tile-label">Tenant aktif / ditangguhkan</span>
            <span className="summary-tile-value">{overview.activeTenants} / {overview.suspendedTenants}</span>
          </div>
          <div className="summary-tile">
            <span className="summary-tile-label">Layanan aktif</span>
            <span className="summary-tile-value">{overview.activeListings}</span>
          </div>
          <div className="summary-tile">
            <span className="summary-tile-label">Pengajuan menunggu</span>
            <span className="summary-tile-value">{overview.pendingApplications}</span>
          </div>
          <div className="summary-tile">
            <span className="summary-tile-label">Split gagal terbuka</span>
            <span className="summary-tile-value">{overview.openReconciliations}</span>
          </div>
          <div className="summary-tile">
            <span className="summary-tile-label">Refund terbuka</span>
            <span className="summary-tile-value">{overview.openRefunds}</span>
          </div>
          <div className="summary-tile">
            <span className="summary-tile-label">Email: kirim / antre / macet</span>
            <span className="summary-tile-value">{overview.outboxDelivered} / {overview.outboxPending} / {overview.outboxStuck}</span>
          </div>
        </div>
      )}

      {!loading && tab === 'applications' && (
        <div className="form-stack">
          <div className="filter-bar">
            <SelectField
              label="Tampilkan pengajuan"
              value={appFilter}
              onChange={(event) => setAppFilter(event.target.value as 'pending_review' | 'all')}
            >
              <option value="pending_review">Menunggu review</option>
              <option value="all">Semua riwayat</option>
            </SelectField>
          </div>
          {applications.length === 0 ? (
            <p className="field-hint">Tidak ada pengajuan usaha pada filter ini.</p>
          ) : (
            applications.map((application) => (
              <article className="admin-card" key={application.id}>
                <div className="tenant-listing-top">
                  <div>
                    <h3>{application.businessName}</h3>
                    <p className="admin-card-meta">
                      {application.category} · {application.area}, {application.city} · {application.contactEmail} · {application.contactPhone}
                    </p>
                  </div>
                  <StatusBadge status={application.status} />
                </div>
                <p>{application.description}</p>
                {application.reviewNotes && <p className="field-hint">Catatan review: {application.reviewNotes}</p>}
                {application.status === 'pending_review' && (
                  <form className="form-stack" onSubmit={(event) => void approveApplication(event, application.id)}>
                    <InputField name="xenditAccountId" label="ID merchant XenPlatform Xendit" required minLength={8} maxLength={100} />
                    <TextareaField name="notes" label="Catatan review" maxLength={1000} />
                    <div className="button-row">
                      <Button variant="primary" type="submit" loading={busyId === application.id}>Setujui dan aktifkan</Button>
                      <Button variant="danger" disabled={busyId === application.id} onClick={() => void rejectApplication(application.id)}>Tolak</Button>
                    </div>
                  </form>
                )}
              </article>
            ))
          )}
        </div>
      )}

      {!loading && tab === 'tenants' && (
        <div className="form-stack">
          <h3>Daftar mitra tenant</h3>
          {tenants.length === 0 ? (
            <p className="field-hint">Belum ada tenant terdaftar.</p>
          ) : (
            tenants.map((tenant) => (
              <article className="admin-card" key={tenant.id}>
                <div className="tenant-listing-top">
                  <div>
                    <h4>{tenant.name}</h4>
                    <p className="admin-card-meta mono">
                      Xendit: {tenant.xenditAccountId || '-'} · {tenant.listingCount} layanan · {tenant.bookingCount} booking
                    </p>
                  </div>
                  <StatusBadge status={tenant.status} />
                </div>
                {tenant.suspendedReason && <p className="field-error">Alasan penangguhan: {tenant.suspendedReason}</p>}
                {tenant.status === 'active' ? (
                  <form className="form-stack" onSubmit={(event) => void toggleTenantStatus(tenant, event)}>
                    <InputField name="reason" label="Alasan penangguhan (bila menangguhkan)" required minLength={5} maxLength={500} />
                    <div>
                      <Button variant="danger" type="submit" loading={busyId === tenant.id}>Tangguhkan tenant</Button>
                    </div>
                  </form>
                ) : (
                  <div>
                    <Button variant="primary" loading={busyId === tenant.id} onClick={() => void toggleTenantStatus(tenant)}>
                      Aktifkan kembali
                    </Button>
                  </div>
                )}
              </article>
            ))
          )}
        </div>
      )}

      {!loading && tab === 'reconciliations' && (
        <div className="form-stack">
          <h3>Split gagal: butuh rekonsiliasi ({reconciliations.length})</h3>
          {reconciliations.length === 0 ? (
            <p className="field-hint">Tidak ada split gagal yang menunggu rekonsiliasi manual.</p>
          ) : (
            reconciliations.map((item) => (
              <article className="admin-card" key={item.paymentAttemptId}>
                <div className="tenant-listing-top">
                  <div>
                    <h4>{item.serviceName}</h4>
                    <p className="admin-card-meta mono">Booking {item.bookingId} · {formatIdr(item.amountIdr)}</p>
                  </div>
                  <StatusBadge status="failed" label="Split gagal" tone="danger" />
                </div>
                <form
                  className="form-stack"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const form = new FormData(event.currentTarget);
                    void handleResolveSplit(item.paymentAttemptId, String(form.get('notes') ?? ''));
                  }}
                >
                  <TextareaField name="notes" label="Catatan rekonsiliasi manual" required minLength={10} placeholder="Konfirmasi koreksi split di dasbor Xendit." />
                  <div>
                    <Button variant="primary" type="submit" loading={busyId === item.paymentAttemptId}>Tandai telah direkonsiliasi</Button>
                  </div>
                </form>
              </article>
            ))
          )}

          <div className="filter-bar spacer-top-20">
            <SelectField
              label="Filter permintaan refund"
              value={refundFilter}
              onChange={(event) => setRefundFilter(event.target.value as 'open' | 'all')}
            >
              <option value="open">Menunggu tindakan</option>
              <option value="all">Semua riwayat</option>
            </SelectField>
          </div>
          <h3>Permintaan refund manual ({refunds.length})</h3>
          {refunds.length === 0 ? (
            <p className="field-hint">Tidak ada permintaan refund pada filter ini.</p>
          ) : (
            refunds.map((refund) => (
              <article className="admin-card" key={refund.id}>
                <div className="tenant-listing-top">
                  <div>
                    <h4>{refund.serviceName}</h4>
                    <p className="admin-card-meta mono">Booking {refund.bookingId}</p>
                  </div>
                  <div className="button-row">
                    <StatusBadge status={refund.status} />
                    <StatusBadge status={refund.splitStatus} label={`Split: ${refund.splitStatus}`} />
                  </div>
                </div>
                <p>{refund.reason}</p>
                {refund.reviewNotes && <p className="field-hint">Catatan admin: {refund.reviewNotes}</p>}
                {(refund.status === 'pending_manual_reconciliation' || refund.status === 'manual_review_required') && (
                  <form
                    className="form-stack"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const form = new FormData(event.currentTarget);
                      void handleResolveRefund(refund.id, 'refunded', String(form.get('notes') ?? ''));
                    }}
                  >
                    <TextareaField name="notes" label="Catatan verifikasi manual Xendit" required minLength={10} placeholder="Konfirmasi refund penuh dan pembalikan split di Xendit." />
                    <div className="button-row">
                      <Button variant="primary" type="submit" loading={busyId === refund.id}>Tandai selesai setelah refund & split</Button>
                      <Button variant="danger" disabled={busyId === refund.id} onClick={() => void handleResolveRefund(refund.id, 'rejected', 'Ditolak setelah review manual admin.')}>
                        Tolak permintaan
                      </Button>
                    </div>
                  </form>
                )}
              </article>
            ))
          )}
        </div>
      )}

      {!loading && tab === 'outbox' && (
        <div className="form-stack">
          <h3>Antrean notifikasi email (Outbox)</h3>
          {outbox.length === 0 ? (
            <p className="field-hint">Belum ada catatan email di tabel outbox.</p>
          ) : (
            <div className="booking-list">
              {outbox.map((record) => (
                <article className="booking-item" key={record.id}>
                  <div>
                    <div className="button-row">
                      <StatusBadge status={record.status} />
                      <span className="slot-pill mono">{record.eventType}</span>
                    </div>
                    <p className="admin-card-meta">
                      Penerima: {record.recipientMasked} · Percobaan: {record.attemptCount} · Dibuat: {formatWibDateTime(record.createdAt)}
                    </p>
                  </div>
                  {record.status !== 'delivered' && (
                    <Button variant="secondary" loading={busyId === record.id} onClick={() => void handleRequeueOutbox(record.id)}>
                      Kirim ulang
                    </Button>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
