import { useEffect, useRef, useState } from "react";
import { CameraIcon, CheckCircleIcon, UploadIcon } from "@/components/ui/icons";
import { askCamera, cameraState, markDeviceReady } from "@/lib/device-access";

const CAMERA_TEXT = {
    granted: { tone: "ok", text: "Camera allowed. You can photograph bills inside XPNS." },
    denied: { tone: "bad", text: "Camera blocked. To allow it, tap the lock or settings icon next to the address, choose Camera, then Allow. You can still use the phone's camera app." },
    unavailable: { tone: "bad", text: "This browser or address cannot open a camera inside XPNS (it needs a secure https:// address). Taking a photo will open the phone's camera app instead." },
};

/**
 * The two kinds of access XPNS needs on a phone: the camera, asked with the phone's own prompt,
 * and photos and files, which open through the phone's own picker (Google Photos, Files, Drive).
 */
export function DeviceAccess() {
    const [camera, setCamera] = useState(null);
    const [asking, setAsking] = useState(false);
    const [photos, setPhotos] = useState(null);
    const picker = useRef(null);
    useEffect(() => {
        void cameraState().then((state) => { setCamera(state === "prompt" ? null : state); });
        markDeviceReady();
    }, []);
    async function allowCamera() {
        setAsking(true);
        setCamera(await askCamera());
        setAsking(false);
    }
    const cam = camera ? CAMERA_TEXT[camera] : null;
    return (<div className="grid gap-4 sm:grid-cols-2">
      <section className="rounded-xl border border-line bg-surface p-5">
        <span className="flex size-10 items-center justify-center rounded-lg bg-accent-soft text-accent">
          <CameraIcon />
        </span>
        <h3 className="mt-3 text-base font-bold">Camera</h3>
        <p className="mt-1 text-sm text-muted">Photograph a bill straight into XPNS. Your phone asks once.</p>
        {camera === "granted" ? null : (<button type="button" disabled={asking || camera === "unavailable"} onClick={() => void allowCamera()} className="btn-primary mt-4 inline-flex h-10 items-center rounded-lg px-4 text-sm font-semibold disabled:cursor-not-allowed">
            {asking ? "Waiting for your answer…" : camera === "denied" ? "Ask again" : "Allow camera"}
          </button>)}
        {cam ? <Status tone={cam.tone}>{cam.text}</Status> : null}
      </section>

      <section className="rounded-xl border border-line bg-surface p-5">
        <span className="flex size-10 items-center justify-center rounded-lg bg-accent-soft text-accent">
          <UploadIcon />
        </span>
        <h3 className="mt-3 text-base font-bold">Photos and files</h3>
        <p className="mt-1 text-sm text-muted">
          Bills already on your phone open through its own picker: Google Photos, Files, Drive or the gallery. XPNS only sees the picture you choose.
        </p>
        <button type="button" onClick={() => picker.current?.click()} className="mt-4 inline-flex h-10 items-center rounded-lg border border-line-strong px-4 text-sm font-semibold hover:bg-sunken">
          {photos ? "Try again" : "Open my photos"}
        </button>
        <input ref={picker} type="file" accept="image/*,application/pdf" className="sr-only" onChange={(e) => {
            // Only to show the picker works: nothing is uploaded from here.
            setPhotos(e.target.files?.[0]?.name ?? null);
            e.target.value = "";
        }}/>
        {photos ? <Status tone="ok">{`Photos work: you picked “${photos}”. Nothing was uploaded.`}</Status> : null}
      </section>
    </div>);
}

function Status({ tone, children }) {
    return (<p className={`mt-3 flex gap-2 text-[13px] ${tone === "ok" ? "text-success" : "text-[#b45f08]"}`}>
      {tone === "ok" ? <CheckCircleIcon width={16} height={16} className="mt-px shrink-0"/> : null}
      <span>{children}</span>
    </p>);
}
