import { Capacitor } from '@capacitor/core';

const TOKEN_KEY = 'ah_session_token';
const API_BASE_KEY = 'ah_api_base_url';
const API_BASE_BUILD_KEY = 'ah_api_base_build_url';
// Default backend server URL for Android builds when VITE_API_BASE_URL is not set.
const DEFAULT_ANDROID_API_BASE_URL = 'https://animelhub-production.up.railway.app';
const BUILD_API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL ||
  (Capacitor.isNativePlatform() ? DEFAULT_ANDROID_API_BASE_URL : '')
).replace(/\/+$/, '');

function normalizeBaseUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `http://${trimmed}`;
}

export function getApiBaseUrl() {
  if (Capacitor.isNativePlatform()) {
    try {
      const savedBuildUrl = window.localStorage.getItem(API_BASE_BUILD_KEY);
      if (savedBuildUrl !== BUILD_API_BASE_URL) {
        window.localStorage.removeItem(API_BASE_KEY);
        window.localStorage.setItem(API_BASE_BUILD_KEY, BUILD_API_BASE_URL);
        return BUILD_API_BASE_URL;
      }
      const saved = window.localStorage.getItem(API_BASE_KEY);
      if (saved) return normalizeBaseUrl(saved);
    } catch {
      // Ignore storage errors (private mode / quota).
    }
  }
  return BUILD_API_BASE_URL;
}

export function setApiBaseUrl(rawUrl) {
  const normalized = normalizeBaseUrl(rawUrl);
  try {
    window.localStorage.setItem(API_BASE_BUILD_KEY, BUILD_API_BASE_URL);
    if (normalized) {
      window.localStorage.setItem(API_BASE_KEY, normalized);
    } else {
      window.localStorage.removeItem(API_BASE_KEY);
    }
  } catch {
    // Ignore storage errors (private mode / quota).
  }
  return normalized || BUILD_API_BASE_URL;
}

