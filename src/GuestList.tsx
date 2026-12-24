import { useCallback, useEffect, useMemo, useState } from 'react';
import { downloadPassQrPng } from './qrDownload';

interface GuestListProps {
  onOpenScanner: () => void;
}

export interface GuestRow {
  id: string;
  name: string;
  number: string;
  passNo: string;
  type: 'COUPLE' | 'STAG';
  entry: boolean;
  whatsappSent: boolean;
  createdAt: string;
}

type StatusFilter = 'ALL' | 'ENTERED' | 'PENDING';
type TypeFilter = 'ALL' | 'COUPLE' | 'STAG';

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function GuestList({ onOpenScanner }: GuestListProps) {
  const [guests, setGuests] = useState<GuestRow[]>([]);
  const [totalEntries, setTotalEntries] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('ALL');
  const [copiedLink, setCopiedLink] = useState(false);

  async function handleCopyScannerLink() {
    const scannerUrl = `${window.location.origin}/scan`;
    try {
      await navigator.clipboard.writeText(scannerUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      window.prompt('Copy scanner link:', scannerUrl);
    }
  }

  const fetchGuests = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/guests', { cache: 'no-store' });
      const payload = (await response.json().catch(() => null)) as
        | { guests?: GuestRow[]; totalEntries?: number; error?: string }
        | null;

      if (!response.ok) {
        throw new Error(payload?.error || `Failed to load guest list (HTTP ${response.status}).`);
      }

      setGuests(Array.isArray(payload?.guests) ? payload.guests : []);
      if (typeof payload?.totalEntries === 'number') {
        setTotalEntries(payload.totalEntries);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not load guest list. Make sure the database API is connected.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchGuests();
  }, [fetchGuests]);

  const stats = useMemo(() => {
    const total = guests.length;
    const entered = guests.filter((g) => g.entry).length;
    const couples = guests.filter((g) => g.type === 'COUPLE').length;
    const stags = guests.filter((g) => g.type === 'STAG').length;
    return { total, entered, pending: total - entered, couples, stags };
  }, [guests]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return guests.filter((guest) => {
      if (statusFilter === 'ENTERED' && !guest.entry) return false;
      if (statusFilter === 'PENDING' && guest.entry) return false;
      if (typeFilter !== 'ALL' && guest.type !== typeFilter) return false;
      if (!q) return true;
      return (
        guest.name.toLowerCase().includes(q) ||
        guest.passNo.toLowerCase().includes(q) ||
        guest.number.toLowerCase().includes(q)
      );
    });
  }, [guests, query, statusFilter, typeFilter]);

  return (
    <section className="card card-wide" aria-label="Guest List">
      <div className="list-header">
        <div>
          <p className="eyebrow">Entry Pass</p>
          <h1>Guest List</h1>
        </div>
        <div className="list-header-actions">
          <button
            type="button"
            className="secondary-btn"
            style={{ marginTop: 0 }}
            onClick={() => void handleCopyScannerLink()}
          >
            {copiedLink ? 'Link Copied!' : 'Copy Scanner Link'}
          </button>
          <button type="button" className="scanner-toggle-btn" onClick={onOpenScanner}>
            Open Scanner
          </button>
          <button
            type="button"
            className="secondary-btn"
            onClick={() => void fetchGuests()}
            disabled={loading}
          >
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </div>

      <div className="stats-grid" aria-label="Guest summary">
        <div className="stat-box">
          <span className="stat-value">{stats.total}</span>
          <span className="stat-label">Total</span>
        </div>
        <div className="stat-box">
          <span className="stat-value">{totalEntries}</span>
          <span className="stat-label">Checked in</span>
        </div>
        <div className="stat-box">
          <span className="stat-value">{stats.pending}</span>
          <span className="stat-label">Pending</span>
        </div>
        <div className="stat-box">
          <span className="stat-value">{stats.couples}</span>
          <span className="stat-label">Couple</span>
        </div>
        <div className="stat-box">
          <span className="stat-value">{stats.stags}</span>
          <span className="stat-label">Stag</span>
        </div>
      </div>

      <div className="controls">
        <input
          type="search"
          className="search-input"
          placeholder="Search name, pass no, or phone…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search guests"
        />

        <div className="filter-row">
          <div className="chip-group" role="group" aria-label="Entry status filter">
            {(['ALL', 'ENTERED', 'PENDING'] as StatusFilter[]).map((status) => (
              <button
                key={status}
                type="button"
                className={`chip ${statusFilter === status ? 'active' : ''}`}
                onClick={() => setStatusFilter(status)}
              >
                {status === 'ALL' ? 'All' : status === 'ENTERED' ? 'Checked in' : 'Pending'}
              </button>
            ))}
          </div>

          <div className="chip-group" role="group" aria-label="Pass type filter">
            {(['ALL', 'COUPLE', 'STAG'] as TypeFilter[]).map((t) => (
              <button
                key={t}
                type="button"
                className={`chip ${typeFilter === t ? 'active' : ''}`}
                onClick={() => setTypeFilter(t)}
              >
                {t === 'ALL' ? 'All types' : t}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error && (
        <div className="alert alert-error" role="alert" style={{ marginTop: 12 }}>
          <p className="alert-title" style={{ marginBottom: 4 }}>
            Could not load guests
          </p>
          <div>{error}</div>
        </div>
      )}

      <div className="table-wrap">
        <table className="guest-table">
          <thead>
            <tr>
              <th>Pass No</th>
              <th>Name</th>
              <th>WhatsApp</th>
              <th>Type</th>
              <th>WhatsApp</th>
              <th>Entry</th>
              <th>Issued</th>
              <th>QR</th>
            </tr>
          </thead>
          <tbody>
            {loading && guests.length === 0 ? (
              <tr>
                <td colSpan={8} className="table-empty">
                  Loading guest list…
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="table-empty">
                  {guests.length === 0
                    ? 'No issued tickets yet.'
                    : 'No guests match your search or filters.'}
                </td>
              </tr>
            ) : (
              filtered.map((guest) => (
                <tr key={guest.id}>
                  <td className="mono">{guest.passNo}</td>
                  <td className="guest-name">{guest.name}</td>
                  <td className="mono">{guest.number}</td>
                  <td>
                    <span className="badge badge-neutral">{guest.type}</span>
                  </td>
                  <td>
                    <span
                      className={`badge ${guest.whatsappSent ? 'badge-success' : 'badge-failed'}`}
                    >
                      {guest.whatsappSent ? 'Sent' : 'Failed'}
                    </span>
                  </td>
                  <td>
                    <span className={`badge ${guest.entry ? 'badge-success' : 'badge-pending'}`}>
                      {guest.entry ? 'Checked in' : 'Pending'}
                    </span>
                  </td>
                  <td className="muted-cell">{formatDate(guest.createdAt)}</td>
                  <td>
                    <button
                      type="button"
                      className="table-dl-btn"
                      onClick={() => void downloadPassQrPng(guest.passNo)}
                      aria-label={`Download QR for ${guest.passNo}`}
                    >
                      Download QR
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
