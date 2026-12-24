import { FormEvent, useEffect, useState } from 'react';
import { Enquiries } from './Enquiries';
import { GuestList } from './GuestList';
import { ScannerPage } from './ScannerPage';

type PageView = 'issue' | 'guests' | 'enquiries' | 'scan';

function readViewFromLocation(): PageView {
  const path = window.location.pathname;
  const hash = window.location.hash;
  if (path === '/scan' || hash === '#scan') return 'scan';
  if (path === '/enquiries' || hash === '#enquiries') return 'enquiries';
  if (path === '/guests' || hash === '#guests') return 'guests';
  return 'issue';
}

type PassType = 'COUPLE' | 'STAG';

interface TicketResult {
  passNo: string;
  name: string;
  number: string;
  type: PassType;
  qrPngBase64?: string;
  whatsappSent: boolean;
  message?: string;
  error?: string;
}

type UiState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; data: TicketResult }
  | { status: 'partial'; data: TicketResult }
  | { status: 'error'; message: string };

function normalizeWhatsAppNumber(raw: string): string | null {
  let digits = raw.replace(/\D/g, '');

  if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }

  if (digits.length === 10) {
    return `91${digits}`;
  }

  if (digits.length >= 8 && digits.length <= 15) {
    return digits;
  }

  return null;
}

