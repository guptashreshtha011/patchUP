import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';

export type PermState = 'granted' | 'denied' | 'prompt' | 'unknown';

export interface DeviceCapabilities {
  checked: boolean;
  checking: boolean;
  isNative: boolean;
  platformLabel: string;
  nfc: {
    supported: boolean;
    enabled: boolean;
  };
  camera: {
    supported: boolean;
    permission: PermState;
  };
  torch: {
    supported: boolean;
  };
  location: {
    supported: boolean;
    permission: PermState;
  };
  qrScanner: {
    supported: boolean;
  };
  biometrics: {
    supported: boolean;
  };
  haptics: {
    supported: boolean;
  };
  wasmMl: {
    supported: boolean;
    deviceMemoryGb: number | null;
    tier: 'ready' | 'limited' | 'unsupported';
  };
  nativeShareFiles: {
    supported: boolean;
  };
}

export interface ToolCapabilityBadge {
  kind: 'off' | 'unsupported' | 'warn';
  label: string;
}

const INITIAL_CAPABILITIES: DeviceCapabilities = {
  checked: false,
  checking: false,
  isNative: Capacitor.isNativePlatform(),
  platformLabel: Capacitor.isNativePlatform() ? 'Android Device' : 'Web Browser',
  nfc: { supported: true, enabled: true },
  camera: { supported: true, permission: 'unknown' },
  torch: { supported: false },
  location: { supported: true, permission: 'unknown' },
  qrScanner: { supported: true },
  biometrics: { supported: false },
  haptics: { supported: false },
  wasmMl: { supported: typeof WebAssembly === 'object', deviceMemoryGb: null, tier: 'ready' },
  nativeShareFiles: { supported: Capacitor.isNativePlatform() },
};

function detectPlatformLabel(): string {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (Capacitor.isNativePlatform()) {
    const androidMatch = ua.match(/Android\s+([\d.]+)/i);
    const modelMatch = ua.match(/Android\s+[\d.]+;\s*([^;)]+)/i);
    const ver = androidMatch ? `Android ${androidMatch[1]}` : 'Android';
    const model = modelMatch ? modelMatch[1].replace(/\s*Build.*$/i, '').trim() : '';
    return model ? `${ver} · ${model}` : ver;
  }
  return 'Web Browser (Desktop / Preview)';
}

function normalizePerm(raw?: string): PermState {
  if (raw === 'granted') return 'granted';
  if (raw === 'denied') return 'denied';
  if (raw === 'prompt' || raw === 'prompt-with-rationale') return 'prompt';
  return 'unknown';
}

async function probeCapabilities(): Promise<DeviceCapabilities> {
  const isNative = Capacitor.isNativePlatform();
  const platformLabel = detectPlatformLabel();

  // WebAssembly + device memory estimate for AI Background Remover
  const wasmSupported = typeof WebAssembly === 'object' && typeof WebAssembly.instantiate === 'function';
  const navWithMem = navigator as Navigator & { deviceMemory?: number };
  const memGb = typeof navWithMem.deviceMemory === 'number' ? navWithMem.deviceMemory : null;
  const wasmTier: DeviceCapabilities['wasmMl']['tier'] = !wasmSupported
    ? 'unsupported'
    : memGb !== null && memGb <= 3
      ? 'limited'
      : 'ready';

  const hapticsSupported =
    Capacitor.isPluginAvailable('Haptics') ||
    (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function');

  const biometricsSupported =
    Capacitor.isPluginAvailable('NativeBiometric') ||
    Capacitor.isPluginAvailable('BiometricAuth');

  // Defaults
  let nfcSupported = false;
  let nfcEnabled = false;
  let cameraSupported = typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices);
  let cameraPermission: PermState = 'unknown';
  let torchSupported = false;
  let locationSupported = typeof navigator !== 'undefined' && 'geolocation' in navigator;
  let locationPermission: PermState = 'unknown';
  let qrSupported = cameraSupported;

  // Run native plugin probes safely in parallel (never blocks/throws)
  await Promise.all([
    // NFC probe
    (async () => {
      if (!isNative) return;
      try {
        const { CapacitorNfc } = await import('@capgo/capacitor-nfc');
        const sup = await CapacitorNfc.isSupported();
        nfcSupported = Boolean(sup.supported);
        if (nfcSupported) {
          const st = await CapacitorNfc.getStatus();
          nfcEnabled = st.status === 'NFC_OK';
        }
      } catch {
        nfcSupported = false;
        nfcEnabled = false;
      }
    })(),

    // Camera probe
    (async () => {
      if (!isNative) return;
      try {
        const { Camera } = await import('@capacitor/camera');
        cameraSupported = true;
        const perm = await Camera.checkPermissions();
        cameraPermission = normalizePerm(perm.camera);
      } catch {
        cameraPermission = 'unknown';
      }
    })(),

    // QR Scanner + Torch probe
    (async () => {
      if (!isNative) return;
      try {
        const { BarcodeScanner } = await import('@capacitor-mlkit/barcode-scanning');
        const sup = await BarcodeScanner.isSupported();
        qrSupported = Boolean(sup.supported);
        const torch = await BarcodeScanner.isTorchAvailable().catch(() => ({ available: false }));
        torchSupported = Boolean(torch.available);
      } catch {
        qrSupported = false;
        torchSupported = false;
      }
    })(),

    // Geolocation probe
    (async () => {
      if (!isNative) return;
      try {
        const { Geolocation } = await import('@capacitor/geolocation');
        locationSupported = true;
        const perm = await Geolocation.checkPermissions();
        locationPermission =
          perm.location === 'granted' || perm.coarseLocation === 'granted'
            ? 'granted'
            : normalizePerm(perm.location);
      } catch {
        locationPermission = 'unknown';
      }
    })(),
  ]);

  return {
    checked: true,
    checking: false,
    isNative,
    platformLabel,
    nfc: { supported: nfcSupported, enabled: nfcEnabled },
    camera: { supported: cameraSupported, permission: cameraPermission },
    torch: { supported: torchSupported },
    location: { supported: locationSupported, permission: locationPermission },
    qrScanner: { supported: qrSupported },
    biometrics: { supported: biometricsSupported },
    haptics: { supported: hapticsSupported },
    wasmMl: { supported: wasmSupported, deviceMemoryGb: memGb, tier: wasmTier },
    nativeShareFiles: { supported: isNative },
  };
}

