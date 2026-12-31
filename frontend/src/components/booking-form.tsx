"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, CalendarDays, Check, Clock3, MapPin } from "lucide-react";
import { ApiError, apiFetch, apiJson } from "@/lib/api";

type ServicePackage = {
  id: string;
  title: string;
  category: string;
  subcategory: string;
  isAddOn: boolean;
  price: string | number;
  durationHours: number;
  deliverablesJson: string[];
};
type Availability = {
  blockedDates: Array<{ date: string; reason: string }>;
  bookedSlots: Array<{ date: string; timeSlot: string; status: string }>;
  calendarBusySlots: Array<{ date: string; timeSlot: string }>;
  googleCalendarConfigured: boolean;
};

const slots = ["09:00-13:00", "14:00-18:00", "18:00-22:00"];
const monthFromDate = (date: string) => date.slice(0, 7);
const today = new Date().toISOString().slice(0, 10);

export function BookingForm({ initialPackage }: { initialPackage: string }) {
  const [packages, setPackages] = useState<ServicePackage[]>([]);
  const [availability, setAvailability] = useState<Availability>({ blockedDates: [], bookedSlots: [], calendarBusySlots: [], googleCalendarConfigured: false });
  const [packageId, setPackageId] = useState("");
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [eventDate, setEventDate] = useState("");
  const [timeSlot, setTimeSlot] = useState("");
  const [venue, setVenue] = useState("");
  const [notes, setNotes] = useState("");
  const [suggestedPrice, setSuggestedPrice] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    apiFetch<{ packages: ServicePackage[] }>("/packages")
      .then(({ packages: values }) => {
        setPackages(values);
        const selected = values.find((item) => item.title.toLowerCase() === initialPackage.toLowerCase());
        if (selected) setPackageId(selected.id);
      })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not load packages."));
  }, [initialPackage]);

  useEffect(() => {
    const month = monthFromDate(eventDate || today);
    apiFetch<Availability>(`/bookings/availability?month=${encodeURIComponent(month)}`)
      .then(setAvailability)
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not load date availability."));
  }, [eventDate]);

  const blockedDate = useMemo(
    () => availability.blockedDates.find((item) => item.date === eventDate),
    [availability.blockedDates, eventDate],
  );
  const availableSlots = slots.filter((slot) =>
    !availability.bookedSlots.some((item) => item.date === eventDate && item.timeSlot === slot)
    && !availability.calendarBusySlots.some((item) => item.date === eventDate && item.timeSlot === slot),
  );
  const mainPackages = packages.filter((item) => !item.isAddOn);
  const selectedPackage = mainPackages.find((item) => item.id === packageId);
  const selectedAddOns = packages.filter((item) => item.isAddOn && selectedServiceIds.includes(item.id));
  const startingEstimate = [selectedPackage, ...selectedAddOns]
    .filter((item): item is ServicePackage => Boolean(item))
    .reduce((total, item) => total + Number(item.price), 0);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setLoading(true);
    try {
      await apiFetch("/bookings", apiJson("POST", { packageId, selectedServiceIds, eventDate, timeSlot, venue, notes: notes || undefined, suggestedPrice: suggestedPrice || undefined }));
      setSuccess("Your inquiry is in. You can follow its status from your client portal.");
      setTimeSlot("");
      setVenue("");
      setNotes("");
      setSuggestedPrice("");
    } catch (cause) {
      setError(cause instanceof ApiError && cause.status === 401
        ? "Sign in to send your inquiry. Your details will be here when you return."
        : cause instanceof Error ? cause.message : "We could not submit your inquiry.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_320px]">
      <form onSubmit={submit} className="border border-line bg-panel p-5 sm:p-8">
        <div className="grid gap-7">
          <label className="grid gap-2 text-[.62rem] uppercase tracking-[.15em] text-neutral-400">
            Main collection
            <select className="field normal-case tracking-normal" value={packageId} onChange={(event) => setPackageId(event.target.value)} required>
              <option value="" disabled>Choose your collection</option>
              {mainPackages.map((item) => <option key={item.id} value={item.id}>{item.title} — ${Number(item.price).toLocaleString()}</option>)}
            </select>
            {!mainPackages.length && <span className="text-[.62rem] leading-5 text-neutral-600">No published collections are available yet. The studio will add its offers soon.</span>}
          </label>

          {selectedPackage && <section className="border border-line bg-black/20 p-4" aria-label="Selected collection details">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-sm text-neutral-200">{selectedPackage.title}</h3>
              <span className="text-xs text-gold">From ${Number(selectedPackage.price).toLocaleString()}</span>
            </div>
            <p className="mt-1 text-[.62rem] uppercase tracking-[.1em] text-neutral-600">{selectedPackage.category} · {selectedPackage.subcategory} · {selectedPackage.durationHours} hours</p>
            {!!selectedPackage.deliverablesJson.length && <ul className="mt-3 grid gap-1 text-[.65rem] text-neutral-500">
              {selectedPackage.deliverablesJson.map((item) => <li key={item}>· {item}</li>)}
            </ul>}
          </section>}

          {packages.some((item) => item.isAddOn) && (
            <fieldset>
              <legend className="text-[.62rem] uppercase tracking-[.15em] text-neutral-400">Choose rituals and optional coverage</legend>
              <p className="mt-2 text-[.65rem] leading-5 text-neutral-600">These choices are independent of the wedding date. Pick the celebrations you would like us to cover.</p>
              <div className="mt-4 grid gap-3">
                {[...new Set(packages.filter((item) => item.isAddOn).map((item) => item.category))].map((category) => {
                  const categoryOptions = packages.filter((item) => item.isAddOn && item.category === category);
                  return <div key={category} className="border border-line bg-black/20 p-4">
                    <h3 className="text-xs text-neutral-200">{category}</h3>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {categoryOptions.map((item) => {
                        const checked = selectedServiceIds.includes(item.id);
                        return <label key={item.id} className={`flex cursor-pointer items-start gap-3 border p-3 transition ${checked ? "border-gold/60 bg-gold/[.05]" : "border-line hover:border-neutral-600"}`}>
                          <input type="checkbox" checked={checked} onChange={() => setSelectedServiceIds((current) => checked ? current.filter((id) => id !== item.id) : [...current, item.id])} className="mt-1 accent-[#d4af37]" />
                          <span className="min-w-0 flex-1"><span className="block text-xs text-neutral-200">{item.subcategory}</span><span className="mt-1 block text-[.62rem] text-neutral-600">{item.title} · ${Number(item.price).toLocaleString()} · {item.durationHours} hours</span>{item.deliverablesJson.length > 0 && <span className="mt-1 block text-[.6rem] leading-5 text-neutral-600">{item.deliverablesJson.join(" · ")}</span>}</span>
                        </label>;
                      })}
                    </div>
                  </div>;
                })}
              </div>
            </fieldset>
          )}

          <div>
            <label htmlFor="event-date" className="mb-2 block text-[.62rem] uppercase tracking-[.15em] text-neutral-400">Your celebration date</label>
            <div className="relative">
              <CalendarDays size={16} className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-gold" />
              <input id="event-date" type="date" min={today} value={eventDate} onChange={(event) => { setEventDate(event.target.value); setTimeSlot(""); }} className="field pr-12" required />
            </div>
            {blockedDate && <p className="mt-2 text-xs text-red-300">Unavailable: {blockedDate.reason}</p>}
            {!blockedDate && eventDate && availableSlots.length === 0 && <p className="mt-2 text-xs text-amber-300">All times are currently reserved for this date.</p>}
            {!availability.googleCalendarConfigured && <p className="mt-2 text-[.62rem] text-neutral-600">Studio calendar sync is not configured; displayed availability reflects studio bookings.</p>}
          </div>

          <fieldset disabled={!eventDate || Boolean(blockedDate) || availableSlots.length === 0}>
            <legend className="mb-3 text-[.62rem] uppercase tracking-[.15em] text-neutral-400">Choose a time window</legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {slots.map((slot) => {
                const unavailable = !availableSlots.includes(slot);
                return (
                  <button key={slot} type="button" disabled={unavailable} onClick={() => setTimeSlot(slot)} className={`flex items-center justify-center gap-2 border px-3 py-3 text-xs transition ${timeSlot === slot ? "border-gold bg-gold/10 text-gold" : unavailable ? "cursor-not-allowed border-line text-neutral-700" : "border-line text-neutral-400 hover:border-neutral-500 hover:text-white"}`}>
                    <Clock3 size={13} /> {slot}{timeSlot === slot && <Check size={13} />}
                  </button>
                );
              })}
            </div>
            {!eventDate && <p className="mt-2 text-[.65rem] text-neutral-600">Choose a date to see available times.</p>}
          </fieldset>

          <label className="grid gap-2 text-[.62rem] uppercase tracking-[.15em] text-neutral-400">
            Venue or city
            <span className="relative"><MapPin size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-600" /><input value={venue} onChange={(event) => setVenue(event.target.value)} className="field pl-10 normal-case tracking-normal" placeholder="Where are you celebrating?" required minLength={2} maxLength={300} /></span>
          </label>

          <label className="grid gap-2 text-[.62rem] uppercase tracking-[.15em] text-neutral-400">
            Custom requests or a note for us <span className="text-neutral-700">(optional)</span>
            <textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={4} maxLength={4000} className="field resize-y normal-case tracking-normal" placeholder="Tell us about any extra coverage or requests not listed in the published collections." />
          </label>

          <label htmlFor="suggested-price" className="grid gap-2 text-[.62rem] uppercase tracking-[.15em] text-neutral-400">
            Suggested budget <span className="text-neutral-700">(optional, negotiable)</span>
            <input id="suggested-price" type="number" min="0.01" max="99999999.99" step="0.01" value={suggestedPrice} onChange={(event) => setSuggestedPrice(event.target.value)} className="field normal-case tracking-normal" placeholder="Your preferred budget in USD" />
            <span className="normal-case tracking-normal text-neutral-600">This is a non-binding suggestion, not a confirmed quote. The studio will discuss and confirm the final price with you.</span>
          </label>
          {error && <div role="alert" className="border border-red-900/70 bg-red-950/30 p-4 text-sm text-red-200">{error} {error.includes("Sign in") && <Link href="/portal" className="ml-1 underline underline-offset-4">Go to client login.</Link>}</div>}
          {success && <div role="status" className="border border-emerald-900/70 bg-emerald-950/20 p-4 text-sm text-emerald-200">{success}</div>}
          <button type="submit" disabled={loading || !timeSlot || !packageId || !eventDate || Boolean(blockedDate)} className="gold-button w-full disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto">
            {loading ? "Sending your inquiry…" : "Request this date"} <ArrowRight size={14} />
          </button>
        </div>
      </form>

      <aside className="h-fit border border-line bg-[#080808] p-6">
        <span className="eyebrow">Your collection</span>
        <h2 className="display-title mt-4 text-2xl">{selectedPackage?.title ?? "Choose a package."}</h2>
        <p className="mt-3 text-xs leading-6 text-neutral-500">{selectedPackage ? `${selectedPackage.durationHours} hours of coverage · ${selectedAddOns.length} optional add-on${selectedAddOns.length === 1 ? "" : "s"}` : "Choose from the studio’s published collections and optional rituals."}</p>
        {selectedPackage && <div className="mt-5 border-t border-line pt-4">
          <div className="flex justify-between gap-3 text-xs"><span className="text-neutral-500">Starting estimate</span><span className="text-neutral-200">${startingEstimate.toLocaleString()}</span></div>
          <p className="mt-3 text-[.62rem] leading-5 text-neutral-600">Based on the published collection and selected add-ons. Your custom requests or suggested budget may change the final quote.</p>
        </div>}
        <div className="my-6 h-px bg-line" />
        <p className="text-xs leading-6 text-neutral-500">Your request is pending until the studio confirms the details and final price. We&apos;ll be in touch to make sure everything feels right.</p>
        <Link href="/portal" className="mt-6 inline-flex items-center gap-2 text-[.6rem] uppercase tracking-[.14em] text-gold hover:text-white">Already have an account <ArrowRight size={12} /></Link>
      </aside>
    </div>
  );
}