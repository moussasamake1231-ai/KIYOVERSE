/** KIYOVERSE reusable UI primitives. */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { Link } from 'react-router-dom';
import { ENGINE_LABEL } from '../lib/format';

/* ------------------------------- Feedback ------------------------------- */

export function Spinner() {
  return <span className="spinner" aria-label="Loading" />;
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="loading-block">
      <Spinner />
      <span>{label}</span>
    </div>
  );
}

export function Empty({ icon = '🎮', title, children }: { icon?: string; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <div className="big">{icon}</div>
      <div style={{ fontWeight: 700, marginBottom: 6 }}>{title}</div>
      {children ? <div className="small muted">{children}</div> : null}
    </div>
  );
}

type ToastKind = 'ok' | 'err' | 'info';
const ToastCtx = createContext<{ push: (message: string, kind?: ToastKind) => void } | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Array<{ id: number; message: string; kind: ToastKind }>>([]);
  const seq = useRef(0);
  const push = useCallback((message: string, kind: ToastKind = 'info') => {
    const id = ++seq.current;
    setItems((prev) => [...prev.slice(-3), { id, message, kind }]);
    window.setTimeout(() => setItems((prev) => prev.filter((t) => t.id !== id)), 3600);
  }, []);
  const value = useMemo(() => ({ push }), [push]);
  return (
    <ToastCtx.Provider value={value}>
      {children}
      <div className="toast-wrap" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast ${t.kind === 'ok' ? 'ok' : t.kind === 'err' ? 'err' : ''}`}>
            {t.message}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastCtx);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx.push;
}

/* ------------------------------- Surfaces ------------------------------- */

export function Modal({
  title,
  onClose,
  children,
  width,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  width?: number;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ position: 'relative', ...(width ? { width: `min(${width}px, 100%)` } : {}) }}>
        <button className="modal-close" onClick={onClose} aria-label="Close">
          ✕
        </button>
        <h3>{title}</h3>
        <div style={{ marginTop: 14 }}>{children}</div>
      </div>
    </div>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="field">
      <label>{label}</label>
      {children}
      {hint ? <span className="hint">{hint}</span> : null}
    </div>
  );
}

export function Tabs({
  tabs,
  active,
  onChange,
}: {
  tabs: Array<{ id: string; label: string; badge?: number }>;
  active: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={active === t.id}
          className={`tab ${active === t.id ? 'active' : ''}`}
          onClick={() => onChange(t.id)}
        >
          {t.label}
          {t.badge ? <span className="badge" style={{ marginLeft: 6 }}>{t.badge}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function StatCard({ label, value, icon }: { label: string; value: ReactNode; icon?: string }) {
  return (
    <div className="card tight">
      <div className="small muted row" style={{ gap: 6 }}>
        {icon ? <span>{icon}</span> : null}
        {label}
      </div>
      <div style={{ fontSize: 24, fontWeight: 800, marginTop: 4, letterSpacing: '-0.02em' }}>{value}</div>
    </div>
  );
}

/* ------------------------------- Avatars / covers ------------------------------- */

export function Avatar({
  name,
  avatar,
  accent,
  size = 'sm',
}: {
  name?: string;
  avatar?: string;
  accent?: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const bg = accent || '#6d5cff';
  const style: CSSProperties = { background: `linear-gradient(140deg, ${bg}, #0d1332)` };
  return (
    <span className={`avatar ${size}`} style={style} title={name}>
      {avatar || '🙂'}
    </span>
  );
}

export interface CoverInfo {
  c1?: string;
  c2?: string;
  emoji?: string;
  pattern?: string;
}

export function Cover({
  cover,
  className = '',
  tag,
  style,
}: {
  cover?: CoverInfo;
  className?: string;
  tag?: ReactNode;
  style?: CSSProperties;
}) {
  const cov = cover || {};
  const c1 = cov.c1 || '#6d5cff';
  const c2 = cov.c2 || '#5ef2ff';
  const pattern = ['orbs', 'waves', 'grid', 'sunset'].includes(cov.pattern || '') ? cov.pattern : 'orbs';
  return (
    <div
      className={`cover pat-${pattern} ${className}`}
      style={{ background: `linear-gradient(140deg, ${c1}, ${c2})`, ...style }}
    >
      <span className="emoji">{cov.emoji || '🎮'}</span>
      {tag ? <div className="cov-tag">{tag}</div> : null}
    </div>
  );
}

/* ------------------------------- Game card ------------------------------- */

export interface GameCardData {
  id: string;
  slug: string;
  title: string;
  description?: string;
  category?: string;
  engine?: string;
  mode?: string;
  status?: string;
  cover?: CoverInfo;
  plays?: number;
  likes?: number;
  featured?: boolean;
  versionCount?: number;
  currentVersion?: string | null;
  multiplayer?: boolean;
  owner?: { username?: string; displayName?: string; avatar?: string; accent?: string };
  updatedAt?: number;
  publishedAt?: number | null;
}

export function GameCard({ game, footer }: { game: GameCardData; footer?: ReactNode }) {
  const ownerName = game.owner?.displayName || game.owner?.username || 'Creator';
  return (
    <Link to={`/games/${game.slug}`} className="game-card">
      <Cover cover={game.cover} tag={<span className="badge accent">{ENGINE_LABEL[game.engine || ''] || 'Game'}</span>} />
      <div className="gc-title">{game.title}</div>
      <div className="gc-desc">{game.description || 'A KIYOVERSE game.'}</div>
      <div className="gc-meta">
        <span>▶ {(game.plays || 0).toLocaleString()}</span>
        <span>♥ {(game.likes || 0).toLocaleString()}</span>
        <span style={{ marginLeft: 'auto' }}>{ownerName}</span>
      </div>
      {footer}
    </Link>
  );
}

/* ------------------------------- misc ------------------------------- */

export function ErrorBox({ message }: { message: string }) {
  return <div className="form-error">{message}</div>;
}

export function Notice({ children, warn }: { children: ReactNode; warn?: boolean }) {
  return <div className={`notice ${warn ? 'warn' : ''}`}>{children}</div>;
}
