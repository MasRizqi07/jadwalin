import { useCallback, useEffect, useState } from 'react';
import { getTenantLedger } from '../../api';
import type { TenantLedger as TenantLedgerData } from '../../types';
import { errorText, formatIdr } from '../../utils/format';
import { Button } from '../ui/Button';
import { RefreshIcon } from '../ui/Icons';
import { CardSkeleton } from '../ui/Skeleton';

export function TenantLedger({ tenantId }: { tenantId: string }) {
  const [ledger, setLedger] = useState<TenantLedgerData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadLedger = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setLedger(await getTenantLedger(tenantId));
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    void loadLedger();
  }, [loadLedger]);

  return (
    <section className="form-stack" aria-labelledby="ledger-heading">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Ringkasan transaksi terverifikasi</p>
          <h2 id="ledger-heading">Keuangan & split Xendit</h2>
        </div>
        <Button variant="ghost" disabled={loading} onClick={() => void loadLedger()}>
          <RefreshIcon size={16} />
          <span>Muat ulang</span>
        </Button>
      </div>

      {loading && <CardSkeleton lines={3} label="Memuat ringkasan keuangan usaha" />}
      {error && <div className="notice notice--danger" role="alert"><p>{error}</p></div>}

      {!loading && ledger && (
        <>
          <div className="summary-strip" aria-label="Ringkasan nominal pembayaran">
            <div className="summary-tile">
              <span className="summary-tile-label">Total dibayar ({ledger.paidBookingsCount} booking)</span>
              <span className="summary-tile-value">{formatIdr(ledger.grossRevenueIdr)}</span>
            </div>
            <div className="summary-tile">
              <span className="summary-tile-label">Komisi platform (IDR 10.000/booking)</span>
              <span className="summary-tile-value">{formatIdr(ledger.platformCommissionIdr)}</span>
            </div>
            <div className="summary-tile">
              <span className="summary-tile-label">Estimasi bersih sebelum biaya Xendit</span>
              <span className="summary-tile-value">{formatIdr(ledger.netMerchantBeforeFeesIdr)}</span>
            </div>
          </div>

          <div className="surface-card">
            <h3>Status split & refund</h3>
            <dl className="facts-grid">
              <div className="fact-item">
                <dt>Split berhasil</dt>
                <dd className="mono">{ledger.splitCompletedCount}</dd>
              </div>
              <div className="fact-item">
                <dt>Split perlu rekonsiliasi</dt>
                <dd className="mono">{ledger.splitFailedCount}</dd>
              </div>
              <div className="fact-item">
                <dt>Refund selesai</dt>
                <dd className="mono">{ledger.refundedCount}</dd>
              </div>
            </dl>
            <p className="booking-disclaimer">
              Angka di atas dihitung langsung dari catatan `payment_attempts` yang terverifikasi webhook. Biaya pemrosesan channel Xendit dipotong langsung pada akun merchant XenPlatform Anda sesuai jadwal biaya channel aktif.
            </p>
          </div>
        </>
      )}
    </section>
  );
}