interface DeviceCapabilitiesContextValue {
  capabilities: DeviceCapabilities;
  recheck: () => Promise<void>;
}

const DeviceCapabilitiesContext = createContext<DeviceCapabilitiesContextValue>({
  capabilities: INITIAL_CAPABILITIES,
  recheck: async () => {},
});

export function DeviceCapabilitiesProvider({ children }: { children: ReactNode }) {
  const [capabilities, setCapabilities] = useState<DeviceCapabilities>(INITIAL_CAPABILITIES);
  const inFlightRef = useRef(false);

  const recheck = useCallback(async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setCapabilities((prev) => ({ ...prev, checking: true }));
    try {
      const next = await probeCapabilities();
      setCapabilities(next);
    } finally {
      inFlightRef.current = false;
    }
  }, []);

  useEffect(() => {
    // Non-blocking background check right after initial paint
    const timer = window.setTimeout(() => {
      void recheck();
    }, 120);

    const onVis = () => {
      if (!document.hidden) void recheck();
    };
    document.addEventListener('visibilitychange', onVis);

    let removeAppListener: (() => void) | null = null;
    if (Capacitor.isNativePlatform()) {
      void CapApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) void recheck();
      }).then((h) => {
        removeAppListener = () => void h.remove();
      });
    }

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVis);
      removeAppListener?.();
    };
  }, [recheck]);

  return (
    <DeviceCapabilitiesContext.Provider value={{ capabilities, recheck }}>
      {children}
    </DeviceCapabilitiesContext.Provider>
  );
}

export function useDeviceCapabilities(): DeviceCapabilitiesContextValue {
  return useContext(DeviceCapabilitiesContext);
}

export function getToolCapabilityBadge(
  toolId: string,
  caps: DeviceCapabilities
): ToolCapabilityBadge | null {
  if (!caps.checked) return null;

  if (toolId === 'nfc-studio') {
    if (!caps.nfc.supported) return { kind: 'unsupported', label: 'No NFC' };
    if (!caps.nfc.enabled) return { kind: 'off', label: 'Turn On' };
    return null;
  }

  if (toolId === 'qr-scanner') {
    if (!caps.qrScanner.supported && !caps.camera.supported) {
      return { kind: 'unsupported', label: 'No Cam' };
    }
    if (caps.camera.permission === 'denied') return { kind: 'off', label: 'Allow Cam' };
    return null;
  }

  if (toolId === 'image-background-remover') {
    if (caps.wasmMl.tier === 'unsupported') return { kind: 'unsupported', label: 'Unavailable' };
    if (caps.wasmMl.tier === 'limited') return { kind: 'warn', label: 'Low RAM' };
    return null;
  }

  if (toolId === 'image-photo-stamp') {
    if (caps.location.permission === 'denied') return { kind: 'off', label: 'GPS Off' };
    return null;
  }

  return null;
}
