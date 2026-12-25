import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, Check, Copy, ExternalLink, Image as ImageIcon } from 'lucide-react';
import {
  decodeQrFromCanvas,
  parseScannedQrPayload,
  scanQrFromImageFile,
  type QrScanOutput,
} from '../../engines/qrScannerEngine';
import { copyTextToClipboard } from '../../lib/native';
import { resolveFileMimeType } from '../../lib/shareIntentHandler';
import type { CustomToolProps } from '../../types/tool';

export default function QrScannerTool({ initialFiles, onResult }: CustomToolProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  const [scanning, setScanning] = useState(false);
  const [scanned, setScanned] = useState<QrScanOutput | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScanning(false);
  }, []);

  useEffect(() => stopCamera, [stopCamera]);

  const handleDecoded = useCallback(
    (payload: QrScanOutput) => {
      stopCamera();
      setScanned(payload);
      setError(null);
      onResult?.({
        type: 'text',
        filename: 'scanned-qr.txt',
        text: payload.wifi
          ? `Wi-Fi Network: ${payload.wifi.ssid}\nPassword: ${payload.wifi.password}\nSecurity: ${payload.wifi.security}`
          : payload.raw,
        meta: [
          { label: 'Type', value: payload.wifi ? 'Wi-Fi' : payload.isUrl ? 'URL' : 'Text' },
          { label: 'Length', value: `${payload.raw.length} ch` },
        ],
      });
    },
    [onResult, stopCamera]
  );

  const scanGalleryFile = useCallback(
    async (file: File | null) => {
      if (!file) return;
      setError(null);
      try {
        const res = await scanQrFromImageFile(file);
        if (res) {
          handleDecoded(res);
        } else {
          setError('No QR code found in this image.');
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to scan image.');
      }
    },
    [handleDecoded]
  );

  useEffect(() => {
    const first = initialFiles?.[0];
    if (first && resolveFileMimeType(first.name, first.type).startsWith('image/')) {
      void scanGalleryFile(first);
    }
  }, [initialFiles, scanGalleryFile]);

  const startCamera = async () => {
    setError(null);
    setScanned(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play();
      setScanning(true);

      const tick = () => {
        const v = videoRef.current;
        const c = canvasRef.current;
        if (!v || !c || !streamRef.current) return;
        if (v.readyState === v.HAVE_ENOUGH_DATA) {
          c.width = v.videoWidth;
          c.height = v.videoHeight;
          const ctx = c.getContext('2d');
          if (ctx) {
            ctx.drawImage(v, 0, 0, c.width, c.height);
            const raw = decodeQrFromCanvas(c);
            if (raw) {
              handleDecoded(parseScannedQrPayload(raw));
              return;
            }
          }
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      setError('Camera permission denied or unavailable. Try picking a QR image from your gallery.');
      stopCamera();
    }
  };

  const handleCopy = async (text: string) => {
    try {
      await copyTextToClipboard(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to copy to clipboard.');
    }
  };

  return (
    <div className="space-y-4">
      <input
        ref={galleryRef}
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={(e) => {
          void scanGalleryFile(e.target.files?.[0] ?? null);
          e.target.value = '';
        }}
      />

      <div className="grid grid-cols-2 gap-2.5">
        {scanning ? (
          <button
            type="button"
            onClick={stopCamera}
            className="wb-card-sm wb-press flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-rose-200 text-xs font-extrabold text-rose-950"
          >
            <CameraOff className="h-4 w-4" /> Stop Camera
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void startCamera()}
            className="wb-btn-accent wb-press flex min-h-[48px] items-center justify-center gap-2 rounded-xl text-xs font-black"
          >
            <Camera className="h-4 w-4" /> Live Camera
          </button>
        )}
        <button
          type="button"
          onClick={() => galleryRef.current?.click()}
          className="wb-card-sm wb-press flex min-h-[48px] items-center justify-center gap-2 rounded-xl text-xs font-bold wb-ink"
        >
          <ImageIcon className="h-4 w-4 text-orange-500" /> Scan Image
        </button>
      </div>

      {/* Live viewfinder */}
      <div className={`relative overflow-hidden rounded-2xl border-[1.5px] border-[var(--wb-border)] bg-zinc-950 ${scanning ? 'block' : 'hidden'}`}>
        <video ref={videoRef} playsInline muted className="block max-h-72 w-full object-cover" />
        <canvas ref={canvasRef} className="hidden" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 h-44 w-44 -translate-x-1/2 -translate-y-1/2 rounded-2xl border-2 border-amber-400 shadow-[0_0_0_999px_rgba(0,0,0,0.35)]"
        />
      </div>

      {error && (
        <div className="rounded-xl border-[1.5px] border-rose-500 bg-rose-100 px-3 py-2 text-xs font-bold text-rose-800 dark:bg-rose-500/15 dark:text-rose-200">
          {error}
        </div>
      )}

      {scanned && (
        <div className="wb-surface-alt space-y-3 rounded-2xl border-[1.5px] border-[var(--wb-border)] p-4">
          {scanned.wifi ? (
            <div className="space-y-1 text-xs wb-ink">
              <div className="text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                Wi-Fi Credentials Found
              </div>
              <p><strong>Network:</strong> {scanned.wifi.ssid}</p>
              <p><strong>Password:</strong> <span className="font-mono">{scanned.wifi.password || '(none)'}</span></p>
              <p><strong>Security:</strong> {scanned.wifi.security}</p>
            </div>
          ) : (
            <p className="break-all font-mono text-xs font-bold wb-ink">{scanned.raw}</p>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void handleCopy(scanned.wifi?.password || scanned.raw)}
              className="wb-card-sm wb-press flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl text-xs font-bold wb-ink"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {scanned.wifi ? 'Copy Password' : 'Copy'}
            </button>
            {scanned.isUrl && (
              <a
                href={scanned.raw}
                target="_blank"
                rel="noreferrer"
                className="wb-btn-dark wb-press flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl text-xs font-bold"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Open Link
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
