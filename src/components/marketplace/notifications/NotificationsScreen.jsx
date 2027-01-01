import { useEffect, useState } from 'react';
import {
  getNotificationPermissionStatus,
  requestNotificationPermission,
  showLocalNotification,
} from '../../../lib/notifications';
import NotificationItem from './NotificationItem';
import NotificationPreferencesCard from './NotificationPreferencesCard';
import { PageIntro, StatusBadge } from '../shared';

const STATUS_META = {
  granted: { label: 'Enabled', variant: 'green', helper: 'Device alerts are active for orders and updates.' },
  denied: {
    label: 'Blocked',
    variant: 'muted',
    helper: 'Notifications are blocked. Enable them in your phone or browser Settings.',
  },
  prompt: {
    label: 'Not enabled',
    variant: 'muted',
    helper: 'Allow notifications to get alerts for orders, messages, and listings.',
  },
  unsupported: {
    label: 'Unavailable',
    variant: 'muted',
    helper: 'This device or browser does not support system notifications.',
  },
};

export default function NotificationsScreen({
  notifications,
  preferences,
  onMarkAllRead,
  onOpenNotification,
  onTogglePreference,
}) {
  const [permission, setPermission] = useState('prompt');
  const [requesting, setRequesting] = useState(false);

  useEffect(() => {
    getNotificationPermissionStatus().then(setPermission);
  }, []);

  const handleEnable = async () => {
    setRequesting(true);
    try {
      const next = await requestNotificationPermission();
      setPermission(next);
    } finally {
      setRequesting(false);
    }
  };

  const handleTest = async () => {
    await showLocalNotification({
      id: `test-${Date.now()}`,
      title: 'Animal-Hub notifications enabled',
      body: 'You will receive alerts for orders, messages, and updates.',
      target: 'notifications',
    });
  };

  const meta = STATUS_META[permission] || STATUS_META.prompt;

  return (
    <>
      <PageIntro title="Notifications" subtitle="Stay updated" />

      <section className="ah-card">
        <div className="ah-card__header">
          <h2>Device alerts</h2>
          <StatusBadge variant={meta.variant}>{meta.label}</StatusBadge>
        </div>
        <p style={{ margin: 0, fontSize: 13, color: '#616b63' }}>{meta.helper}</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          {permission === 'granted' ? (
            <button
              type="button"
              className="ah-btn ah-btn--secondary ah-btn--sm"
              onClick={handleTest}
            >
              Send test notification
            </button>
          ) : permission !== 'unsupported' ? (
            <button
              type="button"
              className="ah-btn ah-btn--primary ah-btn--sm"
              onClick={handleEnable}
              disabled={requesting}
            >
              {requesting ? 'Requesting…' : 'Enable notifications'}
            </button>
          ) : null}
        </div>
      </section>

      <section className="ah-card">
        <div className="ah-card__header">
          <h2>Today</h2>
          {notifications.length > 0 && (
            <button type="button" className="ah-link-btn" onClick={onMarkAllRead}>
              Mark all read
            </button>
          )}
        </div>
        <div>
          {notifications.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: '#616b63' }}>
              No notifications yet.
            </p>
          ) : (
            notifications.map((item) => (
              <NotificationItem
                key={item.id}
                item={item}
                onOpen={onOpenNotification}
              />
            ))
          )}
        </div>
      </section>

      <NotificationPreferencesCard
        preferences={preferences}
        onToggle={onTogglePreference}
      />
    </>
  );
}
