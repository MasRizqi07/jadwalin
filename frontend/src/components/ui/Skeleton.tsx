export function ListingSkeletonList({ count = 4 }: { count?: number }) {
  return (
    <div role="status" aria-live="polite" aria-label="Memuat daftar layanan">
      <span className="sr-only">Sedang memuat daftar layanan…</span>
      {Array.from({ length: count }).map((_, index) => (
        <div className="skeleton-row" key={index} aria-hidden="true">
          <div className="skeleton-stack">
            <span className="skeleton skeleton--kicker" />
            <span className="skeleton skeleton--title" />
            <span className="skeleton skeleton--body" />
          </div>
          <div className="skeleton-stack">
            <span className="skeleton skeleton--sm" />
            <span className="skeleton skeleton--xs" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function CardSkeleton({ lines = 3, label = 'Memuat data' }: { lines?: number; label?: string }) {
  return (
    <div className="surface-card" role="status" aria-live="polite" aria-label={label}>
      <span className="sr-only">{label}…</span>
      <div className="skeleton-stack" aria-hidden="true">
        {Array.from({ length: lines }).map((_, index) => {
          const modifier = index === 0 ? 'skeleton--card-head' : index === lines - 1 ? 'skeleton--card-short' : 'skeleton--card-line';
          return <span className={`skeleton ${modifier}`} key={index} />;
        })}
      </div>
    </div>
  );
}