export function resolveApiUrl(path) {
  if (!path || /^https?:\/\//i.test(path)) return path;
  const baseUrl = getApiBaseUrl();
  if (!baseUrl) return path;
  return `${baseUrl}${path.startsWith('/') ? '' : '/'}${path}`;
}

export function resolveAssetUrl(url) {
  if (!url || /^(https?:|blob:|data:)/i.test(url)) return url;
  if (url.startsWith('/api/')) return resolveApiUrl(url);
  return url;
}

function normalizeUser(user) {
  if (!user) return user;
  return {
    ...user,
    avatarUrl: resolveAssetUrl(user.avatarUrl),
  };
}

function normalizeListing(listing) {
  if (!listing) return listing;
  return {
    ...listing,
    imageUrls: Array.isArray(listing.imageUrls)
      ? listing.imageUrls.map(resolveAssetUrl)
      : listing.imageUrls,
  };
}

function normalizeUploadedImages(images) {
  if (!Array.isArray(images)) return images;
  return images.map((img) => ({
    ...img,
    url: resolveAssetUrl(img.url),
  }));
}

export function getStoredToken() {
  try {
    return window.localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredToken(token) {
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // Ignore storage errors (private mode / quota).
  }
}

async function request(path, options = {}) {
  const isFormData = options.body instanceof FormData;
  const headers = { ...options.headers };
  const token = getStoredToken();
  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (options.body && !isFormData && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  let response;
  try {
    response = await fetch(resolveApiUrl(path), {
      credentials: 'include',
      ...options,
      headers,
      body:
        options.body && !isFormData && typeof options.body !== 'string'
          ? JSON.stringify(options.body)
          : options.body,
    });
  } catch {
    const baseUrl = getApiBaseUrl();
    const error = new Error(
      baseUrl
        ? 'Cannot reach the Animal-Hub server. Please check your internet connection and try again.'
        : 'Cannot reach the API server. Start MongoDB and run npm run server.',
    );
    error.isNetworkError = true;
    throw error;
  }

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await response.json().catch(() => ({}))
    : {};

  if (!response.ok) {
    if (response.status === 401 && path === '/api/auth/me') {
      setStoredToken('');
    }
    const fallback =
      response.status >= 502 || (response.status === 500 && !data.error)
        ? 'Database API is unreachable. Set MONGODB_URI in .env and run npm run server.'
        : `Request failed (${response.status})`;
    const error = new Error(data.error || fallback);
    error.status = response.status;
    error.data = data;
    throw error;
  }

  if (data && typeof data === 'object') {
    if (data.user) data.user = normalizeUser(data.user);
    if (data.listing) data.listing = normalizeListing(data.listing);
    if (Array.isArray(data.listings)) data.listings = data.listings.map(normalizeListing);
    if (Array.isArray(data.images)) data.images = normalizeUploadedImages(data.images);
  }

  return data;
}

export const api = {
  health: () => request('/api/health'),

  // Auth & Email OTP
  getAuthConfig: () => request('/api/auth/config', { cache: 'no-store' }),
  googleLogin: async (credential) => {
    const data = await request('/api/auth/google', { method: 'POST', body: { credential } });
    if (data.token) setStoredToken(data.token);
    return data;
  },
  sendOtp: (email, name = '') =>
    request('/api/auth/send-otp', { method: 'POST', body: { email, name } }),
  verifyOtp: (email, otp) =>
    request('/api/auth/verify-otp', { method: 'POST', body: { email, otp } }),
  signup: async (payload) => {
    const data = await request('/api/auth/signup', { method: 'POST', body: payload });
    if (data.token) setStoredToken(data.token);
    return data;
  },
  login: async (payload) => {
    const data = await request('/api/auth/login', { method: 'POST', body: payload });
    if (data.token) setStoredToken(data.token);
    return data;
  },
  sendForgotPasswordOtp: (email) =>
    request('/api/auth/forgot-password/send-otp', { method: 'POST', body: { email } }),
  resetPassword: (payload) =>
    request('/api/auth/forgot-password/reset', { method: 'POST', body: payload }),
  changePassword: (payload) =>
    request('/api/auth/change-password', { method: 'POST', body: payload }),
  logout: async () => {
    try {
      return await request('/api/auth/logout', { method: 'POST' });
    } finally {
      setStoredToken('');
    }
  },
  getMe: () => request('/api/auth/me', { cache: 'no-store' }),

  // Users
  updateProfile: (payload) =>
    request('/api/users/me', { method: 'PATCH', body: payload }),
  uploadAvatar: (file) => {
    const formData = new FormData();
    formData.append('avatar', file);
    return request('/api/users/me/avatar', { method: 'POST', body: formData });
  },
  toggleSaved: (listingId) =>
    request(`/api/users/me/saved/${encodeURIComponent(listingId)}`, {
      method: 'PUT',
    }),
  updatePreferences: (prefs) =>
    request('/api/users/me/preferences', { method: 'PATCH', body: prefs }),

  // Images (MongoDB GridFS)
  uploadImages: (files) => {
    const formData = new FormData();
    files.forEach((file) => formData.append('images', file));
    return request('/api/images', { method: 'POST', body: formData });
  },

  // Listings
  getListings: (params = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== ''),
    ).toString();
    return request(`/api/listings${qs ? `?${qs}` : ''}`);
  },
  createListing: (payload) =>
    request('/api/listings', { method: 'POST', body: payload }),
  updateListing: (id, payload) =>
    request(`/api/listings/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: payload,
    }),
  deleteListing: (id) =>
    request(`/api/listings/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Orders
  getOrders: () => request('/api/orders'),
  createOrder: (payload) =>
    request('/api/orders', { method: 'POST', body: payload }),
  updateOrderStatus: (orderCode, status) =>
    request(`/api/orders/${encodeURIComponent(orderCode)}/status`, {
      method: 'PATCH',
      body: { status },
    }),

  // Conversations & Messages
  getConversations: () => request('/api/conversations'),
  startConversation: (listingId) =>
    request('/api/conversations', { method: 'POST', body: { listingId } }),
  sendMessage: (conversationId, text) =>
    request(`/api/conversations/${encodeURIComponent(conversationId)}/messages`, {
      method: 'POST',
      body: { text },
    }),
  reportConversation: (conversationId) =>
    request(`/api/conversations/${encodeURIComponent(conversationId)}/report`, {
      method: 'POST',
    }),

  // Notifications
  getNotifications: () => request('/api/notifications'),
  markAllNotificationsRead: () =>
    request('/api/notifications/read-all', { method: 'POST' }),
  markNotificationRead: (id) =>
    request(`/api/notifications/${encodeURIComponent(id)}/read`, {
      method: 'PATCH',
    }),

  // Support email & Customer Support Bot chat (MongoDB `supportconversations`)
  sendSupportRequest: (payload) =>
    request('/api/support', { method: 'POST', body: payload }),
  getSupportChat: () => request('/api/support/chat'),
  sendSupportBotMessage: (text) =>
    request('/api/support/chat/messages', { method: 'POST', body: { text } }),
  resetSupportChat: () =>
    request('/api/support/chat/reset', { method: 'POST' }),
};
