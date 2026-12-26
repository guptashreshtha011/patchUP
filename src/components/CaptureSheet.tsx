import { useCallback, useEffect, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { BarcodeFormat, BarcodeScanner } from '@capacitor-mlkit/barcode-scanning';
import { Camera as CapCamera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import {
  Camera,
  Download,
  Eye,
  FileText,
  Flashlight,
  FlashlightOff,
  Image as ImageIcon,
  Loader2,
  MapPin,
  MapPinOff,
  Plus,
  QrCode,
  RotateCw,
  ScanLine,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { PDFDocument } from 'pdf-lib';
import { pushBackHandler } from '../lib/backButtonStack';
import {
  formatStampDateTime,
  openAppPermissionSettings,
  openDeviceLocationSettings,
  resolveReadablePlace,
} from '../lib/deviceSettings';
import { saveOutputFile, shareToolOutput } from '../lib/native';
import { friendlyError } from '../utils/friendlyError';
import { parseScannedPayload, type ParsedScanResult } from '../utils/qrParser';
import type { ToolResult } from '../types/tool';
import { OutputPreviewModal } from './OutputPreviewModal';
import { QrScanResultCard } from './QrScanResultCard';

interface CaptureSheetProps {
  open: boolean;
  onClose: () => void;
}

type CaptureMode = 'photo' | 'scanner' | 'qr';
type ScanFilter = 'magic' | 'bw' | 'original';
type StampStyle = 'pill' | 'bar' | 'off';

const SUPPORTED_BARCODE_FORMATS: BarcodeFormat[] = [
  BarcodeFormat.QrCode,
  BarcodeFormat.Ean13,
  BarcodeFormat.Ean8,
  BarcodeFormat.UpcA,
  BarcodeFormat.UpcE,
  BarcodeFormat.Code128,
  BarcodeFormat.Code39,
  BarcodeFormat.DataMatrix,
  BarcodeFormat.Pdf417,
  BarcodeFormat.Aztec,
];

interface GeoStampData {
  lat: number;
  lng: number;
  timestamp: string;
  label: string;
}

interface ScannedPage {
  id: string;
  rawDataUrl: string;
  filteredUrl: string;
  rotation: number;
}

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode captured image.'));
    img.src = src;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: 'image/jpeg' | 'image/png' = 'image/jpeg', q = 0.92): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Image encoding failed.'))), mime, q);
  });
}

function drawGeoStampOnCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  geo: GeoStampData,
  style: StampStyle
): void {
  if (style === 'off') return;
  const fs = Math.max(16, Math.round(Math.min(w, h) * 0.025));
  const pad = Math.round(fs * 0.72);
  const line1 = `📍 ${geo.label}`;
  const line2 = geo.timestamp;

  const subFs = Math.round(fs * 0.8);
  ctx.font = `800 ${fs}px system-ui, -apple-system, sans-serif`;
  const w1 = ctx.measureText(line1).width;
  ctx.font = `600 ${subFs}px system-ui, -apple-system, sans-serif`;
  const w2 = ctx.measureText(line2).width;

  if (style === 'bar') {
    const barH = fs + subFs + pad * 2.1;
    ctx.fillStyle = 'rgba(17, 19, 23, 0.82)';
    ctx.fillRect(0, h - barH, w, barH);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(0, h - barH, w, Math.max(3, Math.round(fs * 0.14)));

    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${fs}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(line1, pad, h - barH + pad + fs * 0.85, w - pad * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.font = `600 ${subFs}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(line2, pad, h - pad * 0.85, w - pad * 2);
  } else {
    const boxW = Math.min(w - pad * 2, Math.max(w1, w2) + pad * 2);
    const boxH = fs + subFs + pad * 1.85;
    const x = pad;
    const y = h - boxH - pad;

    ctx.fillStyle = 'rgba(17, 19, 23, 0.74)';
    ctx.beginPath();
    ctx.roundRect(x, y, boxW, boxH, Math.round(fs * 0.7));
    ctx.fill();
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
    ctx.lineWidth = Math.max(2, Math.round(fs * 0.08));
    ctx.stroke();

    ctx.fillStyle = '#fde68a';
    ctx.font = `800 ${fs}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(line1, x + pad, y + pad * 0.7 + fs * 0.85, boxW - pad * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = `600 ${subFs}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(line2, x + pad, y + boxH - pad * 0.65, boxW - pad * 2);
  }
}

async function applyScanFilterToDataUrl(
  rawDataUrl: string,
  filter: ScanFilter,
  rotation: number,
  geo?: GeoStampData | null
): Promise<string> {
  const img = await loadImg(rawDataUrl);
  const maxDim = 1480;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
  const baseW = Math.max(1, Math.round(img.naturalWidth * scale));
  const baseH = Math.max(1, Math.round(img.naturalHeight * scale));
  const swap = rotation % 180 !== 0;

  const canvas = document.createElement('canvas');
  canvas.width = swap ? baseH : baseW;
  canvas.height = swap ? baseW : baseH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable.');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  if (filter === 'magic') {
    ctx.filter = 'contrast(128%) brightness(108%) saturate(112%)';
  } else if (filter === 'bw') {
    ctx.filter = 'grayscale(100%) contrast(170%) brightness(112%)';
  }
  ctx.drawImage(img, -baseW / 2, -baseH / 2, baseW, baseH);
  ctx.restore();

  // Slightly sharpen paper highlights in B&W mode
  if (filter === 'bw') {
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = d[i];
      const out = lum > 175 ? 255 : lum < 92 ? Math.max(0, lum - 30) : lum;
      d[i] = out;
      d[i + 1] = out;
      d[i + 2] = out;
    }
    ctx.putImageData(imgData, 0, 0);
  }

  if (geo) {
    drawGeoStampOnCanvas(ctx, canvas.width, canvas.height, geo, 'pill');
  }

  return canvas.toDataURL('image/jpeg', 0.88);
}

async function renderStampedPhoto(
  rawDataUrl: string,
  geo: GeoStampData | null,
  style: StampStyle
): Promise<{ blob: Blob; previewUrl: string; width: number; height: number }> {
  const img = await loadImg(rawDataUrl);
  const maxDim = 2048;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable.');

  ctx.drawImage(img, 0, 0, w, h);

  if (geo && style !== 'off') {
    drawGeoStampOnCanvas(ctx, w, h, geo, style);
  }

  const blob = await canvasToBlob(canvas, 'image/jpeg', 0.92);
  return { blob, previewUrl: URL.createObjectURL(blob), width: w, height: h };
}

export default function CaptureSheet({ open, onClose }: CaptureSheetProps) {
  const fileFallbackRef = useRef<HTMLInputElement>(null);
  const galleryFallbackRef = useRef<HTMLInputElement>(null);
  const qrImageFallbackRef = useRef<HTMLInputElement>(null);
  const pendingSourceRef = useRef<'camera' | 'gallery'>('camera');
  const scanListenerRef = useRef<PluginListenerHandle | null>(null);
  const scanErrListenerRef = useRef<PluginListenerHandle | null>(null);

  const [mode, setMode] = useState<CaptureMode>('photo');
  const [locationEnabled, setLocationEnabled] = useState(false);
  const [geoBusy, setGeoBusy] = useState(false);
  const [geoData, setGeoData] = useState<GeoStampData | null>(null);
  const [stampStyle, setStampStyle] = useState<StampStyle>('pill');

  // QR / Barcode mode state
  const [qrScanning, setQrScanning] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [parsedQr, setParsedQr] = useState<ParsedScanResult | null>(null);
  const [qrBusy, setQrBusy] = useState(false);

  // Photo mode state
  const [rawPhotoUrl, setRawPhotoUrl] = useState<string | null>(null);
  const [stampedResult, setStampedResult] = useState<ToolResult | null>(null);
  const [stampedPreviewUrl, setStampedPreviewUrl] = useState<string | null>(null);

  // Doc Scanner mode state
  const [scanFilter, setScanFilter] = useState<ScanFilter>('magic');
  const [scannedPages, setScannedPages] = useState<ScannedPage[]>([]);
  const [buildingPdf, setBuildingPdf] = useState(false);

  // Shared preview & toast
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewResult, setPreviewResult] = useState<ToolResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{
    kind: 'info' | 'error' | 'success';
    msg: string;
    actionLabel?: string;
    onAction?: () => void;
  } | null>(null);

  const showToast = useCallback(
    (
      kind: 'info' | 'error' | 'success',
      msg: string,
      action?: { label: string; onAction: () => void }
    ) => {
      setToast({ kind, msg, actionLabel: action?.label, onAction: action?.onAction });
      const duration = action ? 6500 : kind === 'error' ? 4200 : 3000;
      window.setTimeout(() => setToast((cur) => (cur?.msg === msg ? null : cur)), duration);
    },
    []
  );

  const stopLiveScan = useCallback(async () => {
    try {
      if (scanListenerRef.current) {
        await scanListenerRef.current.remove();
        scanListenerRef.current = null;
      }
      if (scanErrListenerRef.current) {
        await scanErrListenerRef.current.remove();
        scanErrListenerRef.current = null;
      }
      if (Capacitor.isNativePlatform()) {
        await BarcodeScanner.disableTorch().catch(() => {});
        await BarcodeScanner.stopScan().catch(() => {});
      }
    } finally {
      document.body.classList.remove('barcode-scanner-active');
      document.documentElement.classList.remove('barcode-scanner-active');
      setTorchOn(false);
      setQrScanning(false);
    }
  }, []);

  // Ensure live camera scanner stops cleanly on close, background, or unmount
  useEffect(() => {
    if (!open) {
      void stopLiveScan();
    }
    return () => {
      void stopLiveScan();
    };
  }, [open, stopLiveScan]);

  useEffect(() => {
    if (!qrScanning) return;
    const onVisChange = () => {
      if (document.visibilityState === 'hidden') {
        void stopLiveScan();
      }
    };
    document.addEventListener('visibilitychange', onVisChange);

    let handle: PluginListenerHandle | null = null;
    if (Capacitor.isNativePlatform()) {
      void CapApp.addListener('appStateChange', ({ isActive }) => {
        if (!isActive) void stopLiveScan();
      }).then((h) => {
        handle = h;
      });
    }

    return () => {
      document.removeEventListener('visibilitychange', onVisChange);
      if (handle) void handle.remove();
    };
  }, [qrScanning, stopLiveScan]);

  // Stop active scan when switching away from Scan QR mode
  useEffect(() => {
    if (mode !== 'qr') {
      void stopLiveScan();
    }
  }, [mode, stopLiveScan]);

  // Register CaptureSheet on Android Back stack when open
  useEffect(() => {
    if (!open) return;
    return pushBackHandler(() => {
      if (previewOpen) {
        setPreviewOpen(false);
        return true;
      }
      if (qrScanning) {
        void stopLiveScan();
        return true;
      }
      void stopLiveScan();
      onClose();
      return true;
    });
  }, [open, previewOpen, qrScanning, stopLiveScan, onClose]);

  const startLiveScan = useCallback(async () => {
    setParsedQr(null);
    if (!Capacitor.isNativePlatform()) {
      showToast('info', 'Live ML Kit camera runs on Android. Use "Scan from Image" on desktop.');
      return;
    }
    setQrBusy(true);
    try {
      const supported = await BarcodeScanner.isSupported();
      if (!supported.supported) {
        throw new Error('Barcode scanning is not supported on this device.');
      }
      const perm = await BarcodeScanner.checkPermissions();
      if (perm.camera !== 'granted') {
        const req = await BarcodeScanner.requestPermissions();
        if (req.camera !== 'granted') {
          throw new Error('Camera permission denied. Enable Camera in Android Settings.');
        }
      }

      document.body.classList.add('barcode-scanner-active');
      document.documentElement.classList.add('barcode-scanner-active');

      scanListenerRef.current = await BarcodeScanner.addListener('barcodesScanned', (event) => {
        const hit = event.barcodes?.[0];
        if (!hit?.rawValue && !hit?.displayValue) return;
        const payload = hit.rawValue ?? hit.displayValue ?? '';
        const parsed = parseScannedPayload(payload, String(hit.format ?? 'QR_CODE'));
        setParsedQr(parsed);
        void stopLiveScan();
      });

      scanErrListenerRef.current = await BarcodeScanner.addListener('scanError', (event) => {
        showToast('error', event.message || 'Scan error occurred.');
      });

      await BarcodeScanner.startScan({ formats: SUPPORTED_BARCODE_FORMATS });
      setQrScanning(true);
    } catch (err) {
      await stopLiveScan();
      showToast('error', friendlyError(err, 'Couldn’t start the QR scanner. Check camera permission and try again.'));
    } finally {
      setQrBusy(false);
    }
  }, [showToast, stopLiveScan]);

  const handleToggleTorch = async () => {
    if (!qrScanning) return;
    try {
      if (Capacitor.isNativePlatform()) {
        const { enabled } = await BarcodeScanner.isTorchEnabled().catch(() => ({ enabled: torchOn }));
        if (enabled) {
          await BarcodeScanner.disableTorch();
          setTorchOn(false);
        } else {
          await BarcodeScanner.enableTorch();
          setTorchOn(true);
        }
      } else {
        setTorchOn((t) => !t);
      }
    } catch (err) {
      showToast('error', friendlyError(err, 'Flashlight isn’t available on this camera.'));
    }
  };

  const handleScanFromImage = async () => {
    setQrBusy(true);
    try {
      if (Capacitor.isNativePlatform()) {
        const photo = await CapCamera.getPhoto({
          source: CameraSource.Photos,
          resultType: CameraResultType.Uri,
          quality: 90,
        });
        if (!photo.path) {
          throw new Error('Could not read the selected image path.');
        }
        const res = await BarcodeScanner.readBarcodesFromImage({
          path: photo.path,
          formats: SUPPORTED_BARCODE_FORMATS,
        });
        const hit = res.barcodes?.[0];
        if (!hit) {
          showToast('info', 'No QR code or barcode found in that image.');
          return;
        }
        setParsedQr(parseScannedPayload(hit.rawValue ?? hit.displayValue ?? '', String(hit.format ?? 'QR_CODE')));
      } else {
        qrImageFallbackRef.current?.click();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/cancel/i.test(msg)) return;
      showToast('error', friendlyError(err, 'Couldn’t read that image. Try another photo.'));
    } finally {
      setQrBusy(false);
    }
  };

  const handleQrImageFallback = async (file: File | null) => {
    if (!file) return;
    setQrBusy(true);
    try {
      // Pure JS fallback using already-installed jsqr for desktop testing
      const jsQR = (await import('jsqr')).default;
      const objUrl = URL.createObjectURL(file);
      const img = await loadImg(objUrl);
      URL.revokeObjectURL(objUrl);
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D unavailable.');
      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, c.width, c.height);
      const code = jsQR(data.data, data.width, data.height);
      if (!code?.data) {
        showToast('info', 'No QR code found in this image.');
        return;
      }
      setParsedQr(parseScannedPayload(code.data, 'QR_CODE'));
    } catch (err) {
      showToast('error', friendlyError(err, 'Couldn’t read that image. Try another photo.'));
    } finally {
      setQrBusy(false);
    }
  };

  const fetchCurrentLocation = useCallback(async (): Promise<GeoStampData | null> => {
    setGeoBusy(true);
    try {
      let lat: number;
      let lng: number;

      if (Capacitor.isNativePlatform()) {
        const perm = await Geolocation.checkPermissions();
        const needsPrompt =
          perm.location === 'prompt' ||
          perm.location === 'prompt-with-rationale' ||
          (perm.location !== 'granted' && perm.coarseLocation !== 'granted');
        if (needsPrompt) {
          const req = await Geolocation.requestPermissions({
            permissions: ['location', 'coarseLocation'],
          });
          if (req.location !== 'granted' && req.coarseLocation !== 'granted') {
            setLocationEnabled(false);
            setGeoData(null);
            showToast(
              'info',
              'Location permission is turned off. Allow it in Settings to add a location stamp.',
              {
                label: 'Open App Settings',
                onAction: () => {
                  void openAppPermissionSettings();
                },
              }
            );
            return null;
          }
        }
        const pos = await Geolocation.getCurrentPosition({
          enableHighAccuracy: true,
          timeout: 10000,
        });
        lat = pos.coords.latitude;
        lng = pos.coords.longitude;
      } else {
        if (!('geolocation' in navigator)) {
          setLocationEnabled(false);
          setGeoData(null);
          showToast(
            'info',
            'Location is turned off on your phone. Turn it on in Settings to add a location stamp.'
          );
          return null;
        }
        const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: true,
            timeout: 10000,
          });
        });
        lat = pos.coords.latitude;
        lng = pos.coords.longitude;
      }

      const label = await resolveReadablePlace(lat, lng);
      const next: GeoStampData = {
        lat,
        lng,
        timestamp: formatStampDateTime(),
        label,
      };
      setGeoData(next);
      return next;
    } catch {
      // Gracefully turn Location Stamp back OFF and offer one-tap Location Settings on Android
      setLocationEnabled(false);
      setGeoData(null);
      showToast(
        'info',
        'Location is turned off on your phone. Turn it on in Settings to add a location stamp.',
        Capacitor.isNativePlatform()
          ? {
              label: 'Open Location Settings',
              onAction: () => {
                void openDeviceLocationSettings();
              },
            }
          : undefined
      );
      return null;
    } finally {
      setGeoBusy(false);
    }
  }, [showToast]);

  const handleToggleLocation = async () => {
    if (locationEnabled) {
      setLocationEnabled(false);
      setGeoData(null);
      showToast('info', 'Location stamp OFF — clean photos.');
      return;
    }
    const fetched = await fetchCurrentLocation();
    if (fetched) {
      setLocationEnabled(true);
      showToast('success', `Location stamp ON (${fetched.label})`);
    }
  };

  // Re-render stamped photo whenever raw photo, geo, or style changes
  useEffect(() => {
    if (!rawPhotoUrl) {
      setStampedResult(null);
      setStampedPreviewUrl(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const stamped = await renderStampedPhoto(
          rawPhotoUrl,
          locationEnabled ? geoData : null,
          locationEnabled ? stampStyle : 'off'
        );
        if (cancelled) {
          URL.revokeObjectURL(stamped.previewUrl);
          return;
        }
        setStampedPreviewUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return stamped.previewUrl;
        });
        const name = `patchup-photo-${Date.now()}.jpg`;
        setStampedResult({
          type: 'preview',
          file: {
            name,
            mimeType: 'image/jpeg',
            data: stamped.blob,
            previewUrl: stamped.previewUrl,
          },
          meta: [
            { label: 'Resolution', value: `${stamped.width}×${stamped.height}` },
            { label: 'Location', value: locationEnabled && geoData ? 'Stamped' : 'Clean' },
          ],
        });
      } catch (err) {
        if (!cancelled) {
          showToast('error', friendlyError(err, 'Couldn’t prepare this photo. Try taking it again.'));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [rawPhotoUrl, geoData, locationEnabled, stampStyle, showToast]);

  // Re-apply scan filter to all queued pages when filter mode changes
  const handleSwitchScanFilter = async (next: ScanFilter) => {
    setScanFilter(next);
    if (scannedPages.length === 0) return;
    setBusy(true);
    try {
      const activeGeo = locationEnabled ? geoData : null;
      const updated = await Promise.all(
        scannedPages.map(async (p) => ({
          ...p,
          filteredUrl: await applyScanFilterToDataUrl(p.rawDataUrl, next, p.rotation, activeGeo),
        }))
      );
      setScannedPages(updated);
    } finally {
      setBusy(false);
    }
  };

  const ingestCapturedDataUrl = useCallback(
    async (dataUrl: string) => {
      let activeGeo = geoData;
      if (locationEnabled && !activeGeo) {
        activeGeo = await fetchCurrentLocation();
      }
      if (mode === 'photo') {
        setRawPhotoUrl(dataUrl);
      } else {
        setBusy(true);
        try {
          const filteredUrl = await applyScanFilterToDataUrl(
            dataUrl,
            scanFilter,
            0,
            locationEnabled ? activeGeo : null
          );
          setScannedPages((prev) => [
            ...prev,
            {
              id: `scan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              rawDataUrl: dataUrl,
              filteredUrl,
              rotation: 0,
            },
          ]);
        } catch (err) {
          showToast('error', friendlyError(err, 'Couldn’t process this scan. Try taking it again.'));
        } finally {
          setBusy(false);
        }
      }
    },
    [mode, locationEnabled, geoData, fetchCurrentLocation, scanFilter, showToast]
  );

  const handleCapture = async (source: 'camera' | 'gallery') => {
    pendingSourceRef.current = source;
    if (Capacitor.isNativePlatform()) {
      try {
        const perm = await CapCamera.checkPermissions();
        if (source === 'camera' && perm.camera !== 'granted') {
          const req = await CapCamera.requestPermissions({ permissions: ['camera'] });
          if (req.camera !== 'granted') {
            showToast('error', 'Camera permission denied. Allow Camera in Android Settings.');
            return;
          }
        }
        const photo = await CapCamera.getPhoto({
          source: source === 'camera' ? CameraSource.Camera : CameraSource.Photos,
          resultType: CameraResultType.DataUrl,
          quality: 90,
          correctOrientation: true,
        });
        if (photo.dataUrl) {
          await ingestCapturedDataUrl(photo.dataUrl);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (/cancel/i.test(msg)) return;
        showToast('error', friendlyError(err, 'Couldn’t open the camera. Check permissions and try again.'));
      }
      return;
    }

    // Browser / desktop fallback
    if (source === 'camera') fileFallbackRef.current?.click();
    else galleryFallbackRef.current?.click();
  };

  const handleFileFallback = (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        void ingestCapturedDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRotateScan = async (id: string) => {
    const target = scannedPages.find((p) => p.id === id);
    if (!target) return;
    const nextRot = (target.rotation + 90) % 360;
    const filteredUrl = await applyScanFilterToDataUrl(
      target.rawDataUrl,
      scanFilter,
      nextRot,
      locationEnabled ? geoData : null
    );
    setScannedPages((prev) =>
      prev.map((p) => (p.id === id ? { ...p, rotation: nextRot, filteredUrl } : p))
    );
  };

  const buildScannerPdfResult = async (): Promise<ToolResult> => {
    if (scannedPages.length === 0) {
      throw new Error('Scan at least one page first.');
    }
    const doc = await PDFDocument.create();
    for (const p of scannedPages) {
      const resp = await fetch(p.filteredUrl);
      const bytes = new Uint8Array(await resp.arrayBuffer());
      const embedded = await doc.embedJpg(bytes);

      // Fit cleanly on A4 preserving orientation
      const isLandscape = embedded.width > embedded.height;
      const pageW = isLandscape ? 842 : 595;
      const pageH = isLandscape ? 595 : 842;
      const margin = 18;
      const scale = Math.min((pageW - margin * 2) / embedded.width, (pageH - margin * 2) / embedded.height);
      const dw = embedded.width * scale;
      const dh = embedded.height * scale;

      const page = doc.addPage([pageW, pageH]);
      page.drawImage(embedded, {
        x: (pageW - dw) / 2,
        y: (pageH - dh) / 2,
        width: dw,
        height: dh,
      });
    }
    const outBytes = await doc.save();
    const copy = new Uint8Array(outBytes.byteLength);
    copy.set(outBytes);
    const blob = new Blob([copy.buffer], { type: 'application/pdf' });
    return {
      type: 'preview',
      file: {
        name: `patchup-scan-${Date.now()}.pdf`,
        mimeType: 'application/pdf',
        data: blob,
        previewUrl: URL.createObjectURL(blob),
      },
      meta: [
        { label: 'Pages', value: String(scannedPages.length) },
        { label: 'Filter', value: scanFilter.toUpperCase() },
      ],
    };
  };

  const handleExportPdf = async (action: 'preview' | 'save' | 'share') => {
    setBuildingPdf(true);
    try {
      const res = await buildScannerPdfResult();
      if (action === 'preview') {
        setPreviewResult((prev) => {
          if (prev?.file?.previewUrl && prev.file.previewUrl !== stampedPreviewUrl) {
            URL.revokeObjectURL(prev.file.previewUrl);
          }
          return res;
        });
        setPreviewOpen(true);
      } else if (action === 'save' && res.file) {
        try {
          const saved = await saveOutputFile(res.file);
          showToast('success', `Saved to ${saved.location}`);
        } finally {
          if (res.file.previewUrl) URL.revokeObjectURL(res.file.previewUrl);
        }
      } else if (action === 'share') {
        try {
          await shareToolOutput({ title: 'Scanned PDF', file: res.file });
        } finally {
          if (res.file?.previewUrl) URL.revokeObjectURL(res.file.previewUrl);
        }
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      showToast('error', friendlyError(err, 'Couldn’t create the PDF. Try again.'));
    } finally {
      setBuildingPdf(false);
    }
  };

  const handlePhotoAction = async (action: 'preview' | 'save' | 'share') => {
    if (!stampedResult?.file) return;
    try {
      if (action === 'preview') {
        setPreviewResult(stampedResult);
        setPreviewOpen(true);
      } else if (action === 'save') {
        const saved = await saveOutputFile(stampedResult.file);
        showToast('success', `Saved to ${saved.location}`);
      } else {
        await shareToolOutput({ title: 'Captured Photo', file: stampedResult.file });
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      showToast('error', friendlyError(err, 'Couldn’t save or share that photo. Try again.'));
    }
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Camera, Document Scanner, and QR Scanner"
      className={`animate-modal-fade fixed inset-0 z-50 flex flex-col pt-safe pb-safe ${
        qrScanning ? 'bg-transparent' : 'wb-bg'
      }`}
    >
      {/* Hidden browser fallbacks */}
      <input
        ref={fileFallbackRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        onChange={(e) => {
          handleFileFallback(e.target.files?.[0] ?? null);
          e.target.value = '';
        }}
      />
      <input
        ref={galleryFallbackRef}
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={(e) => {
          handleFileFallback(e.target.files?.[0] ?? null);
          e.target.value = '';
        }}
      />
      <input
        ref={qrImageFallbackRef}
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={(e) => {
          void handleQrImageFallback(e.target.files?.[0] ?? null);
          e.target.value = '';
        }}
      />

      {/* Top Header + Sleek Pill Location Stamp Toggle / Torch */}
      <div
        className={`safe-px flex h-16 shrink-0 items-center justify-between gap-2 border-b-[1.5px] border-[var(--wb-border)] ${
          qrScanning ? 'border-transparent bg-transparent' : ''
        }`}
      >
        <button
          type="button"
          onClick={() => {
            void stopLiveScan();
            onClose();
          }}
          aria-label="Close camera"
          className={`wb-card-sm wb-press flex h-10 w-10 shrink-0 items-center justify-center rounded-xl wb-ink ${
            qrScanning ? 'barcode-scanner-ui' : ''
          }`}
        >
          <X className="h-5 w-5" />
        </button>

        {mode === 'qr' ? (
          <button
            type="button"
            disabled={!qrScanning}
            onClick={() => void handleToggleTorch()}
            className={`wb-press inline-flex min-h-[38px] items-center gap-1.5 rounded-full border-[1.5px] px-3.5 text-xs font-extrabold transition disabled:opacity-50 ${
              qrScanning ? 'barcode-scanner-ui ' : ''
            }${
              torchOn
                ? 'border-amber-600 bg-amber-300 text-zinc-950 shadow-[2px_2px_0px_var(--wb-shadow)]'
                : 'border-[var(--wb-border)] wb-surface wb-ink shadow-[2px_2px_0px_var(--wb-shadow)]'
            }`}
          >
            {torchOn ? <Flashlight className="h-3.5 w-3.5" /> : <FlashlightOff className="h-3.5 w-3.5" />}
            <span>{torchOn ? 'Torch ON' : 'Torch OFF'}</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={geoBusy}
            onClick={() => void handleToggleLocation()}
            className={`wb-press inline-flex min-h-[38px] items-center gap-1.5 rounded-full border-[1.5px] px-3.5 text-xs font-extrabold transition ${
              locationEnabled
                ? 'border-emerald-700 bg-emerald-400 text-emerald-950 shadow-[2px_2px_0px_var(--wb-shadow)] dark:border-emerald-200 dark:bg-emerald-500/25 dark:text-emerald-200'
                : 'border-[var(--wb-border)] wb-surface wb-muted shadow-[2px_2px_0px_var(--wb-shadow)]'
            }`}
          >
            {geoBusy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : locationEnabled ? (
              <MapPin className="h-3.5 w-3.5" strokeWidth={2.5} />
            ) : (
              <MapPinOff className="h-3.5 w-3.5" strokeWidth={2.2} />
            )}
            <span>Location Stamp: {geoBusy ? '…' : locationEnabled ? 'ON' : 'OFF'}</span>
          </button>
        )}

        <div className="w-10 shrink-0" />
      </div>

      {/* Mode Switcher Pills: Photo | Doc Scanner | Scan QR */}
      <div className={`safe-px shrink-0 py-3 ${qrScanning ? 'bg-transparent' : ''}`}>
        <div className="mx-auto grid max-w-md grid-cols-3 rounded-full border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface-alt)] p-1 shadow-[2px_2px_0px_var(--wb-shadow)]">
          <button
            type="button"
            onClick={() => setMode('photo')}
            className={`flex min-h-[40px] items-center justify-center gap-1 rounded-full px-1 text-[11.5px] font-extrabold transition ${
              mode === 'photo'
                ? 'bg-orange-500 text-white shadow-[1.5px_1.5px_0px_var(--wb-shadow)]'
                : 'wb-muted'
            }`}
          >
            <Camera className="h-3.5 w-3.5" />
            Photo
          </button>
          <button
            type="button"
            onClick={() => setMode('scanner')}
            className={`flex min-h-[40px] items-center justify-center gap-1 rounded-full px-1 text-[11.5px] font-extrabold transition ${
              mode === 'scanner'
                ? 'bg-orange-500 text-white shadow-[1.5px_1.5px_0px_var(--wb-shadow)]'
                : 'wb-muted'
            }`}
          >
            <ScanLine className="h-3.5 w-3.5" />
            Doc Scan
          </button>
          <button
            type="button"
            onClick={() => setMode('qr')}
            className={`flex min-h-[40px] items-center justify-center gap-1 rounded-full px-1 text-[11.5px] font-extrabold transition ${
              mode === 'qr'
                ? 'bg-orange-500 text-white shadow-[1.5px_1.5px_0px_var(--wb-shadow)]'
                : 'wb-muted'
            }`}
          >
            <QrCode className="h-3.5 w-3.5" />
            Scan QR
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="safe-px flex-1 overflow-y-auto pb-6">
        <div className="mx-auto max-w-lg space-y-4">
          {toast && (
            <div
              role="status"
              className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border-[1.5px] px-3.5 py-2.5 text-xs font-bold shadow-[2px_2px_0px_var(--wb-shadow)] ${
                qrScanning ? 'barcode-scanner-ui ' : ''
              }${
                toast.kind === 'error'
                  ? 'border-rose-500 bg-rose-100 text-rose-900 dark:bg-rose-500/20 dark:text-rose-200'
                  : toast.kind === 'success'
                    ? 'border-emerald-600 bg-emerald-100 text-emerald-950 dark:bg-emerald-500/20 dark:text-emerald-200'
                    : 'border-[var(--wb-border)] wb-surface wb-ink'
              }`}
            >
              <span className="flex-1">{toast.msg}</span>
              {toast.actionLabel && toast.onAction && (
                <button
                  type="button"
                  onClick={toast.onAction}
                  className="wb-btn-accent wb-press shrink-0 rounded-full px-3 py-1 text-[11px] font-black"
                >
                  {toast.actionLabel}
                </button>
              )}
            </div>
          )}

          {mode === 'qr' ? (
            /* -------------------- SCAN QR / BARCODE MODE -------------------- */
            qrScanning ? (
              <div className="flex min-h-[60dvh] flex-col items-center justify-between py-6">
                <div className="barcode-scanner-ui rounded-full bg-black/65 px-4 py-1.5 text-xs font-extrabold text-white backdrop-blur-sm">
                  Point at a QR code, UPI QR, or barcode
                </div>

                {/* Live Viewfinder Frame Overlay */}
                <div className="barcode-scanner-ui relative h-64 w-64">
                  <span className="absolute left-0 top-0 h-10 w-10 rounded-tl-2xl border-l-4 border-t-4 border-amber-300" />
                  <span className="absolute right-0 top-0 h-10 w-10 rounded-tr-2xl border-r-4 border-t-4 border-amber-300" />
                  <span className="absolute bottom-0 left-0 h-10 w-10 rounded-bl-2xl border-b-4 border-l-4 border-amber-300" />
                  <span className="absolute bottom-0 right-0 h-10 w-10 rounded-br-2xl border-b-4 border-r-4 border-amber-300" />
                  <span className="absolute inset-x-4 top-1/2 h-0.5 -translate-y-1/2 bg-orange-400/90 shadow-[0_0_12px_rgba(249,115,22,0.9)]" />
                </div>

                <div className="barcode-scanner-ui flex gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleScanFromImage()}
                    className="wb-card-sm wb-press inline-flex h-11 items-center gap-1.5 rounded-full px-4 text-xs font-extrabold wb-ink"
                  >
                    <ImageIcon className="h-4 w-4 text-orange-500" />
                    Scan from Image
                  </button>
                  <button
                    type="button"
                    onClick={() => void stopLiveScan()}
                    className="wb-btn-dark wb-press inline-flex h-11 items-center gap-1.5 rounded-full px-5 text-xs font-extrabold"
                  >
                    Stop Scan
                  </button>
                </div>
              </div>
            ) : parsedQr ? (
              <QrScanResultCard
                parsed={parsedQr}
                onScanAgain={() => {
                  setParsedQr(null);
                  void startLiveScan();
                }}
                onNotify={showToast}
              />
            ) : (
              <div className="wb-card wb-stripes flex flex-col items-center justify-center gap-4 rounded-3xl px-6 py-12 text-center">
                <div className="flex h-16 w-16 -rotate-3 items-center justify-center rounded-2xl border-[2px] border-[var(--wb-border)] bg-amber-300 text-zinc-950 shadow-[3px_3px_0px_var(--wb-shadow)]">
                  <QrCode className="h-7 w-7" strokeWidth={2.3} />
                </div>
                <div>
                  <h2 className="text-lg font-black wb-ink">Smart QR &amp; Barcode Scanner</h2>
                  <p className="mt-1 max-w-xs text-xs font-medium wb-muted">
                    Instantly extracts Indian UPI payments, Wi-Fi passwords, URLs, vCards, and
                    product barcodes 100% offline.
                  </p>
                </div>
                <div className="flex w-full max-w-xs flex-col gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={qrBusy}
                    onClick={() => void startLiveScan()}
                    className="wb-btn-accent wb-press flex h-12 items-center justify-center gap-2 rounded-2xl text-sm font-black disabled:opacity-50"
                  >
                    {qrBusy ? <Loader2 className="h-4.5 w-4.5 animate-spin" /> : <QrCode className="h-4.5 w-4.5" />}
                    Start Live Scan
                  </button>
                  <button
                    type="button"
                    disabled={qrBusy}
                    onClick={() => void handleScanFromImage()}
                    className="wb-card-sm wb-press flex h-11 items-center justify-center gap-2 rounded-2xl text-xs font-extrabold wb-ink disabled:opacity-50"
                  >
                    <ImageIcon className="h-4 w-4 text-orange-500" />
                    Scan from Image
                  </button>
                </div>
              </div>
            )
          ) : mode === 'photo' ? (
            /* -------------------- PHOTO MODE -------------------- */
            <div className="space-y-4">
              {stampedPreviewUrl ? (
                <>
                  <div className="wb-card overflow-hidden rounded-3xl bg-zinc-950 p-1.5">
                    <img
                      src={stampedPreviewUrl}
                      alt="Captured preview"
                      className="mx-auto max-h-[52dvh] rounded-2xl object-contain"
                    />
                  </div>

                  {locationEnabled && geoData && (
                    <div className="wb-surface-alt flex flex-wrap items-center justify-between gap-2 rounded-2xl border-[1.5px] border-[var(--wb-border)] px-3.5 py-2.5">
                      <span className="truncate text-[11px] font-bold wb-muted">
                        📍 {geoData.label} • {geoData.timestamp}
                      </span>
                      <div className="flex gap-1">
                        {(['pill', 'bar', 'off'] as const).map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => setStampStyle(s)}
                            className={`rounded-lg border px-2 py-1 text-[10.5px] font-bold capitalize ${
                              stampStyle === s
                                ? 'border-[var(--wb-border)] bg-orange-500 text-white'
                                : 'border-[var(--wb-border)] wb-surface wb-muted'
                            }`}
                          >
                            {s}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => void handlePhotoAction('preview')}
                      className="wb-btn-dark wb-press flex h-11 items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold"
                    >
                      <Eye className="h-4 w-4" /> View
                    </button>
                    <button
                      type="button"
                      onClick={() => void handlePhotoAction('save')}
                      className="wb-btn-accent wb-press flex h-11 items-center justify-center gap-1.5 rounded-xl text-xs font-black"
                    >
                      <Download className="h-4 w-4" /> Save
                    </button>
                    <button
                      type="button"
                      onClick={() => void handlePhotoAction('share')}
                      className="wb-card-sm wb-press flex h-11 items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold wb-ink"
                    >
                      <Share2 className="h-4 w-4 text-blue-500" /> Share
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setRawPhotoUrl(null)}
                    className="wb-card-sm wb-press flex h-10 w-full items-center justify-center gap-1.5 rounded-xl text-xs font-bold wb-muted"
                  >
                    Retake / Capture another
                  </button>
                </>
              ) : (
                <div className="wb-card wb-stripes flex flex-col items-center justify-center gap-4 rounded-3xl px-6 py-14 text-center">
                  <div className="flex h-16 w-16 -rotate-3 items-center justify-center rounded-2xl border-[2px] border-[var(--wb-border)] bg-orange-400 text-zinc-950 shadow-[3px_3px_0px_var(--wb-shadow)]">
                    <Camera className="h-7 w-7" strokeWidth={2.3} />
                  </div>
                  <div>
                    <h2 className="text-lg font-black wb-ink">Quick Photo Capture</h2>
                    <p className="mt-1 max-w-xs text-xs font-medium wb-muted">
                      {locationEnabled
                        ? 'Location Stamp is ON — GPS coordinates & time will be embedded cleanly.'
                        : '100% offline. Clean capture with zero location data attached.'}
                    </p>
                  </div>
                  <div className="flex w-full max-w-xs gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => void handleCapture('camera')}
                      className="wb-btn-accent wb-press flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl text-sm font-black"
                    >
                      <Camera className="h-4.5 w-4.5" /> Open Camera
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCapture('gallery')}
                      aria-label="Pick from gallery"
                      className="wb-card-sm wb-press flex h-12 w-12 items-center justify-center rounded-2xl wb-ink"
                    >
                      <ImageIcon className="h-5 w-5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* -------------------- DOC SCANNER MODE -------------------- */
            <div className="space-y-4">
              {/* Filter Bar */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex gap-1.5">
                  {(
                    [
                      { id: 'magic', label: 'Magic Color' },
                      { id: 'bw', label: 'B&W Scan' },
                      { id: 'original', label: 'Original' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => void handleSwitchScanFilter(f.id)}
                      className={`wb-press rounded-full border-[1.5px] border-[var(--wb-border)] px-3 py-1.5 text-[11px] font-bold ${
                        scanFilter === f.id
                          ? 'bg-amber-300 text-zinc-950 shadow-[1.5px_1.5px_0px_var(--wb-shadow)]'
                          : 'wb-surface wb-muted'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <span className="text-[11px] font-extrabold tabular-nums wb-muted">
                  {scannedPages.length} {scannedPages.length === 1 ? 'page' : 'pages'}
                </span>
              </div>

              {/* Framing Guide Empty State */}
              {scannedPages.length === 0 ? (
                <div className="wb-card relative flex flex-col items-center justify-center gap-4 overflow-hidden rounded-3xl px-6 py-12 text-center">
                  {/* Document Corner Framing Guides */}
                  <div className="pointer-events-none absolute inset-4">
                    <span className="absolute left-0 top-0 h-7 w-7 rounded-tl-xl border-l-[3px] border-t-[3px] border-orange-500" />
                    <span className="absolute right-0 top-0 h-7 w-7 rounded-tr-xl border-r-[3px] border-t-[3px] border-orange-500" />
                    <span className="absolute bottom-0 left-0 h-7 w-7 rounded-bl-xl border-b-[3px] border-l-[3px] border-orange-500" />
                    <span className="absolute bottom-0 right-0 h-7 w-7 rounded-br-xl border-b-[3px] border-r-[3px] border-orange-500" />
                  </div>
                  <FileText className="h-10 w-10 text-orange-500" strokeWidth={2} />
                  <div>
                    <h2 className="text-base font-black wb-ink">Multi-Page Doc Scanner</h2>
                    <p className="mt-1 max-w-xs text-xs font-medium wb-muted">
                      Snap receipts, notes, or IDs. Enhance contrast offline and export as one PDF.
                    </p>
                  </div>
                  <div className="flex w-full max-w-xs gap-2.5">
                    <button
                      type="button"
                      onClick={() => void handleCapture('camera')}
                      className="wb-btn-accent wb-press flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl text-sm font-black"
                    >
                      <ScanLine className="h-4.5 w-4.5" /> Scan Page
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCapture('gallery')}
                      aria-label="Import page image"
                      className="wb-card-sm wb-press flex h-12 w-12 items-center justify-center rounded-2xl wb-ink"
                    >
                      <ImageIcon className="h-5 w-5" />
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Scanned Page Queue Grid */}
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {scannedPages.map((pg, idx) => (
                      <div key={pg.id} className="wb-card-sm flex flex-col rounded-2xl p-2">
                        <div className="relative aspect-[3/4] overflow-hidden rounded-xl border border-[var(--wb-border)] bg-white">
                          <img
                            src={pg.filteredUrl}
                            alt={`Scanned page ${idx + 1}`}
                            className="h-full w-full object-contain"
                          />
                          <span className="absolute left-1.5 top-1.5 rounded-md border border-[var(--wb-border)] bg-amber-300 px-1.5 py-0.5 text-[10px] font-black text-zinc-950">
                            {idx + 1}
                          </span>
                        </div>
                        <div className="mt-1.5 grid grid-cols-2 gap-1">
                          <button
                            type="button"
                            onClick={() => void handleRotateScan(pg.id)}
                            aria-label="Rotate page"
                            className="wb-surface-alt flex h-8 items-center justify-center rounded-lg border border-[var(--wb-border)] wb-ink"
                          >
                            <RotateCw className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setScannedPages((prev) => prev.filter((x) => x.id !== pg.id))
                            }
                            aria-label="Remove page"
                            className="flex h-8 items-center justify-center rounded-lg border border-[var(--wb-border)] bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}

                    <button
                      type="button"
                      onClick={() => void handleCapture('camera')}
                      className="wb-stripes wb-press flex min-h-[170px] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[var(--wb-border)] p-3"
                    >
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl border-[1.5px] border-[var(--wb-border)] bg-orange-400 text-zinc-950">
                        <Plus className="h-5 w-5" />
                      </div>
                      <span className="text-xs font-black wb-ink">Add Page</span>
                    </button>
                  </div>

                  {busy && (
                    <div className="flex items-center justify-center gap-2 text-xs font-bold wb-muted">
                      <Loader2 className="h-4 w-4 animate-spin text-orange-500" />
                      Enhancing scan...
                    </div>
                  )}

                  {/* Save as PDF / Preview / Share */}
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      disabled={buildingPdf}
                      onClick={() => void handleExportPdf('preview')}
                      className="wb-btn-dark wb-press flex h-12 items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold disabled:opacity-50"
                    >
                      <Eye className="h-4 w-4" /> Preview
                    </button>
                    <button
                      type="button"
                      disabled={buildingPdf}
                      onClick={() => void handleExportPdf('save')}
                      className="wb-btn-accent wb-press flex h-12 items-center justify-center gap-1.5 rounded-xl text-xs font-black disabled:opacity-50"
                    >
                      {buildingPdf ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Download className="h-4 w-4" />
                      )}
                      Save PDF
                    </button>
                    <button
                      type="button"
                      disabled={buildingPdf}
                      onClick={() => void handleExportPdf('share')}
                      className="wb-card-sm wb-press flex h-12 items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold wb-ink disabled:opacity-50"
                    >
                      <Share2 className="h-4 w-4 text-blue-500" /> Share
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Shared In-App Preview Modal for both Photos & Scanned PDFs */}
      <OutputPreviewModal
        open={previewOpen}
        title={mode === 'scanner' ? 'Scanned PDF' : 'Captured Photo'}
        result={previewResult}
        onClose={() => setPreviewOpen(false)}
        onSave={
          previewResult?.file
            ? () => {
                void saveOutputFile(previewResult.file!)
                  .then((saved) => showToast('success', `Saved to ${saved.location}`))
                  .catch((err) => showToast('error', friendlyError(err, 'Couldn’t save this file. Check phone storage and try again.')));
              }
            : undefined
        }
        onShare={
          previewResult?.file
            ? () => {
                void shareToolOutput({ title: previewResult.file!.name, file: previewResult.file })
                  .catch((err) => {
                    if (err instanceof Error && err.name === 'AbortError') return;
                    showToast('error', friendlyError(err, 'Couldn’t share this file right now.'));
                  });
              }
            : undefined
        }
      />
    </div>
  );
}
