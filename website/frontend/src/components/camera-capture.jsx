import { useEffect, useRef, useState } from "react";

/**
 * A live camera inside XPNS: the back camera fills the screen, one tap takes the bill.
 * If the camera cannot open here (blocked, or no secure address), onFallback opens the phone's
 * own camera app instead, so taking a photo always works.
 */
export function CameraCapture({ onCapture, onClose, onFallback }) {
    const video = useRef(null);
    const [error, setError] = useState(null);
    const [ready, setReady] = useState(false);
    useEffect(() => {
        let stream = null;
        let cancelled = false;
        void (async () => {
            try {
                stream = await navigator.mediaDevices.getUserMedia({
                    // The sharpest the back camera gives: small print on a bill needs it.
                    video: { facingMode: { ideal: "environment" }, width: { ideal: 3840 }, height: { ideal: 2160 } },
                    audio: false,
                });
                if (cancelled) {
                    for (const t of stream.getTracks())
                        t.stop();
                    return;
                }
                if (video.current) {
                    video.current.srcObject = stream;
                    await video.current.play();
                    setReady(true);
                }
            }
            catch (err) {
                setError(err instanceof DOMException && err.name === "NotAllowedError"
                    ? "The camera is blocked for XPNS. Allow it from the lock or settings icon next to the address, or use the phone's camera app."
                    : "The camera could not start here. Use the phone's camera app instead.");
            }
        })();
        return () => {
            cancelled = true;
            for (const t of stream?.getTracks() ?? [])
                t.stop();
        };
    }, []);
    useEffect(() => {
        const onKey = (e) => {
            if (e.key === "Escape")
                onClose();
        };
        window.addEventListener("keydown", onKey);
        return () => { window.removeEventListener("keydown", onKey); };
    }, [onClose]);
    function shoot() {
        const v = video.current;
        if (!v?.videoWidth)
            return;
        const canvas = document.createElement("canvas");
        canvas.width = v.videoWidth;
        canvas.height = v.videoHeight;
        canvas.getContext("2d")?.drawImage(v, 0, 0);
        canvas.toBlob((blob) => {
            if (blob)
                onCapture(new File([blob], `bill-${new Date().toISOString().replace(/[:.]/g, "-")}.jpg`, { type: "image/jpeg" }));
        }, "image/jpeg", 0.92);
    }
    return (<div role="dialog" aria-modal="true" aria-label="Take a photo of the bill" className="fixed inset-0 z-50 flex flex-col bg-black text-white">
      <div className="flex items-center justify-between px-4 py-3">
        <button type="button" onClick={onClose} className="h-10 rounded-lg px-3 text-sm font-semibold text-white/85 hover:bg-white/10">
          Cancel
        </button>
        <button type="button" onClick={onFallback} className="h-10 rounded-lg px-3 text-sm text-white/70 underline-offset-4 hover:underline">
          Use phone camera app
        </button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center">
        <video ref={video} playsInline muted className="max-h-full max-w-full object-contain"/>
        {ready ? (<div aria-hidden="true" className="pointer-events-none absolute inset-[8%] rounded-lg border-2 border-white/50"/>) : null}
        {error ? (<div className="absolute inset-x-6 top-1/3 rounded-xl bg-surface p-5 text-sm text-foreground">
            <p>{error}</p>
            <button type="button" onClick={onFallback} className="btn-primary mt-4 inline-flex h-10 items-center rounded-lg px-4 font-semibold">
              Open the camera app
            </button>
          </div>) : !ready ? <p className="absolute text-sm text-white/70">Starting the camera…</p> : null}
      </div>
      <div className="flex items-center justify-center px-4 pb-8 pt-4">
        <p className="absolute left-4 hidden text-xs text-white/60 sm:block">Fit the whole bill inside the frame.</p>
        <button type="button" aria-label="Take the photo" disabled={!ready} onClick={shoot} className="size-[72px] rounded-full border-4 border-white bg-white/20 disabled:opacity-40"/>
      </div>
    </div>);
}
