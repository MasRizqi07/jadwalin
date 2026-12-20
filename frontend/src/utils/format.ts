export type StatusTone = 'success' | 'warning' | 'danger' | 'neutral';

export function formatIdr(value: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0
  }).format(value);
}

export function formatWibDateTime(iso: string): string {
  return `${new Date(iso).toLocaleString('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Jakarta'
  })} WIB`;
}

export function formatWibDayHeading(iso: string): string {
  return new Date(iso).toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'Asia/Jakarta'
  });
}

export function formatWibTimeOnly(iso: string): string {
  return new Date(iso).toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Jakarta'
  });
}

export function formatCountdown(remainingMs: number): string {
  const safeSeconds = Math.max(0, Math.floor(remainingMs / 1000));
  const minutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'Terjadi kesalahan. Silakan coba kembali.';
}

const STATUS_MAP: Record<string, { label: string; tone: StatusTone }> = {
  held: { label: 'Waktu ditahan', tone: 'warning' },
  pending: { label: 'Menunggu konfirmasi', tone: 'warning' },
  pending_payment: { label: 'Menunggu pembayaran', tone: 'warning' },
  pending_review: { label: 'Menunggu review admin', tone: 'warning' },
  pending_manual_reconciliation: { label: 'Menunggu rekonsiliasi manual', tone: 'warning' },
  manual_review_required: { label: 'Perlu tinjauan manual', tone: 'warning' },
  confirmed: { label: 'Terkonfirmasi', tone: 'success' },
  completed: { label: 'Selesai', tone: 'success' },
  no_show: { label: 'Tidak hadir', tone: 'danger' },
  paid: { label: 'Lunas terverifikasi', tone: 'success' },
  approved: { label: 'Disetujui', tone: 'success' },
  active: { label: 'Aktif', tone: 'success' },
  paused: { label: 'Dijeda', tone: 'warning' },
  archived: { label: 'Diarsipkan', tone: 'neutral' },
  suspended: { label: 'Ditangguhkan', tone: 'danger' },
  delivered: { label: 'Terkirim', tone: 'success' },
  published: { label: 'Dalam antrean', tone: 'warning' },
  stuck: { label: 'Gagal / macet', tone: 'danger' },
  resolved: { label: 'Terselesaikan', tone: 'success' },
  refund_requested: { label: 'Refund diajukan', tone: 'warning' },
  refunded: { label: 'Dana dikembalikan', tone: 'neutral' },
  cancelled: { label: 'Dibatalkan', tone: 'danger' },
  expired: { label: 'Kedaluwarsa', tone: 'neutral' },
  failed: { label: 'Gagal', tone: 'danger' },
  rejected: { label: 'Ditolak', tone: 'danger' },
  not_started: { label: 'Belum dimulai', tone: 'neutral' }
};

export function getStatusMeta(status: string): { label: string; tone: StatusTone } {
  return STATUS_MAP[status] ?? { label: status.replaceAll('_', ' '), tone: 'neutral' };
}
