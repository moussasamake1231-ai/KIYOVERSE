/** Small formatting helpers used across the UI. */
export function fmtNum(n: number | undefined | null): string {
  const v = Number(n) || 0;
  if (v >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}B`;
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (v >= 10_000) return `${(v / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return v.toLocaleString('en-US');
}

export function fmtDate(ts: number | string | undefined | null): string {
  if (!ts) return '—';
  const d = new Date(Number(ts));
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

export function fmtDateTime(ts: number | string | undefined | null): string {
  if (!ts) return '—';
  const d = new Date(Number(ts));
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function timeAgo(ts: number | string | undefined | null): string {
  if (!ts) return '—';
  const diff = Date.now() - Number(ts);
  if (diff < 60_000) return 'just now';
  const mins = Math.floor(diff / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return fmtDate(ts);
}

export function fmtClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

export const ENGINE_LABEL: Record<string, string> = {
  'kiyo-2d': 'KIYO 2D',
  'kiyo-3d': 'KIYO 3D',
  galatrix: 'Galatrix (external)',
};

export const STATUS_LABEL: Record<string, string> = {
  published: 'Published',
  draft: 'Draft',
  removed: 'Removed',
  active: 'Active',
  suspended: 'Suspended',
  pending: 'Pending',
  accepted: 'Accepted',
};
