import { Camera, CameraOff, Flashlight } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { Html5Qrcode } from "html5-qrcode";
import { unlockScanAudio } from "@/lib/pos/scannerSync";
import { Btn } from "../ui";

export function CameraCapture({ onScan }: { onScan: (code: string) => void }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const scanner = useRef<Html5Qrcode | null>(null);
  const callback = useRef(onScan);
  callback.current = onScan;
  const mounted = useRef(true);
  const [active, setActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [torch, setTorch] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const last = useRef({ code: "", at: 0 });
  const stop = async () => {
    const instance = scanner.current;
    if (instance?.isScanning) {
      try {
        await instance.stop();
        instance.clear();
      } catch {
        /* Already stopped. */
      }
    }
    if (mounted.current) {
      setActive(false);
      setTorch(false);
      setTorchSupported(false);
    }
  };
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const instance = scanner.current;
      if (instance?.isScanning)
        void instance
          .stop()
          .then(() => instance.clear())
          .catch(() => {});
    };
  }, []);
  const start = async () => {
    // This runs inside the tap on the camera button, so the browser allows us to unlock sound now.
    unlockScanAudio();
    if (busy || active) return;
    setBusy(true);
    setError("");
    try {
      if (!navigator.mediaDevices?.getUserMedia)
        throw new Error("Η κάμερα χρειάζεται ασφαλή σύνδεση και άδεια πρόσβασης.");
      const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import("html5-qrcode");
      if (!mounted.current) return;
      const instance = new Html5Qrcode(id, {
        formatsToSupport: [
          Html5QrcodeSupportedFormats.EAN_13,
          Html5QrcodeSupportedFormats.EAN_8,
          Html5QrcodeSupportedFormats.UPC_A,
          Html5QrcodeSupportedFormats.UPC_E,
          Html5QrcodeSupportedFormats.CODE_128,
          Html5QrcodeSupportedFormats.CODE_39,
        ],
        verbose: false,
      });
      scanner.current = instance;
      await instance.start(
        { facingMode: "environment" },
        {
          fps: 10,
          qrbox: (width, height) => ({
            width: Math.min(width - 20, 280),
            height: Math.min(height - 20, 140),
          }),
        },
        (code) => {
          const now = Date.now();
          if (code === last.current.code && now - last.current.at < 1400) return;
          last.current = { code, at: now };
          callback.current(code);
        },
        () => {},
      );
      if (!mounted.current) {
        await instance.stop();
        instance.clear();
        return;
      }
      setActive(true);
      const capabilities = instance.getRunningTrackCapabilities() as MediaTrackCapabilities & {
        torch?: boolean;
      };
      setTorchSupported(Boolean(capabilities.torch));
    } catch (err) {
      await stop();
      if (mounted.current)
        setError(
          err instanceof Error
            ? err.message
            : "Δεν επιτρέπεται πρόσβαση στην κάμερα. Ελέγξτε την άδεια κάμερας.",
        );
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  const toggleTorch = async () => {
    try {
      await scanner.current?.applyVideoConstraints({
        advanced: [{ torch: !torch } as MediaTrackConstraintSet],
      });
      setTorch(!torch);
    } catch {
      setError("Ο φακός δεν είναι διαθέσιμος.");
    }
  };
  return (
    <div className="space-y-2">
      <div className="min-h-40 overflow-hidden rounded-lg border border-border bg-muted">
        <div id={id} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Btn
          variant="outline"
          disabled={busy}
          onClick={() => {
            void (active ? stop() : start());
          }}
        >
          {active ? <CameraOff className="size-5" /> : <Camera className="size-5" />}
          {busy ? "Άνοιγμα κάμερας…" : active ? "Κλείσιμο κάμερας" : "Ενεργοποίηση κάμερας"}
        </Btn>
        {torchSupported && (
          <Btn
            variant="outline"
            size="icon"
            title="Φακός"
            aria-label="Φακός"
            aria-pressed={torch}
            onClick={() => {
              void toggleTorch();
            }}
          >
            <Flashlight className="size-5" />
          </Btn>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
