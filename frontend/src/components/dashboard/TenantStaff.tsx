import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { addTenantStaff, getTenantStaff, removeTenantStaff } from '../../api';
import type { TenantStaffMember } from '../../types';
import { errorText } from '../../utils/format';
import { Button } from '../ui/Button';
import { InputField, SelectField } from '../ui/Field';
import { TrashIcon } from '../ui/Icons';
import { CardSkeleton } from '../ui/Skeleton';
import { StatusBadge } from '../ui/StatusBadge';

export function TenantStaff({ tenantId }: { tenantId: string }) {
  const [members, setMembers] = useState<TenantStaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [memberPrincipalId, setMemberPrincipalId] = useState('');
  const [role, setRole] = useState<'staff' | 'owner'>('staff');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadStaff = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setMembers(await getTenantStaff(tenantId));
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    void loadStaff();
  }, [loadStaff]);

  async function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const added = await addTenantStaff(tenantId, { memberPrincipalId: memberPrincipalId.trim(), role });
      setMembers((prev) => {
        const exists = prev.some((m) => m.principalId === added.principalId);
        return exists ? prev.map((m) => (m.principalId === added.principalId ? added : m)) : [...prev, added];
      });
      setMemberPrincipalId('');
      setNotice('Anggota tim berhasil ditambahkan atau diperbarui.');
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove(principalId: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await removeTenantStaff(tenantId, principalId);
      setMembers((prev) => prev.filter((m) => m.principalId !== principalId));
      setNotice('Akses anggota dihapus.');
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="form-stack" aria-labelledby="staff-heading">
      <div>
        <p className="eyebrow">Akses pemilik & staf</p>
        <h2 id="staff-heading">Tim usaha</h2>
        <p className="booking-panel-sub">
          Staf dapat melihat booking, melakukan check-in selesai/tidak hadir, dan mengelola slot jadwal. Hanya pemilik yang dapat mengubah harga layanan atau anggota tim.
        </p>
      </div>

      <form className="surface-card" onSubmit={(event) => void handleAdd(event)}>
        <h3>Tambah atau ubah peran anggota</h3>
        <div className="form-grid-2">
          <InputField
            label="Principal ID Entra External ID"
            required
            minLength={4}
            maxLength={200}
            placeholder="Contoh: entra-external-id:user-guid"
            value={memberPrincipalId}
            onChange={(event) => setMemberPrincipalId(event.target.value)}
          />
          <SelectField
            label="Peran"
            value={role}
            onChange={(event) => setRole(event.target.value as 'staff' | 'owner')}
          >
            <option value="staff">Staf operasional</option>
            <option value="owner">Pemilik usaha</option>
          </SelectField>
        </div>
        <div>
          <Button variant="primary" type="submit" loading={busy}>Simpan anggota</Button>
        </div>
        {notice && <div className="notice notice--success" role="status"><p>{notice}</p></div>}
        {error && <div className="notice notice--danger" role="alert"><p>{error}</p></div>}
      </form>

      {loading ? (
        <CardSkeleton lines={2} label="Memuat daftar anggota tim" />
      ) : (
        <div className="booking-list">
          {members.map((member) => (
            <article className="booking-item" key={member.principalId}>
              <div>
                <p className="mono">{member.principalId}</p>
              </div>
              <div className="button-row">
                <StatusBadge
                  status={member.role}
                  label={member.role === 'owner' ? 'Pemilik' : 'Staf'}
                  tone={member.role === 'owner' ? 'success' : 'neutral'}
                />
                <Button
                  variant="danger"
                  disabled={busy}
                  aria-label={`Hapus akses ${member.principalId}`}
                  onClick={() => void handleRemove(member.principalId)}
                >
                  <TrashIcon size={15} />
                  <span>Hapus</span>
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
