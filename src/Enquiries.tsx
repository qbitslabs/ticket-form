import { useCallback, useEffect, useMemo, useState } from 'react';

export interface EnquiryRow {
  id: string;
  name: string;
  number: string;
  email: string | null;
  type: 'COUPLE' | 'STAG' | null;
  quantity: number;
  message: string | null;
  status: string;
  createdAt: string;
}

type StatusFilter = 'ALL' | 'NEW' | 'CONTACTED' | 'CONVERTED';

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

interface EnquiriesProps {
  onOpenScanner: () => void;
}

export function Enquiries({ onOpenScanner }: EnquiriesProps) {
  const [enquiries, setEnquiries] = useState<EnquiryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const fetchEnquiries = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/enquiries', { cache: 'no-store' });
      const payload = (await response.json().catch(() => null)) as
        | { enquiries?: EnquiryRow[]; error?: string }
        | null;

      if (!response.ok) {
        throw new Error(payload?.error || `Failed to load enquiries (HTTP ${response.status}).`);
      }

      setEnquiries(Array.isArray(payload?.enquiries) ? payload.enquiries : []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not load enquiries. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchEnquiries();
  }, [fetchEnquiries]);

  async function handleStatusChange(id: string, nextStatus: string) {
    setUpdatingId(id);
    try {
      const response = await fetch('/api/enquiries', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status: nextStatus }),
      });
      if (!response.ok) {
        throw new Error(`Failed to update status (HTTP ${response.status}).`);
      }
      setEnquiries((prev) =>
        prev.map((row) => (row.id === id ? { ...row, status: nextStatus } : row))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update status.');
    } finally {
      setUpdatingId(null);
    }
  }

  const stats = useMemo(() => {
    const total = enquiries.length;
    const isNew = enquiries.filter((e) => e.status === 'NEW').length;
    const contacted = enquiries.filter((e) => e.status === 'CONTACTED').length;
    const converted = enquiries.filter((e) => e.status === 'CONVERTED').length;
    return { total, isNew, contacted, converted };
  }, [enquiries]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return enquiries.filter((row) => {
      if (statusFilter !== 'ALL' && row.status !== statusFilter) return false;
      if (!q) return true;
      return (
        row.name.toLowerCase().includes(q) ||
        row.number.toLowerCase().includes(q) ||
        (row.email ?? '').toLowerCase().includes(q) ||
        (row.message ?? '').toLowerCase().includes(q)
      );
    });
  }, [enquiries, query, statusFilter]);

  return (
    <section className="card card-wide" aria-label="Enquiries">
      <div className="list-header">
        <div>
          <p className="eyebrow">Leads</p>
          <h1>Enquiries</h1>
        </div>
        <div className="list-header-actions">
          <button
            type="button"
            className="scanner-toggle-btn"
            onClick={onOpenScanner}
          >
            Open Scanner
          </button>
          <button
            type="button"
            className="secondary-btn"
            style={{ marginTop: 0 }}
            onClick={() => void fetchEnquiries()}
            disabled={loading}
          >
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </div>

      <div className="stats-grid stats-grid-4" aria-label="Enquiry summary">
        <div className="stat-box">
          <span className="stat-value">{stats.total}</span>
          <span className="stat-label">Total</span>
        </div>
        <div className="stat-box">
          <span className="stat-value">{stats.isNew}</span>
          <span className="stat-label">New</span>
        </div>
        <div className="stat-box">
          <span className="stat-value">{stats.contacted}</span>
          <span className="stat-label">Contacted</span>
        </div>
        <div className="stat-box">
          <span className="stat-value">{stats.converted}</span>
          <span className="stat-label">Converted</span>
        </div>
      </div>

      <div className="controls">
        <input
          type="search"
          className="search-input"
          placeholder="Search name or phone…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search enquiries"
        />

        <div className="filter-row">
          <div className="chip-group" role="group" aria-label="Enquiry status filter">
            {(['ALL', 'NEW', 'CONTACTED', 'CONVERTED'] as StatusFilter[]).map((status) => (
              <button
                key={status}
                type="button"
                className={`chip ${statusFilter === status ? 'active' : ''}`}
                onClick={() => setStatusFilter(status)}
              >
                {status === 'ALL' ? 'All' : status}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error && (
        <div className="alert alert-error" role="alert" style={{ marginTop: 12 }}>
          <p className="alert-title" style={{ marginBottom: 4 }}>
            Could not load enquiries
          </p>
          <div>{error}</div>
        </div>
      )}

      <div className="table-wrap">
        <table className="guest-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>WhatsApp</th>
              <th>Type</th>
              <th>Qty</th>
              <th>Status</th>
              <th>Received</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {loading && enquiries.length === 0 ? (
              <tr>
                <td colSpan={7} className="table-empty">
                  Loading enquiries…
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="table-empty">
                  {enquiries.length === 0
                    ? 'No enquiries yet.'
                    : 'No enquiries match your search or filter.'}
                </td>
              </tr>
            ) : (
              filtered.map((row) => (
                <tr key={row.id}>
                  <td className="guest-name">{row.name}</td>
                  <td className="mono">{row.number}</td>
                  <td>
                    {row.type ? (
                      <span className="badge badge-neutral">{row.type}</span>
                    ) : (
                      <span className="muted-cell">—</span>
                    )}
                  </td>
                  <td>{row.quantity}</td>
                  <td>
                    <span
                      className={`badge ${
                        row.status === 'CONVERTED' || row.status === 'CONTACTED'
                          ? 'badge-success'
                          : 'badge-pending'
                      }`}
                    >
                      {row.status}
                    </span>
                  </td>
                  <td className="muted-cell">{formatDate(row.createdAt)}</td>
                  <td>
                    <button
                      type="button"
                      className="table-dl-btn"
                      disabled={updatingId === row.id || row.status === 'CONTACTED'}
                      onClick={() => void handleStatusChange(row.id, 'CONTACTED')}
                    >
                      {row.status === 'CONTACTED'
                        ? 'Contacted'
                        : updatingId === row.id
                          ? 'Saving…'
                          : 'Mark Contacted'}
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