function downloadPngBase64(base64: string, passNo: string) {
  const safeName = passNo.replace(/[^A-Za-z0-9_-]/g, '') || 'ticket';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: 'image/png' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${safeName}.png`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function App() {
  const [view, setView] = useState<PageView>(readViewFromLocation);

  useEffect(() => {
    const onPopState = () => setView(readViewFromLocation());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  const [name, setName] = useState('');
  const [number, setNumber] = useState('');
  const [type, setType] = useState<PassType>('COUPLE');
  const [ui, setUi] = useState<UiState>({ status: 'idle' });

  const isLoading = ui.status === 'loading';

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const trimmedName = name.trim();
    const normalizedNumber = normalizeWhatsAppNumber(number);

    if (!trimmedName) {
      setUi({ status: 'error', message: 'Please enter the guest name.' });
      return;
    }

    if (!normalizedNumber) {
      setUi({
        status: 'error',
        message: 'Enter a valid WhatsApp number (10-digit Indian number or full number with country code).',
      });
      return;
    }

    setUi({ status: 'loading' });

    try {
      const response = await fetch('/api/issue-ticket', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmedName,
          number: normalizedNumber,
          type,
        }),
      });

      const payload = (await response.json().catch(() => null)) as TicketResult | null;

      if (payload && payload.passNo) {
        if (payload.whatsappSent) {
          setUi({ status: 'success', data: payload });
          setName('');
          setNumber('');
        } else {
          setUi({ status: 'partial', data: payload });
        }
        return;
      }

      if (!response.ok) {
        setUi({
          status: 'error',
          message: payload?.error || 'Could not issue the ticket. Please try again.',
        });
        return;
      }

      setUi({ status: 'error', message: 'Unexpected server response.' });
    } catch {
      setUi({
        status: 'error',
        message: 'Network error. Please check your connection and try again.',
      });
    }
  }

  function handleReset() {
    setUi({ status: 'idle' });
    setName('');
    setNumber('');
  }

  function switchView(next: PageView) {
    setView(next);
    const nextPath =
      next === 'guests'
        ? '/guests'
        : next === 'enquiries'
          ? '/enquiries'
          : next === 'scan'
            ? '/scan'
            : '/';
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
  }

  const qrDataUrl =
    (ui.status === 'success' || ui.status === 'partial') && ui.data.qrPngBase64
      ? `data:image/png;base64,${ui.data.qrPngBase64}`
      : null;

  return (
    <main className="page page-stack">
      {view !== 'scan' && (
        <nav className="top-nav" aria-label="Main navigation">
          <button
            type="button"
            className={`nav-tab ${view === 'issue' ? 'active' : ''}`}
            onClick={() => switchView('issue')}
          >
            Issue Pass
          </button>
          <button
            type="button"
            className={`nav-tab ${view === 'guests' ? 'active' : ''}`}
            onClick={() => switchView('guests')}
          >
            Guest List
          </button>
          <button
            type="button"
            className={`nav-tab ${view === 'enquiries' ? 'active' : ''}`}
            onClick={() => switchView('enquiries')}
          >
            Enquiries
          </button>
        </nav>
      )}

      {view === 'guests' ? (
        <GuestList onOpenScanner={() => window.open('/scan', '_blank', 'noopener,noreferrer')} />
      ) : view === 'enquiries' ? (
        <Enquiries />
      ) : view === 'scan' ? (
        <ScannerPage />
      ) : (
      <section className="card" aria-label="Guest Ticket Form">
        <p className="eyebrow">Entry Pass</p>
        <h1>{ui.status === 'success' || ui.status === 'partial' ? 'Guest Pass' : 'Issue Guest Pass'}</h1>

        {ui.status !== 'success' && ui.status !== 'partial' && (
          <>
            <p className="subtitle">
              Creates one QR entry pass and sends it to the guest on WhatsApp.
            </p>

            <form onSubmit={handleSubmit} noValidate>
              <div className="field">
                <label htmlFor="guest-name">Guest Name</label>
                <input
                  id="guest-name"
                  name="name"
                  type="text"
                  placeholder="e.g. Aarav Sharma"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  disabled={isLoading}
                  autoComplete="name"
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="guest-number">WhatsApp Number</label>
                <input
                  id="guest-number"
                  name="number"
                  type="tel"
                  inputMode="tel"
                  placeholder="98XXXXXXXX or 9198XXXXXXXX"
                  value={number}
                  onChange={(e) => setNumber(e.target.value)}
                  disabled={isLoading}
                  autoComplete="tel"
                  required
                />
                <p className="hint">Country code optional — 91 (India) is added automatically for 10-digit numbers.</p>
              </div>

              <div className="field">
                <label id="pass-type-label">Pass Type</label>
                <div className="type-group" role="radiogroup" aria-labelledby="pass-type-label">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={type === 'COUPLE'}
                    className={`type-option ${type === 'COUPLE' ? 'active' : ''}`}
                    onClick={() => setType('COUPLE')}
                    disabled={isLoading}
                  >
                    <span className="type-title">COUPLE</span>
                    <span className="type-meta">Admits 2</span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={type === 'STAG'}
                    className={`type-option ${type === 'STAG' ? 'active' : ''}`}
                    onClick={() => setType('STAG')}
                    disabled={isLoading}
                  >
                    <span className="type-title">STAG</span>
                    <span className="type-meta">Admits 1</span>
                  </button>
                </div>
              </div>

              <button type="submit" className="submit-btn" disabled={isLoading}>
                {isLoading ? 'Generating and sending…' : 'Generate and send'}
              </button>
            </form>
          </>
        )}

        {ui.status === 'success' && (
          <div className="alert alert-success" role="status">
            <p className="alert-title">Ticket created and sent on WhatsApp</p>
            <dl className="details">
              <dt>Name</dt>
              <dd>{ui.data.name}</dd>
              <dt>Type</dt>
              <dd>{ui.data.type}</dd>
              <dt>Pass No</dt>
              <dd>{ui.data.passNo}</dd>
            </dl>
            {qrDataUrl && ui.data.qrPngBase64 && (
              <div className="qr-preview">
                <img src={qrDataUrl} alt={`QR code for ${ui.data.passNo}`} />
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => downloadPngBase64(ui.data.qrPngBase64!, ui.data.passNo)}
                >
                  Download ticket ({ui.data.passNo}.png)
                </button>
              </div>
            )}
            <button type="button" className="submit-btn" onClick={handleReset}>
              Next
            </button>
          </div>
        )}

        {ui.status === 'partial' && (
          <div className="alert alert-warn" role="alert">
            <p className="alert-title">Ticket created, but NOT sent on WhatsApp</p>
            <p style={{ margin: '0 0 10px' }}>
              Do not generate another pass for this guest. Share the QR below manually or fix
              WhatsApp configuration.
            </p>
            <dl className="details">
              <dt>Name</dt>
              <dd>{ui.data.name}</dd>
              <dt>Type</dt>
              <dd>{ui.data.type}</dd>
              <dt>Pass No</dt>
              <dd>{ui.data.passNo}</dd>
              <dt>Reason</dt>
              <dd>{ui.data.error || 'WhatsApp delivery failed.'}</dd>
            </dl>
            {qrDataUrl && ui.data.qrPngBase64 && (
              <div className="qr-preview">
                <img src={qrDataUrl} alt={`QR code for ${ui.data.passNo}`} />
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => downloadPngBase64(ui.data.qrPngBase64!, ui.data.passNo)}
                >
                  Download ticket ({ui.data.passNo}.png)
                </button>
              </div>
            )}
            <button type="button" className="submit-btn" onClick={handleReset}>
              Next
            </button>
          </div>
        )}

        {ui.status === 'error' && (
          <div className="alert alert-error" role="alert">
            <p className="alert-title" style={{ marginBottom: 4 }}>
              Unable to issue pass
            </p>
            <div>{ui.message}</div>
          </div>
        )}
      </section>
      )}
    </main>
  );
}
