"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDownToLine, ArrowRight, Check, Heart, LockKeyhole, LogOut, Search, Send } from "lucide-react";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { apiFetch, apiJson } from "@/lib/api";

type CoupleMedia = {
  id: string;
  originalFilename: string;
  s3Url: string;
  thumbnailUrl?: string | null;
  mediaType: "IMAGE" | "VIDEO";
  isCoupleSelected: boolean;
  coupleNote?: string | null;
  faceMappings: Array<{ faceClusterId: string; faceCluster: { id: string; label: string } }>;
};
type CoupleEvent = { id: string; slug: string; title: string; coupleNames: string; marriageDate: string; selectionsSubmittedAt: string | null; media: CoupleMedia[] };

export function CouplePortal() {
  const [slug, setSlug] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [passcode, setPasscode] = useState("");
  const [event, setEvent] = useState<CoupleEvent | null>(null);
  const [clusterFilter, setClusterFilter] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);

  const loadGallery = useCallback(async (eventSlug: string) => {
    const result = await apiFetch<{ event: CoupleEvent }>(`/events/${encodeURIComponent(eventSlug)}/couple-gallery`);
    setEvent(result.event);
  }, []);

  useEffect(() => {
    const storedSlug = window.sessionStorage.getItem("atelier-couple-event");
    if (storedSlug) {
      setSlug(storedSlug);
      void loadGallery(storedSlug).catch(() => window.sessionStorage.removeItem("atelier-couple-event"));
    }
  }, [loadGallery]);

  const clusters = useMemo(() => {
    const all = event?.media.flatMap((asset) => asset.faceMappings.map((mapping) => mapping.faceCluster)) ?? [];
    return [...new Map(all.map((cluster) => [cluster.id, cluster])).values()];
  }, [event]);
  const visibleMedia = useMemo(
    () => event?.media.filter((asset) => !clusterFilter || asset.faceMappings.some((mapping) => mapping.faceClusterId === clusterFilter)) ?? [],
    [clusterFilter, event],
  );

  async function unlock(eventTarget: React.FormEvent<HTMLFormElement>) {
    eventTarget.preventDefault();
    setLoading(true);
    setError("");
    setNotice("");
    try {
      await apiFetch(`/events/${encodeURIComponent(slug)}/couple-login`, apiJson("POST", { marriageDate: eventDate, passcode }));
      window.sessionStorage.setItem("atelier-couple-event", slug);
      await loadGallery(slug);
      setNotice("Your private gallery is open.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Those event details did not match.");
    } finally {
      setLoading(false);
    }
  }

  async function updateAsset(asset: CoupleMedia, changes: { isCoupleSelected?: boolean; coupleNote?: string | null }) {
    if (!event) return;
    if (event.selectionsSubmittedAt) {
      setError("Your album choices are submitted and locked. Ask the studio to reopen them if you need changes.");
      return;
    }
    const updated = { ...asset, ...changes };
    setEvent({ ...event, media: event.media.map((item) => item.id === asset.id ? updated : item) });
    try {
      await apiFetch(`/events/${encodeURIComponent(event.slug)}/media/${asset.id}/selection`, apiJson("PATCH", {
        isCoupleSelected: updated.isCoupleSelected,
        coupleNote: updated.coupleNote ?? null,
      }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save your selection.");
      await loadGallery(event.slug);
    }
  }

  async function submitSelections() {
    if (!event) return;
    setError("");
    try {
      const result = await apiFetch<{ selectionCount: number; submittedAt: string }>(
        `/events/${encodeURIComponent(event.slug)}/couple-selections/submit`,
        apiJson("POST"),
      );
      setEvent((current) => current ? { ...current, selectionsSubmittedAt: result.submittedAt } : current);
      setNotice(`${result.selectionCount} selected photographs have been sent to the studio.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not submit your selection.");
    }
  }

  async function lockGallery() {
    if (event) {
      await apiFetch("/auth/logout", apiJson("POST")).catch(() => undefined);
      window.sessionStorage.removeItem("atelier-couple-event");
      setEvent(null);
      setNotice("Your gallery has been locked.");
    }
  }

  return (
    <main className="min-h-screen bg-black">
      <SiteHeader />
      <section className="min-h-[82vh] px-5 pb-20 pt-32 sm:px-8 lg:px-14">
        <div className="mx-auto max-w-[1200px]">
          {!event ? (
            <div className="mx-auto max-w-xl border border-line bg-panel p-6 sm:p-10">
              <span className="eyebrow flex items-center gap-2"><LockKeyhole size={13} /> A private place for you</span>
              <h1 className="display-title mt-5 text-5xl">Your photographs, waiting.</h1>
              <p className="mt-4 text-sm leading-7 text-neutral-500">Enter the event code, your wedding date, and the private passcode shared by the studio.</p>
              {error && <div role="alert" className="mt-6 border border-red-900/70 bg-red-950/30 p-3 text-sm text-red-200">{error}</div>}
              <form onSubmit={unlock} className="mt-7 grid gap-4">
                <label className="grid gap-2 text-[.6rem] uppercase tracking-[.14em] text-neutral-500">Event code<input className="field normal-case tracking-normal" value={slug} onChange={(event) => setSlug(event.target.value)} placeholder="e.g. ava-and-james-7f2a91" autoComplete="off" required /></label>
                <label className="grid gap-2 text-[.6rem] uppercase tracking-[.14em] text-neutral-500">Marriage date<input className="field" type="date" value={eventDate} onChange={(event) => setEventDate(event.target.value)} required /></label>
                <label className="grid gap-2 text-[.6rem] uppercase tracking-[.14em] text-neutral-500">Secret passcode<input className="field" type="password" value={passcode} onChange={(event) => setPasscode(event.target.value)} autoComplete="one-time-code" maxLength={64} required /></label>
                <button className="gold-button mt-2 w-full" disabled={loading}>{loading ? "Unlocking…" : "Open your gallery"} <ArrowRight size={14} /></button>
              </form>
              <p className="mt-6 text-center text-xs text-neutral-600">Need a hand? Contact the studio administrator.</p>
            </div>
          ) : (
            <>
              <div className="flex flex-col justify-between gap-6 border-b border-line pb-8 sm:flex-row sm:items-end">
                <div><span className="eyebrow">The day, as you remember it</span><h1 className="display-title mt-4 text-4xl sm:text-5xl">{event.title}</h1><p className="mt-3 text-xs tracking-[.08em] text-neutral-500">{event.coupleNames} · {new Date(`${event.marriageDate.slice(0, 10)}T00:00:00`).toLocaleDateString(undefined, { dateStyle: "long" })}</p></div>
                <button onClick={() => void lockGallery()} className="outline-button self-start sm:self-auto"><LogOut size={13} /> Lock gallery</button>
              </div>
              <div className="mt-7 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div><h2 className="display-title text-2xl">{event.selectionsSubmittedAt ? "Album selection submitted" : "Choose your album favorites"}</h2><p className="mt-1 text-xs text-neutral-500">{event.media.filter((item) => item.isCoupleSelected).length} photographs selected{event.selectionsSubmittedAt ? ` · submitted ${new Date(event.selectionsSubmittedAt).toLocaleString()}` : ""}</p></div>
                <div className="flex flex-wrap gap-2">
                  <label className="flex items-center gap-2 border border-line bg-[#080808] px-3 text-neutral-500"><Search size={14} /><select aria-label="Filter by face" value={clusterFilter} onChange={(event) => setClusterFilter(event.target.value)} className="bg-transparent py-2.5 text-xs text-neutral-300 outline-none"><option value="">All photographs</option>{clusters.map((cluster) => <option key={cluster.id} value={cluster.id}>{cluster.label}</option>)}</select></label>
                  {!event.selectionsSubmittedAt && <button onClick={() => void submitSelections()} className="gold-button !px-4 !py-2.5"><Send size={13} /> Submit selections</button>}
                </div>
              </div>
              {event.selectionsSubmittedAt && <div role="status" className="mt-5 border border-gold/25 bg-gold/[.05] p-4 text-xs leading-6 text-neutral-400">Your album choices are now locked and sent to the studio. If you need to make changes, contact the studio and ask them to reopen your selection.</div>}
              {notice && <div role="status" className="mt-5 border border-gold/30 bg-gold/[.06] p-3 text-sm text-gold">{notice}</div>}
              {error && <div role="alert" className="mt-5 border border-red-900/70 bg-red-950/30 p-3 text-sm text-red-200">{error}</div>}
              <div className="mt-7 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {visibleMedia.map((asset) => (
                  <article key={asset.id} className="group relative overflow-hidden border border-line bg-[#080808]">
                    <div className="relative aspect-[.82]">
                      <Image src={asset.thumbnailUrl ?? asset.s3Url} alt={asset.originalFilename} fill sizes="(max-width: 640px) 50vw, 25vw" unoptimized className="object-cover transition duration-500 group-hover:scale-[1.03]" />
                      <button disabled={Boolean(event.selectionsSubmittedAt)} onClick={() => void updateAsset(asset, { isCoupleSelected: !asset.isCoupleSelected })} aria-label={asset.isCoupleSelected ? "Remove from favorites" : "Add to favorites"} className={`absolute right-3 top-3 grid h-9 w-9 place-items-center border backdrop-blur-md disabled:cursor-not-allowed disabled:opacity-70 ${asset.isCoupleSelected ? "border-gold bg-gold text-black" : "border-white/30 bg-black/55 text-white"}`}><Heart size={16} fill={asset.isCoupleSelected ? "currentColor" : "none"} /></button>
                      {asset.isCoupleSelected && <span className="absolute bottom-3 left-3 flex items-center gap-1 bg-black/75 px-2 py-1 text-[.53rem] uppercase tracking-[.13em] text-gold"><Check size={11} /> Selected</span>}
                    </div>
                    <div className="p-3">
                      <div className="flex items-center justify-between gap-2"><p className="truncate text-[.59rem] text-neutral-500">{asset.originalFilename}</p><a href={asset.s3Url} download={asset.originalFilename} target="_blank" rel="noreferrer" aria-label={`Download ${asset.originalFilename}`} className="shrink-0 text-gold hover:text-white"><ArrowDownToLine size={14} /></a></div>
                      <textarea disabled={Boolean(event.selectionsSubmittedAt)} aria-label={`Retouching note for ${asset.originalFilename}`} defaultValue={asset.coupleNote ?? ""} onBlur={(event) => { if (event.target.value !== (asset.coupleNote ?? "")) void updateAsset(asset, { coupleNote: event.target.value || null }); }} maxLength={1000} rows={2} placeholder="Retouching note…" className="mt-2 w-full resize-none border border-line bg-black p-2 text-[.62rem] text-neutral-300 placeholder:text-neutral-700 focus:border-gold focus:outline-none disabled:opacity-60" />
                    </div>
                  </article>
                ))}
              </div>
              {!visibleMedia.length && <div className="mt-8 border border-dashed border-line p-10 text-center text-sm text-neutral-500">No photographs match this filter.</div>}
            </>
          )}
        </div>
      </section>
      <SiteFooter />
    </main>
  );
}