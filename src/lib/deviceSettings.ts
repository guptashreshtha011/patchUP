import { Capacitor, registerPlugin } from '@capacitor/core';

export interface ReverseGeocodeResult {
  city?: string;
  state?: string;
  country?: string;
  formatted?: string;
}

interface DeviceSettingsPlugin {
  openLocationSettings(): Promise<void>;
  openAppSettings(): Promise<void>;
  setStatusBarStyle(options: { darkIcons: boolean; backgroundColor?: string }): Promise<void>;
  reverseGeocode(options: { lat: number; lng: number }): Promise<ReverseGeocodeResult>;
}

const DeviceSettings = registerPlugin<DeviceSettingsPlugin>('DeviceSettings');
const LAST_GEO_KEY = 'patchup_last_geo_label_v1';

export async function openDeviceLocationSettings(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    await DeviceSettings.openLocationSettings();
    return true;
  } catch {
    return false;
  }
}

export async function openAppPermissionSettings(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    await DeviceSettings.openAppSettings();
    return true;
  } catch {
    return false;
  }
}

export async function applyNativeStatusBarStyle(
  darkIcons: boolean,
  backgroundColor?: string
): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await DeviceSettings.setStatusBarStyle({ darkIcons, backgroundColor });
  } catch {
    // ignore on unsupported devices
  }
}

export function formatStampDateTime(d = new Date()): string {
  const datePart = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
  const timePart = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(d);
  return `${datePart}, ${timePart}`;
}

export function formatShortCoords(lat: number, lng: number): string {
  const latDir = lat >= 0 ? 'N' : 'S';
  const lngDir = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(2)}°${latDir}, ${Math.abs(lng).toFixed(2)}°${lngDir}`;
}

function readCachedPlace(): string {
  try {
    return localStorage.getItem(LAST_GEO_KEY) || '';
  } catch {
    return '';
  }
}

function writeCachedPlace(label: string): void {
  try {
    if (label) localStorage.setItem(LAST_GEO_KEY, label);
  } catch {
    // ignore storage quota errors
  }
}

async function fetchNominatimPlace(lat: number, lng: number): Promise<string | null> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return null;
  }
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 4000);
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(
      lat
    )}&lon=${encodeURIComponent(lng)}&zoom=14&addressdetails=1`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      address?: {
        city?: string;
        town?: string;
        village?: string;
        suburb?: string;
        county?: string;
        state_district?: string;
        state?: string;
        country?: string;
      };
    };
    const addr = data?.address;
    if (!addr) return null;
    const city =
      addr.city || addr.town || addr.village || addr.suburb || addr.county || addr.state_district;
    const parts = [city, addr.state, addr.country]
      .map((s) => (s ? s.trim() : ''))
      .filter((s, idx, arr) => Boolean(s) && arr.indexOf(s) === idx);
    return parts.length > 0 ? parts.join(', ') : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Resolves coordinates to "City, State, Country" without breaking offline support:
 * 1) Quick OpenStreetMap Nominatim lookup (~4s timeout) -> cached in localStorage
 * 2) Native Android Geocoder fallback
 * 3) Last cached place name in localStorage
 * 4) Short rounded coordinates (e.g. "28.47°N, 77.50°E") as last resort
 */
export async function resolveReadablePlace(lat: number, lng: number): Promise<string> {
  const nominatim = await fetchNominatimPlace(lat, lng);
  if (nominatim) {
    writeCachedPlace(nominatim);
    return nominatim;
  }

  if (Capacitor.isNativePlatform()) {
    try {
      const nativeRes = await DeviceSettings.reverseGeocode({ lat, lng });
      if (nativeRes?.formatted) {
        writeCachedPlace(nativeRes.formatted);
        return nativeRes.formatted;
      }
    } catch {
      // fall through to cached / coords fallback
    }
  }

  const cached = readCachedPlace();
  if (cached) return cached;

  return formatShortCoords(lat, lng);
}
