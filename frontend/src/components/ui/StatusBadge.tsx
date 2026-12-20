import { AlertTriangleIcon, CheckCircleIcon, ClockIcon } from './Icons';
import { getStatusMeta, type StatusTone } from '../../utils/format';

type StatusBadgeProps = {
  status: string;
  label?: string;
  tone?: StatusTone;
};

export function StatusBadge({ status, label, tone }: StatusBadgeProps) {
  const meta = getStatusMeta(status);
  const resolvedLabel = label ?? meta.label;
  const resolvedTone = tone ?? meta.tone;

  return (
    <span className={`status-badge status-badge--${resolvedTone}`}>
      {resolvedTone === 'success' && <CheckCircleIcon size={13} />}
      {resolvedTone === 'warning' && <ClockIcon size={13} />}
      {resolvedTone === 'danger' && <AlertTriangleIcon size={13} />}
      <span>{resolvedLabel}</span>
    </span>
  );
}
