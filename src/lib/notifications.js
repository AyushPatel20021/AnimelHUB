import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

const CHANNEL_ID = 'animal_hub_updates';
const NOTIFIED_IDS_KEY = 'ah_notified_ids';
const MAX_TRACKED_IDS = 120;

let channelReady = false;

function hashNotificationId(value) {
  const str = String(value || Date.now());
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) | 0;
  }
  const positive = Math.abs(hash) % 2000000000;
  return positive || 1;
}

function readSeenIds() {
  try {
    const raw = window.localStorage.getItem(NOTIFIED_IDS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : null;
  } catch {
    return null;
  }
}

function saveSeenIds(idsSet) {
  try {
    const trimmed = [...idsSet].slice(-MAX_TRACKED_IDS);
    window.localStorage.setItem(NOTIFIED_IDS_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage errors (private mode / quota).
  }
}

function normalizeStatus(display) {
  if (display === 'granted') return 'granted';
  if (display === 'denied') return 'denied';
  return 'prompt';
}

export async function ensureNotificationChannel() {
  if (!Capacitor.isNativePlatform() || channelReady) return;
  try {
    await LocalNotifications.createChannel({
      id: CHANNEL_ID,
      name: 'Animal-Hub Updates',
      description: 'Order updates, buyer messages, and marketplace alerts',
      importance: 4,
      visibility: 1,
      vibration: true,
    });
    channelReady = true;
  } catch {
    // Ignore on platforms that do not support channels.
  }
}

export async function getNotificationPermissionStatus() {
  if (Capacitor.isNativePlatform()) {
    try {
      const result = await LocalNotifications.checkPermissions();
      return normalizeStatus(result?.display);
    } catch {
      return 'unsupported';
    }
  }
  if (typeof window !== 'undefined' && 'Notification' in window) {
    if (window.Notification.permission === 'granted') return 'granted';
    if (window.Notification.permission === 'denied') return 'denied';
    return 'prompt';
  }
  return 'unsupported';
}

export async function requestNotificationPermission() {
  if (Capacitor.isNativePlatform()) {
    try {
      await ensureNotificationChannel();
      const result = await LocalNotifications.requestPermissions();
      return normalizeStatus(result?.display);
    } catch {
      return 'unsupported';
    }
  }
  if (typeof window !== 'undefined' && 'Notification' in window) {
    try {
      const permission = await window.Notification.requestPermission();
      if (permission === 'granted') return 'granted';
      if (permission === 'denied') return 'denied';
      return 'prompt';
    } catch {
      return 'denied';
    }
  }
  return 'unsupported';
}

export async function showLocalNotification({
  id,
  title,
  body = '',
  target = 'notifications',
}) {
  const status = await getNotificationPermissionStatus();
  if (status !== 'granted') return false;

  if (Capacitor.isNativePlatform()) {
    try {
      await ensureNotificationChannel();
      await LocalNotifications.schedule({
        notifications: [
          {
            id: hashNotificationId(id),
            title: String(title || 'Animal-Hub'),
            body: String(body || ''),
            channelId: CHANNEL_ID,
            schedule: { at: new Date(Date.now() + 250) },
            extra: { target: target || 'notifications' },
          },
        ],
      });
      return true;
    } catch {
      return false;
    }
  }

  if (typeof window !== 'undefined' && 'Notification' in window) {
    try {
      const notif = new window.Notification(String(title || 'Animal-Hub'), {
        body: String(body || ''),
        icon: '/favicon.jpeg',
      });
      notif.onclick = () => {
        window.focus();
        notif.close();
      };
      return true;
    } catch {
      return false;
    }
  }

  return false;
}

export function shouldNotifyForPrefs(item, prefs) {
  if (!prefs) return true;
  if (item.target === 'orders' && prefs.orderUpdates === false) return false;
  if (
    item.target === 'home' &&
    /listing/i.test(item.title || '') &&
    prefs.newListingAlerts === false
  ) {
    return false;
  }
  if (/price/i.test(item.title || '') && prefs.priceAlerts === false) {
    return false;
  }
  return true;
}

export async function notifyNewServerNotifications(items, prefs) {
  if (!Array.isArray(items) || items.length === 0) return;

  const previous = readSeenIds();
  const nextSet = previous ? new Set(previous) : new Set();

  // First load: remember existing notifications so we do not spam old history.
  if (!previous) {
    items.forEach((item) => nextSet.add(String(item.id)));
    saveSeenIds(nextSet);
    return;
  }

  const freshUnread = items.filter(
    (item) => !item.read && !nextSet.has(String(item.id)),
  );
  items.forEach((item) => nextSet.add(String(item.id)));
  saveSeenIds(nextSet);

  for (const item of freshUnread.slice(0, 3)) {
    if (shouldNotifyForPrefs(item, prefs)) {
      await showLocalNotification({
        id: item.id,
        title: item.title,
        body: item.detail,
        target: item.target || 'notifications',
      });
    }
  }
}

export function clearSeenNotificationIds() {
  try {
    window.localStorage.removeItem(NOTIFIED_IDS_KEY);
  } catch {
    // Ignore storage errors.
  }
}

export function listenNotificationTaps(onNavigate) {
  if (!Capacitor.isNativePlatform()) return () => {};

  let active = true;
  let handle = null;

  LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
    const target = event?.notification?.extra?.target || 'notifications';
    onNavigate?.(target);
  })
    .then((listenerHandle) => {
      if (active) {
        handle = listenerHandle;
      } else {
        listenerHandle.remove();
      }
    })
    .catch(() => {});

  return () => {
    active = false;
    handle?.remove();
  };
}
