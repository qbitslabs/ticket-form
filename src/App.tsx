import { useEffect, useState } from 'react';
import { Enquiries } from './Enquiries';
import { ScannerPage } from './ScannerPage';

type PageView = 'enquiries' | 'scan';

function readViewFromLocation(): PageView {
  const path = window.location.pathname;
  const hash = window.location.hash;
  if (path === '/scan' || hash === '#scan') return 'scan';
  return 'enquiries';
}

export function App() {
  const [view, setView] = useState<PageView>(readViewFromLocation);

  useEffect(() => {
    const onPopState = () => setView(readViewFromLocation());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  return (
    <main className="page page-stack">
      {view === 'scan' ? (
        <ScannerPage />
      ) : (
        <Enquiries onOpenScanner={() => window.open('/scan', '_blank', 'noopener,noreferrer')} />
      )}
    </main>
  );
}
