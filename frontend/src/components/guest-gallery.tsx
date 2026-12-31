"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDownToLine, ArrowLeft, Camera, Check, LoaderCircle, LockKeyhole, MessageCircle, RefreshCw, Upload, X } from "lucide-react";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { API_URL, apiFetch, apiJson } from "@/lib/api";

type GuestMedia = { id: string; originalFilename: string; s3Url: string; thumbnailUrl?: string | null; mediaType?: string };
type EventInfo = { id: string; title: string; coupleNames: string; marriageDate: string; coverImageUrl?: string | null };
type MatchResult = { matched: boolean; clusterId?: string; label?: string; similarity?: number; matches: GuestMedia[]; reason?: string };

export function GuestGallery({ eventSlug, shareToken }: { eventSlug: string; shareToken: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [event, setEvent] = useState<EventInfo | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [image, setImage] = useState<File | null>(null);
  const [matches, setMatches] = useState<GuestMedia[]>([]);
  const [clusterId, setClusterId] = useState("");
  const [label, setLabel] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [guestName, setGuestName] = useState("");
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [enrollmentId, setEnrollmentId] = useState("");
  const [shareLink, setShareLink] = useState("");
  const [shareLoaded, setShareLoaded] = useState(false);
  const [consent, setConsent] = useState(false);

  const stopCamera = useCallback(() => {
    stream?.getTracks().forEach((track) => track.stop());
    setStream(null);
    setCameraOpen(false);
  }, [stream]);

  useEffect(() => {
    let active = true;
    apiFetch<{ event: EventInfo }>(`/events/${encodeURIComponent(eventSlug)}`)
      .then(({ event: eventInfo }) => { if (active) setEvent(eventInfo); })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : "This gallery could not be found."); });
    return () => { active = false; };
  }, [eventSlug]);

  useEffect(() => {
    if (!shareToken) return;
    let active = true;
    apiFetch<{ media: GuestMedia[] }>(`/guest-share/${encodeURIComponent(shareToken)}`)
      .then(({ media: items }) => { if (active) { setMatches(items); setShareLoaded(true); setNotice("Your private gallery link is open."); } })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : "This gallery link has expired."); });
    return () => { active = false; };
  }, [shareToken]);

  useEffect(() => {
    if (videoRef.current && stream) videoRef.current.srcObject = stream;
  }, [stream, cameraOpen]);

  useEffect(() => () => { stream?.getTracks().forEach((track) => track.stop()); }, [stream]);

  async function openCamera() {
    setError("");
    try {
      const currentStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
      setStream(currentStream);
      setCameraOpen(true);
    } catch (cause) {
      setError(cause instanceof Error ? `Camera access is unavailable: ${cause.message}` : "Camera access was denied.");
    }
  }

  function captureSelfie() {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setError("The camera is still starting. Try again in a moment.");
      return;
    }
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 1200 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (blob) setImage(new File([blob], "guest-selfie.jpg", { type: "image/jpeg" }));
      stopCamera();
    }, "image/jpeg", .88);
  }

  function chooseFile(event: React.ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0];
    if (selected) {
      if (!["image/jpeg", "image/png", "image/webp"].includes(selected.type) || selected.size > 6_000_000) {
        setError("Choose a JPEG, PNG or WebP selfie under 6 MB.");
        event.target.value = "";
        return;
      }
      setImage(selected);
      setError("");
    }
  }

  async function registerGuest(eventTarget: React.FormEvent<HTMLFormElement>) {
    eventTarget.preventDefault();
    setError("");
    setLoading(true);
    try {
      const { enrollmentId: id } = await apiFetch<{ enrollmentId: string }>(
        `/events/${encodeURIComponent(eventSlug)}/guest-enrollment`,
        apiJson("POST", { guestName, whatsappNumber }),
      );
      setEnrollmentId(id);
      setNotice("Registration saved. Your selfie will be used only to look for photos in this event.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Guest registration could not be completed.");
    } finally {
      setLoading(false);
    }
  }

  async function matchSelfie() {
    if (!image || !enrollmentId || !consent) return;
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const optimized = await resizeImage(image);
      const imageBase64 = await fileToBase64(optimized);
      const result = await apiFetch<MatchResult>(`/events/${encodeURIComponent(eventSlug)}/match-selfie`, apiJson("POST", { imageBase64, enrollmentId, consent: true }));
      if (!result.matched) {
        setMatches([]);
        setError(result.reason ?? "We couldn't find a confident match. Try a clear, front-facing photo.");
        setClusterId("");
        return;
      }
      setMatches(result.matches);
      setClusterId(result.clusterId ?? "");
      setLabel(result.label ?? "Your gallery");
      setShareLoaded(false);
      setShareLink("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The matching service could not complete your request.");
    } finally {
      setLoading(false);
    }
  }

  async function sendGallery() {
    setError("");
    setNotice("");
    try {
      const result = await apiFetch<{ driveShareLink: string; whatsappQueued: boolean; warning?: string }>(
        `/events/${encodeURIComponent(eventSlug)}/guest-delivery`,
        apiJson("POST", { guestName, whatsappNumber, clusterId, enrollmentId }),
      );
      setShareLink(result.driveShareLink);
      setNotice(result.warning ?? (result.whatsappQueued ? "Your private link is ready and a WhatsApp delivery has been queued." : "Your private gallery link is ready. WhatsApp is not configured for this studio yet."));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "WhatsApp delivery could not be queued.");
    }
  }

  const activeShareToken = shareToken || new URL(shareLink || "http://localhost").searchParams.get("share") || "";
  const shareUrl = activeShareToken ? `${API_URL}/api/guest-share/${encodeURIComponent(activeShareToken)}/download.zip` : "";

  return (
    <main className="min-h-screen bg-black">
      <SiteHeader />
      <section className="px-5 pb-20 pt-32 sm:px-8 lg:px-14">
        <div className="mx-auto max-w-[1180px]">
          <Link href="/" className="inline-flex items-center gap-2 text-[.58rem] uppercase tracking-[.15em] text-neutral-500 hover:text-gold"><ArrowLeft size={13} /> Akanksha Studio</Link>
          <div className="mt-8 grid gap-10 lg:grid-cols-[.8fr_1.2fr] lg:items-start">
            <div className="lg:sticky lg:top-28">
              <span className="eyebrow flex items-center gap-2"><LockKeyhole size={12} /> A private guest gallery</span>
              <h1 className="display-title mt-5 text-5xl leading-[1.05] sm:text-6xl">{event?.title ?? "The day, through your eyes."}</h1>
              <p className="mt-4 max-w-md text-sm leading-7 text-neutral-500">A little glimpse of the celebration, just for you. Take a quick selfie and we&apos;ll find the photographs you&apos;re in.</p>
              {event && <p className="mt-5 text-xs tracking-[.08em] text-neutral-600">{event.coupleNames} · {new Date(`${event.marriageDate.slice(0, 10)}T00:00:00`).toLocaleDateString(undefined, { dateStyle: "long" })}</p>}

              {!shareLoaded && (
                enrollmentId ? (
                  <div className="mt-8 border border-line bg-panel p-5 sm:p-7">
                    <div className="flex items-start gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center border border-gold/30 bg-gold/[.06] text-gold"><Camera size={16} /></span><div><h2 className="text-sm text-white">Step 2 · Find your photographs</h2><p className="mt-1 text-[.68rem] leading-5 text-neutral-500">Your selfie is processed for this match request and is not retained.</p></div></div>
                    <label className="mt-4 flex cursor-pointer items-start gap-2 text-[.62rem] leading-5 text-neutral-500"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} className="mt-1 accent-[#d4af37]" required />I consent to face matching for this event gallery.</label>
                    {image && <div className="mt-5 flex items-center justify-between border border-line bg-black p-3 text-xs"><span className="truncate text-neutral-400">{image.name}</span><button aria-label="Remove selfie" onClick={() => setImage(null)} className="ml-3 text-neutral-500 hover:text-white"><X size={15} /></button></div>}
                    <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" capture="user" onChange={chooseFile} className="hidden" />
                    <div className="mt-5 grid gap-2 sm:grid-cols-2">
                      <button type="button" className="outline-button" onClick={() => void openCamera()}><Camera size={14} /> Use camera</button>
                      <button type="button" className="outline-button" onClick={() => fileInput.current?.click()}><Upload size={14} /> Upload selfie</button>
                    </div>
                    {image && <button type="button" className="gold-button mt-3 w-full" onClick={() => void matchSelfie()} disabled={loading || !consent}>{loading ? <><LoaderCircle size={14} className="animate-spin" /> Finding your photographs…</> : <>Find my photos <ArrowRightIcon /></>}</button>}
                  </div>
                ) : (
                  <form onSubmit={registerGuest} className="mt-8 border border-line bg-panel p-5 sm:p-7">
                    <div className="flex items-start gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center border border-gold/30 bg-gold/[.06] text-gold"><MessageCircle size={16} /></span><div><h2 className="text-sm text-white">Step 1 · Register for your gallery</h2><p className="mt-1 text-[.68rem] leading-5 text-neutral-500">Add your name and WhatsApp number, then continue to the private selfie search.</p></div></div>
                    <div className="mt-5 grid gap-3"><input className="field text-xs" placeholder="Your name" value={guestName} onChange={(event) => setGuestName(event.target.value)} required minLength={2} maxLength={120} /><input className="field text-xs" type="tel" placeholder="WhatsApp number with country code (e.g. +14155552671)" value={whatsappNumber} onChange={(event) => setWhatsappNumber(event.target.value)} required pattern="\+?[1-9][0-9]{7,14}" title="Enter a phone number with country code, such as +14155552671." /></div>
                    <button type="submit" className="gold-button mt-4 w-full" disabled={loading}>{loading ? "Saving your details…" : <>Continue to face search <ArrowRightIcon /></>}</button>
                  </form>
                )
              )}
              {cameraOpen && <div className="fixed inset-0 z-50 grid place-items-center bg-black/95 p-5"><div className="w-full max-w-lg border border-line bg-panel p-4"><div className="mb-3 flex justify-between text-xs uppercase tracking-[.14em] text-neutral-400">Take a selfie<button onClick={stopCamera} aria-label="Close camera"><X size={18} /></button></div><video ref={videoRef} autoPlay playsInline muted className="aspect-[.8] w-full bg-black object-cover" /><button className="gold-button mt-4 w-full" onClick={captureSelfie}><Camera size={15} /> Capture selfie</button></div></div>}
              {error && <div role="alert" className="mt-5 border border-red-900/70 bg-red-950/30 p-4 text-sm leading-6 text-red-200">{error}</div>}
              {notice && <div role="status" className="mt-5 border border-gold/30 bg-gold/[.06] p-4 text-sm text-gold">{notice}</div>}
            </div>

            <div>
              {matches.length ? (
                <>
                  <div className="mb-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><span className="eyebrow">{shareLoaded ? "Shared with you" : "A familiar face"}</span><h2 className="display-title mt-3 text-3xl">{shareLoaded ? "Your private collection." : `Hello, ${label}.`}</h2><p className="mt-2 text-xs text-neutral-500">{matches.length} photographs found in this story</p></div>{(shareLoaded || shareLink) && <a href={shareUrl} className="gold-button !px-4 !py-2.5"><ArrowDownToLine size={14} /> Download all</a>}</div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {matches.map((asset) => <a key={asset.id} href={asset.s3Url} target="_blank" rel="noreferrer" aria-label={`Open full-size photo ${asset.originalFilename}`} className="group relative aspect-[.82] overflow-hidden border border-line bg-panel"><Image src={asset.thumbnailUrl ?? asset.s3Url} alt={asset.originalFilename} fill sizes="(max-width: 640px) 50vw, 33vw" unoptimized className="object-cover transition duration-500 group-hover:scale-[1.03]" /><span className="absolute inset-x-0 bottom-0 bg-black/70 p-2 text-[.55rem] uppercase tracking-[.12em] text-white">Open full-size photo ↗</span></a>)}
                  </div>
                  {!shareLoaded && clusterId && <div className="mt-8 border border-line bg-panel p-5 sm:p-7"><div className="flex items-center gap-3"><span className="grid h-9 w-9 place-items-center border border-emerald-900/60 bg-emerald-950/20 text-emerald-300"><Check size={16} /></span><div><h3 className="text-sm text-white">Your photographs are ready.</h3><p className="mt-1 text-[.68rem] text-neutral-500">Download the matched photos here or send a private link to your WhatsApp.</p></div></div>{!shareLink && <button className="outline-button mt-4 w-full" disabled={loading} onClick={() => void sendGallery()}><MessageCircle size={14} /> {loading ? "Preparing your link…" : "Create link & send via WhatsApp"}</button>}<p className="mt-3 text-center text-[.58rem] text-neutral-600">Private link expires after 24 hours.</p></div>}
                </>
              ) : (
                <div className="relative min-h-[440px] overflow-hidden border border-line bg-[#080808]">
                  <Image src={event?.coverImageUrl ?? "/media/01-jpg.webp"} alt="" fill sizes="(max-width: 1024px) 100vw, 60vw" unoptimized className="object-cover opacity-55" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black via-black/15 to-black/20" />
                  <div className="absolute inset-x-0 bottom-0 p-6 sm:p-9"><span className="eyebrow">Just for you</span><p className="display-title mt-3 max-w-lg text-3xl leading-tight sm:text-4xl">Every little piece of the day, finding its way back to you.</p></div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
      <SiteFooter />
    </main>
  );
}

function ArrowRightIcon() {
  return <span aria-hidden="true">→</span>;
}

async function resizeImage(file: File): Promise<File> {
  const source = await createImageBitmap(file);
  const scale = Math.min(1, 1200 / Math.max(source.width, source.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(source.width * scale);
  canvas.height = Math.round(source.height * scale);
  canvas.getContext("2d")?.drawImage(source, 0, 0, canvas.width, canvas.height);
  source.close();
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error("Could not prepare your selfie.")), "image/jpeg", .85));
  return new File([blob], "guest-selfie.jpg", { type: "image/jpeg" });
}

async function fileToBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }
  return btoa(binary);
}