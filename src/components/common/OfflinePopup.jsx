import { useState } from 'react';
import { useOnlineStatus } from './useOnlineStatus';

function OfflineDialog({ onRecheck }) {
  const [checking, setChecking] = useState(false);
  const [stillOffline, setStillOffline] = useState(false);

  const handleRetry = () => {
    setChecking(true);
    const connected = onRecheck();
    setStillOffline(!connected);
    setChecking(false);
  };

  return (
    <div
      className="ah-offline-backdrop"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="ah-offline-title"
      aria-describedby="ah-offline-message"
    >
      <div className="ah-offline-card">
        <div className="ah-offline-icon" aria-hidden="true">📡</div>
        <h2 id="ah-offline-title">No Internet Connection</h2>
        <p id="ah-offline-message">
          Your internet is gone. please connect with Your internet and Wi-Fi
        </p>
        {stillOffline && (
          <p className="ah-offline-hint" role="status">
            Still offline. Please check your mobile data or Wi-Fi connection.
          </p>
        )}
        <button
          type="button"
          className="submit-button"
          onClick={handleRetry}
          disabled={checking}
        >
          {checking ? 'Checking…' : 'Try again'}
        </button>
      </div>
    </div>
  );
}

export default function OfflinePopup() {
  const { isOnline, recheck } = useOnlineStatus();

  if (isOnline) return null;

  return <OfflineDialog onRecheck={recheck} />;
}
