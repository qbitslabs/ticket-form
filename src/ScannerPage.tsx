import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';

interface ScanResult {
  status: 'APPROVED' | 'ALREADY_USED' | 'INVALID' | 'ERROR';
  passNo?: string;
  type?: 'COUPLE' | 'STAG';
  admits?: number;
  name?: string | null;
  checkedIn?: number;
  message: string;
}

interface ScannerPageProps {}

const READER_ELEMENT_ID = 'gate-qr-reader';

function playFeedbackTone(kind: 'ok' | 'reject') {
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(kind === 'ok' ? [80] : [120, 60, 120]);
    }
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = kind === 'ok' ? 'sine' : 'square';
    osc.frequency.value = kind === 'ok' ? 880 : 220;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (kind === 'ok' ? 0.14 : 0.24));
    osc.onended = () => void ctx.close();
  } catch {
    // audio/vibration optional
  }
}

export function ScannerPage(_props: ScannerPageProps) {
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [manualPassNo, setManualPassNo] = useState('');
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [scanCount, setScanCount] = useState(0);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const checkingRef = useRef(false);
  const pausedForResultRef = useRef(false);

  const stopCamera = useCallback(async () => {
    const instance = scannerRef.current;
    scannerRef.current = null;
    if (!instance) {
      setCameraActive(false);
      return;
    }
    try {
      if (instance.isScanning) {
        await instance.stop();
      }
      instance.clear();
    } catch {
      // ignore teardown errors
    } finally {
      setCameraActive(false);
    }
  }, []);

  const verifyPass = useCallback(async (rawCode: string) => {
    const passNo = rawCode.trim().toUpperCase();
    if (!passNo || checkingRef.current) return;

    checkingRef.current = true;
    pausedForResultRef.current = true;
    setChecking(true);

    try {
      scannerRef.current?.pause(true);
    } catch {
      // ignore if camera not running
    }

    try {
      const response = await fetch('/api/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passNo }),
      });

      const payload = (await response.json().catch(() => null)) as ScanResult | null;

      if (payload && payload.status) {
        setResult(payload);
        if (payload.status === 'APPROVED') {
          if (typeof payload.checkedIn === 'number') {
            setScanCount(payload.checkedIn);
          } else {
            setScanCount((c) => c + 1);
          }
          playFeedbackTone('ok');
        } else {
          playFeedbackTone('reject');
        }
      } else {
        setResult({
          status: 'ERROR',
          passNo,
          message: `Unexpected response (HTTP ${response.status}).`,
        });
        playFeedbackTone('reject');
      }
    } catch {
      setResult({
        status: 'ERROR',
        passNo,
        message: 'Network error while checking pass.',
      });
      playFeedbackTone('reject');
    } finally {
      checkingRef.current = false;
      setChecking(false);
    }
  }, []);

  const startCamera = useCallback(async () => {
    await stopCamera();
    setCameraError(null);
    setStarting(true);

    try {
      const instance = new Html5Qrcode(READER_ELEMENT_ID);
      scannerRef.current = instance;

      await instance.start(
        { facingMode: 'environment' },
        {
          fps: 12,
          aspectRatio: 1,
          qrbox: (viewfinderWidth: number, viewfinderHeight: number) => {
            const minEdge = Math.min(viewfinderWidth, viewfinderHeight);
            const size = Math.max(180, Math.floor(minEdge * 0.72));
            return { width: size, height: size };
          },
        },
        (decodedText) => {
          if (!pausedForResultRef.current) {
            void verifyPass(decodedText);
          }
        },
        () => {
          // ignore frame decode misses
        }
      );

      setCameraActive(true);
    } catch (err) {
      setCameraError(
        err instanceof Error
          ? err.message
          : 'Could not open camera. Allow camera access or use manual entry below.'
      );
      setCameraActive(false);
    } finally {
      setStarting(false);
    }
  }, [stopCamera, verifyPass]);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch('/api/scan', { cache: 'no-store' });
        const data = (await res.json().catch(() => null)) as { checkedIn?: number } | null;
        if (res.ok && typeof data?.checkedIn === 'number') {
          setScanCount(data.checkedIn);
        }
      } catch {
        // leave current count if offline
      }
    })();

    void startCamera();
    return () => {
      void stopCamera();
    };
  }, [startCamera, stopCamera]);

  function handleScanNext() {
    setResult(null);
    pausedForResultRef.current = false;
    try {
      scannerRef.current?.resume();
    } catch {
      if (!cameraActive) {
        void startCamera();
      }
    }
  }

  function handleManualSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = manualPassNo.trim();
    if (!code) return;
    setManualPassNo('');
    void verifyPass(code);
  }

  const overlayClass =
    result?.status === 'APPROVED'
      ? 'scan-result-approved'
      : result?.status === 'ALREADY_USED'
        ? 'scan-result-warn'
        : 'scan-result-invalid';

  return (
    <section className="card scanner-page-card" aria-label="Gate QR Scanner">
      <div className="scanner-page-header">
        <div>
          <p className="eyebrow">Gate Entry</p>
          <h1>QR Scanner</h1>
        </div>
        <div className="scanner-page-actions">
          <span className="scan-counter-pill" aria-label="Approved in this session">
            {scanCount} checked in
          </span>
        </div>
      </div>

      <div className="scanner-stage">
        <div
          id={READER_ELEMENT_ID}
          className={`scanner-reader ${cameraActive ? 'active' : ''}`}
        />

        {cameraActive && !result && (
          <div className="scanner-status-pill">
            {checking ? 'Checking pass…' : 'Point camera at ticket QR'}
          </div>
        )}

        {!cameraActive && !result && (
          <div className="scanner-idle-overlay">
            <p className="scanner-idle-text">
              {starting
                ? 'Starting camera…'
                : cameraError || 'Camera is paused. Tap below to start scanning.'}
            </p>
            {!starting && (
              <button type="button" className="submit-btn scanner-retry-btn" onClick={() => void startCamera()}>
                Start Camera
              </button>
            )}
          </div>
        )}

        {result && (
          <div className={`scan-result-overlay ${overlayClass}`} role="status">
            <div className="scan-result-icon" aria-hidden="true">
              {result.status === 'APPROVED' ? '✓' : result.status === 'ALREADY_USED' ? '!' : '×'}
            </div>
            <h2 className="scan-result-title">
              {result.status === 'APPROVED'
                ? `APPROVED — Admit ${result.admits ?? 1}`
                : result.status === 'ALREADY_USED'
                  ? 'ALREADY USED'
                  : result.status === 'INVALID'
                    ? 'INVALID PASS'
                    : 'SCAN ERROR'}
            </h2>
            {result.name && <p className="scan-result-name">{result.name}</p>}
            <div className="scan-result-meta">
              {result.passNo && <span className="mono">{result.passNo}</span>}
              {result.type && <span>{result.type}</span>}
            </div>
            {result.status !== 'APPROVED' && result.message && (
              <p className="scan-result-msg">{result.message}</p>
            )}
            <button type="button" className="scan-next-btn" onClick={handleScanNext}>
              Scan Next
            </button>
          </div>
        )}
      </div>

      <div className="scanner-footer-controls">
        {cameraActive && !result && (
          <button
            type="button"
            className="secondary-btn"
            style={{ marginTop: 0 }}
            onClick={() => void stopCamera()}
          >
            Stop Camera
          </button>
        )}

        <form className="manual-scan-form" onSubmit={handleManualSubmit}>
          <input
            type="text"
            className="search-input mono"
            placeholder="Or enter pass code (e.g. K7M9P2X4)"
            value={manualPassNo}
            onChange={(e) => setManualPassNo(e.target.value)}
            disabled={checking}
            aria-label="Manual pass code"
            autoCapitalize="characters"
          />
          <button
            type="submit"
            className="secondary-btn manual-scan-btn"
            disabled={checking || !manualPassNo.trim()}
          >
            {checking ? 'Checking…' : 'Check in'}
          </button>
        </form>
      </div>
    </section>
  );
}
