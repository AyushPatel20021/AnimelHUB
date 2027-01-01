import { useEffect } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import {
  ensureNotificationChannel,
  requestNotificationPermission,
} from './notifications';

const ROOT_EXIT_PATHS = new Set([
  '/',
  '/home',
  '/login',
  '/seller',
  '/saved',
  '/orders',
  '/profile',
]);

export function initNativeShell() {
  if (!Capacitor.isNativePlatform()) return;

  StatusBar.setOverlaysWebView({ overlay: false }).catch(() => {});
  StatusBar.setBackgroundColor({ color: '#ffffff' }).catch(() => {});
  StatusBar.setStyle({ style: Style.Light }).catch(() => {});
  ensureNotificationChannel().catch(() => {});
  requestNotificationPermission().catch(() => {});
}

export function useAndroidBackButton(navigate, pathname) {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return undefined;

    let active = true;
    let listenerHandle = null;

    CapacitorApp.addListener('backButton', ({ canGoBack }) => {
      if (ROOT_EXIT_PATHS.has(pathname) || !canGoBack) {
        CapacitorApp.exitApp();
      } else {
        navigate(-1);
      }
    }).then((handle) => {
      if (active) {
        listenerHandle = handle;
      } else {
        handle.remove();
      }
    });

    return () => {
      active = false;
      listenerHandle?.remove();
    };
  }, [navigate, pathname]);
}
