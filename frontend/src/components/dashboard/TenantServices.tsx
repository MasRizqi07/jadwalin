import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  addTenantAvailability, createTenantListing, deleteTenantAvailability,
  getAvailability, getTenantListings, updateTenantListing
} from '../../api';
import type { ListingStatus, Slot, TenantListing } from '../../types';
import { errorText, formatIdr, formatWibDateTime } from '../../utils/format';
import { Button } from '../ui/Button';
import { InputField, TextareaField } from '../ui/Field';
import {
  AlertTriangleIcon, CalendarIcon, CheckCircleIcon, CloseIcon,
  EditIcon, PlusIcon, RefreshIcon, TrashIcon
} from '../ui/Icons';
import { CardSkeleton } from '../ui/Skeleton';
import { StatusBadge } from '../ui/StatusBadge';

const WEEKDAYS = [
  { day: 1, label: 'Sen' },
  { day: 2, label: 'Sel' },
  { day: 3, label: 'Rab' },
  { day: 4, label: 'Kam' },
  { day: 5, label: 'Jum' },
  { day: 6, label: 'Sab' },
  { day: 0, label: 'Min' }
];

function ListingScheduleCard({
  tenantId,
  listing,
  isOwner,
  onUpdated
}: {
  tenantId: string;
  listing: TenantListing;
  isOwner: boolean;
  onUpdated: (updated: TenantListing) => void;
}) {
  const [existingSlots, setExistingSlots] = useState<Slot[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(true);
  const [slotsError, setSlotsError] = useState('');
  const [draftDateTime, setDraftDateTime] = useState('');
  const [queuedIsoSlots, setQueuedIsoSlots] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [deletingSlotId, setDeletingSlotId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [editing, setEditing] = useState(false);
  const [showRecurring, setShowRecurring] = useState(false);
  const [recDays, setRecDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [recStartHour, setRecStartHour] = useState('09:00');
  const [recEndHour, setRecEndHour] = useState('16:00');
  const [recHorizonDays, setRecHorizonDays] = useState(7);

  const loadSlots = useCallback(async () => {
    setSlotsLoading(true);
    setSlotsError('');
    try {
      const items = await getAvailability(listing.id);
      setExistingSlots(items);
    } catch (cause) {
      setSlotsError(errorText(cause));
    } finally {
      setSlotsLoading(false);
    }
  }, [listing.id]);

  useEffect(() => {
    void loadSlots();
  }, [loadSlots]);

  function parseWibLocalToIso(localValue: string): string {
    const parsed = new Date(`${localValue}:00+07:00`);
    if (!Number.isFinite(parsed.getTime())) throw new Error('Waktu WIB tidak valid.');
    return parsed.toISOString();
  }

  function queueDraftSlot() {
    if (!draftDateTime) return;
    setError('');
    try {
      const iso = parseWibLocalToIso(draftDateTime);
      setQueuedIsoSlots((current) => (current.includes(iso) ? current : [...current, iso].slice(0, 40)));
      const nextDate = new Date(new Date(iso).getTime() + listing.durationMinutes * 60_000);
      const wibMs = nextDate.getTime() + 7 * 60 * 60_000;
      setDraftDateTime(new Date(wibMs).toISOString().slice(0, 16));
    } catch (cause) {
      setError(errorText(cause));
    }
  }

  function generateRecurringQueue() {
    setError('');
    const [startH = 9, startM = 0] = recStartHour.split(':').map(Number);
    const [endH = 16, endM = 0] = recEndHour.split(':').map(Number);
    const startMinutes = startH * 60 + startM;
    const endMinutes = endH * 60 + endM;
    if (endMinutes <= startMinutes) {
      setError('Jam selesai harus lebih besar dari jam mulai.');
      return;
    }
    const generated: string[] = [];
    const nowMs = Date.now();
    const wibTodayStart = new Date(nowMs + 7 * 60 * 60_000);
    const baseYear = wibTodayStart.getUTCFullYear();
    const baseMonth = wibTodayStart.getUTCMonth();
    const baseDate = wibTodayStart.getUTCDate();

    for (let offset = 1; offset <= recHorizonDays && generated.length < 40; offset += 1) {
      const dayUtc = new Date(Date.UTC(baseYear, baseMonth, baseDate + offset, 0, 0, 0));
      if (!recDays.includes(dayUtc.getUTCDay())) continue;
      for (let mins = startMinutes; mins + listing.durationMinutes <= endMinutes && generated.length < 40; mins += listing.durationMinutes) {
        const hh = String(Math.floor(mins / 60)).padStart(2, '0');
        const mm = String(mins % 60).padStart(2, '0');
        const dateStr = dayUtc.toISOString().slice(0, 10);
        const iso = new Date(`${dateStr}T${hh}:${mm}:00+07:00`).toISOString();
        if (new Date(iso).getTime() > nowMs) generated.push(iso);
      }
    }
    if (generated.length === 0) {
      setError('Tidak ada slot yang cocok dengan pilihan hari dan jam.');
      return;
    }
    setQueuedIsoSlots((current) => Array.from(new Set([...current, ...generated])).slice(0, 40));
    setNotice(`${generated.length} slot dimasukkan ke antrean (maksimal 40 per pengiriman).`);
  }

  async function submitSlots(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    const payload = [...queuedIsoSlots];
    if (payload.length === 0 && draftDateTime) {
      try { payload.push(parseWibLocalToIso(draftDateTime)); }
      catch (cause) { setError(errorText(cause)); return; }
    }
    if (payload.length === 0) {
      setError('Pilih minimal satu waktu mulai WIB.');
      return;
    }
    setBusy(true);
    try {
      const created = await addTenantAvailability(tenantId, listing.id, payload);
      setQueuedIsoSlots([]);
      setDraftDateTime('');
      setNotice(`${created.length} slot ketersediaan berhasil ditambahkan.`);
      await loadSlots();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  async function removeExistingSlot(slotId: string) {
    setDeletingSlotId(slotId);
    setError('');
    setNotice('');
    try {
      await deleteTenantAvailability(tenantId, listing.id, slotId);
      setExistingSlots((items) => items.filter((s) => s.id !== slotId));
      setNotice('Slot kosong dihapus.');
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setDeletingSlotId('');
    }
  }

  async function handleSaveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const updated = await updateTenantListing(tenantId, listing.id, {
        name: String(form.get('name') ?? ''),
        category: String(form.get('category') ?? ''),
        area: String(form.get('area') ?? ''),
        description: String(form.get('description') ?? ''),
        durationMinutes: Number(form.get('durationMinutes')),
        priceIdr: Number(form.get('priceIdr'))
      });
      onUpdated(updated);
      setEditing(false);
      setNotice('Perubahan layanan disimpan.');
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  async function changeListingStatus(nextStatus: ListingStatus) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const updated = await updateTenantListing(tenantId, listing.id, { status: nextStatus });
      onUpdated(updated);
      setNotice(`Status layanan diperbarui menjadi ${nextStatus}.`);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  const currentStatus = listing.status ?? 'active';

  return (
    <article className="tenant-listing-card">
      <div className="tenant-listing-top">
        <div>
          <div className="button-row spacer-bottom-12">
            <StatusBadge status={currentStatus} />
            <span className="eyebrow">{listing.category} · {listing.area}, {listing.city}</span>
          </div>
          <h4>{listing.name}</h4>
          <p className="tenant-listing-meta mono">
            {listing.durationMinutes} menit · {formatIdr(listing.priceIdr)}
          </p>
        </div>
        <div className="button-row">
          {isOwner && (
            <>
              <Button variant="secondary" onClick={() => setEditing((v) => !v)}>
                <EditIcon size={15} />
                <span>{editing ? 'Batal edit' : 'Edit'}</span>
              </Button>
              {currentStatus === 'active' ? (
                <Button variant="ghost" disabled={busy} onClick={() => void changeListingStatus('paused')}>Jeda</Button>
              ) : (
                <Button variant="secondary" disabled={busy} onClick={() => void changeListingStatus('active')}>Aktifkan</Button>
              )}
              {currentStatus !== 'archived' && (
                <Button variant="danger" disabled={busy} onClick={() => void changeListingStatus('archived')}>Arsipkan</Button>
              )}
            </>
          )}
          <Button variant="ghost" onClick={() => void loadSlots()} disabled={slotsLoading}>
            <RefreshIcon size={15} />
            <span>Muat ulang</span>
          </Button>
        </div>
      </div>

      {editing && isOwner && (
        <form className="surface-card" onSubmit={(event) => void handleSaveEdit(event)}>
          <h4>Ubah detail layanan</h4>
          <div className="form-grid-2">
            <InputField name="name" label="Nama layanan" defaultValue={listing.name} required minLength={2} maxLength={120} />
            <InputField name="category" label="Kategori" defaultValue={listing.category} required minLength={2} maxLength={80} />
            <InputField name="area" label="Area" defaultValue={listing.area} required minLength={2} maxLength={100} />
            <InputField name="durationMinutes" label="Durasi (menit)" type="number" defaultValue={listing.durationMinutes} required min={10} max={480} step={5} />
            <InputField name="priceIdr" label="Harga (IDR)" type="number" defaultValue={listing.priceIdr} required min={1} step={1000} />
            <TextareaField className="form-span-full" name="description" label="Deskripsi" defaultValue={listing.description} required minLength={20} maxLength={2000} />
          </div>
          <div className="button-row">
            <Button variant="primary" type="submit" loading={busy}>Simpan perubahan</Button>
            <Button variant="ghost" onClick={() => setEditing(false)}>Batal</Button>
          </div>
        </form>
      )}

      <div>
        <p className="field-label inline-icon-label spacer-bottom-12">
          <CalendarIcon size={14} />
          <span>Slot aktif mendatang ({slotsLoading ? '…' : existingSlots.length})</span>
        </p>
        {slotsLoading && <p className="field-hint" role="status">Memuat slot yang sudah terbit…</p>}
        {!slotsLoading && slotsError && <p className="field-error" role="alert">{slotsError}</p>}
        {!slotsLoading && !slotsError && existingSlots.length === 0 && (
          <p className="field-hint">Belum ada slot aktif untuk layanan ini dalam 14 hari ke depan.</p>
        )}
        {!slotsLoading && !slotsError && existingSlots.length > 0 && (
          <div className="queued-slots" aria-label="Daftar slot aktif">
            {existingSlots.slice(0, 16).map((slot) => (
              <span className="slot-pill" key={slot.id}>
                <span>{formatWibDateTime(slot.startAt)}</span>
                <button
                  type="button"
                  disabled={deletingSlotId === slot.id}
                  aria-label={`Hapus slot ${formatWibDateTime(slot.startAt)}`}
                  onClick={() => void removeExistingSlot(slot.id)}
                >
                  <TrashIcon size={14} />
                </button>
              </span>
            ))}
            {existingSlots.length > 16 && (
              <span className="field-hint">+{existingSlots.length - 16} slot lainnya</span>
            )}
          </div>
        )}
      </div>

      {currentStatus === 'active' && (
        <form className="form-stack" onSubmit={(event) => void submitSlots(event)}>
          <div className="button-row">
            <Button variant="ghost" onClick={() => setShowRecurring((v) => !v)}>
              <CalendarIcon size={15} />
              <span>{showRecurring ? 'Tutup generator mingguan' : 'Generator jadwal mingguan'}</span>
            </Button>
          </div>

          {showRecurring && (
            <div className="recurring-box">
              <p className="field-label">Pilih hari dan rentang jam WIB</p>
              <div className="category-chips" role="group" aria-label="Hari operasional">
                {WEEKDAYS.map((wd) => {
                  const active = recDays.includes(wd.day);
                  return (
                    <button
                      key={wd.day}
                      type="button"
                      className="chip"
                      aria-pressed={active}
                      onClick={() => setRecDays((prev) => (active ? prev.filter((d) => d !== wd.day) : [...prev, wd.day]))}
                    >
                      {wd.label}
                    </button>
                  );
                })}
              </div>
              <div className="form-grid-3">
                <InputField label="Jam mulai WIB" type="time" value={recStartHour} onChange={(e) => setRecStartHour(e.target.value)} />
                <InputField label="Jam selesai WIB" type="time" value={recEndHour} onChange={(e) => setRecEndHour(e.target.value)} />
                <InputField label="Jumlah hari ke depan" type="number" min={1} max={30} value={recHorizonDays} onChange={(e) => setRecHorizonDays(Number(e.target.value) || 7)} />
              </div>
              <div>
                <Button variant="secondary" onClick={generateRecurringQueue}>
                  <PlusIcon size={15} />
                  <span>Buat pratinjau antrean slot</span>
                </Button>
              </div>
            </div>
          )}

          <div className="schedule-builder">
            <InputField
              label="Tambah jadwal mulai manual (WIB, maksimal 40 slot sekaligus)"
              type="datetime-local"
              step={60}
              value={draftDateTime}
              onChange={(event) => setDraftDateTime(event.target.value)}
            />
            <Button variant="secondary" disabled={!draftDateTime || queuedIsoSlots.length >= 40} onClick={queueDraftSlot}>
              <PlusIcon size={16} />
              <span>Antrekan</span>
            </Button>
            <Button variant="primary" type="submit" loading={busy} disabled={!draftDateTime && queuedIsoSlots.length === 0}>
              {busy ? 'Menyimpan…' : queuedIsoSlots.length > 1 ? `Simpan ${queuedIsoSlots.length} slot` : 'Simpan slot'}
            </Button>
          </div>

          {queuedIsoSlots.length > 0 && (
            <div className="queued-slots" aria-label="Antrean slot baru">
              {queuedIsoSlots.map((iso) => (
                <span className="slot-pill" key={iso}>
                  <span>{formatWibDateTime(iso)}</span>
                  <button
                    type="button"
                    aria-label={`Hapus slot ${formatWibDateTime(iso)}`}
                    onClick={() => setQueuedIsoSlots((items) => items.filter((item) => item !== iso))}
                  >
                    <CloseIcon size={14} />
                  </button>
                </span>
              ))}
            </div>
          )}
        </form>
      )}

      {error && (
        <div className="notice notice--danger" role="alert">
          <div className="notice-header">
            <AlertTriangleIcon size={15} />
            <span>Gagal memproses perubahan</span>
          </div>
          <p>{error}</p>
        </div>
      )}
      {notice && (
        <div className="notice notice--success" role="status">
          <div className="notice-header">
            <CheckCircleIcon size={15} />
            <span>Berhasil</span>
          </div>
          <p>{notice}</p>
        </div>
      )}
    </article>
  );
}

export function TenantServices({ tenantId, isOwner }: { tenantId: string; isOwner: boolean }) {
  const [listings, setListings] = useState<TenantListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const loadListings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const items = await getTenantListings(tenantId);
      setListings(items);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    void loadListings();
  }, [loadListings]);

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
      setNotice('Layanan baru berhasil diterbitkan ke katalog aktif.');
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="form-stack" aria-labelledby="tenant-services-heading">
      <div>
        <p className="eyebrow">Katalog & ketersediaan</p>
        <h2 id="tenant-services-heading">Layanan dan jadwal</h2>
      </div>

      {isOwner && (
        <form className="surface-card" onSubmit={(event) => void submitListing(event)}>
          <h3>Terbitkan layanan baru</h3>
          <div className="form-grid-2">
            <InputField name="name" label="Nama layanan" required minLength={2} maxLength={120} />
            <InputField name="category" label="Kategori" required minLength={2} maxLength={80} placeholder="Contoh: Rambut, Kesehatan" />
            <InputField name="city" label="Kota" required minLength={2} maxLength={100} defaultValue="Jakarta" />
            <InputField name="area" label="Area" required minLength={2} maxLength={100} placeholder="Contoh: Tebet, Kemang" />
            <InputField name="durationMinutes" label="Durasi (menit)" required type="number" min={10} max={480} step={5} defaultValue={45} />
            <InputField name="priceIdr" label="Harga (IDR)" required type="number" min={1} step={1000} hint="Pastikan melampaui komisi platform IDR 10.000 dan biaya channel Xendit." />
            <TextareaField className="form-span-full" name="description" label="Deskripsi layanan" required minLength={20} maxLength={2000} />
          </div>
          <div>
            <Button type="submit" variant="primary" loading={busy}>
              {busy ? 'Menyimpan layanan…' : 'Terbitkan layanan'}
            </Button>
          </div>
          {notice && <div className="notice notice--success" role="status"><p>{notice}</p></div>}
          {error && <div className="notice notice--danger" role="alert"><p>{error}</p></div>}
        </form>
      )}

      {loading && <CardSkeleton lines={3} label="Memuat daftar layanan usaha" />}

      {!loading && listings.length === 0 && (
        <div className="state-card" role="status">
          <h3>Belum ada layanan terbit</h3>
          <p>Terbitkan minimal satu layanan dan tambahkan slot waktu WIB agar pelanggan dapat memesan.</p>
        </div>
      )}

      {!loading && listings.length > 0 && (
        <div className="form-stack">
          {listings.map((listing) => (
            <ListingScheduleCard
              key={listing.id}
              tenantId={tenantId}
              listing={listing}
              isOwner={isOwner}
              onUpdated={(updated) => setListings((prev) => prev.map((item) => (item.id === updated.id ? updated : item)))}
            />
          ))}
        </div>
      )}
    </section>
  );
}
