"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, CalendarDays, Check, LogOut, RefreshCw, ShieldCheck } from "lucide-react";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { ApiError, API_URL, apiFetch, apiJson } from "@/lib/api";

type User = { id: string; name: string; email: string; phone?: string | null; role: "USER" | "COUPLE" | "ADMIN"; notificationPrefs: { email: boolean; sms: boolean } };
type Booking = {
  id: string;
  eventDate: string;
  timeSlot: string;
  venue: string;
  status: string;
  notes?: string | null;
  agreedPrice: string | number | null;
  amountPaid: string | number;
  paymentDueDate: string | null;
  package: { title: string; price: string | number };
};
const timeSlots = ["09:00-13:00", "14:00-18:00", "18:00-22:00"];
const today = new Date().toISOString().slice(0, 10);

export function UserPortal() {
  const [user, setUser] = useState<User | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [rescheduling, setRescheduling] = useState<string | null>(null);
  const [newDate, setNewDate] = useState("");
  const [newSlot, setNewSlot] = useState(timeSlots[0]);

  const loadAccount = useCallback(async () => {
    try {
      const { user: account } = await apiFetch<{ user: User }>("/me");
      setUser(account);
      const { bookings: list } = await apiFetch<{ bookings: Booking[] }>("/bookings/mine");
      setBookings(list);
    } catch (cause) {
      if (!(cause instanceof ApiError && cause.status === 401)) setError(cause instanceof Error ? cause.message : "Could not load your account.");
      setUser(null);
    }
  }, []);

  useEffect(() => { void loadAccount(); }, [loadAccount]);

  async function submitAuth(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (mode === "register") {
        await apiFetch("/auth/register", apiJson("POST", { name, email, phone: phone || undefined, password }));
        setNotice("Your account is ready. Please follow the email verification link before signing in.");
        setMode("login");
      } else {
        await apiFetch("/auth/login", apiJson("POST", { email, password }));
        setPassword("");
        await loadAccount();
        setNotice("Welcome back. Your story is right where you left it.");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    await apiFetch("/auth/logout", apiJson("POST")).catch(() => undefined);
    setUser(null);
    setBookings([]);
    setNotice("You have been signed out.");
  }

  async function updateNotifications(key: "email" | "sms", enabled: boolean) {
    if (!user) return;
    const updatedPrefs = { ...user.notificationPrefs, [key]: enabled };
    setUser({ ...user, notificationPrefs: updatedPrefs });
    try {
      await apiFetch("/me/notifications", apiJson("PATCH", updatedPrefs));
    } catch (cause) {
      setUser({ ...user, notificationPrefs: { ...updatedPrefs, [key]: !enabled } });
      setError(cause instanceof Error ? cause.message : "Preference update failed.");
    }
  }

  async function cancelBooking(id: string) {
    if (!window.confirm("Cancel this booking request?")) return;
    try {
      await apiFetch(`/bookings/${id}/cancel`, apiJson("PATCH"));
      await loadAccount();
      setNotice("Booking cancelled.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not cancel this booking.");
    }
  }

  async function rescheduleBooking(id: string) {
    try {
      await apiFetch(`/bookings/${id}/reschedule`, apiJson("PATCH", { eventDate: newDate, timeSlot: newSlot }));
      setRescheduling(null);
      await loadAccount();
      setNotice("Your new date has been saved.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not reschedule this booking.");
    }
  }

  return (
    <main className="min-h-screen bg-black">
      <SiteHeader />
      <section className="min-h-[80vh] px-5 pb-20 pt-32 sm:px-8 lg:px-14">
        <div className="mx-auto max-w-[1080px]">
          <div className="mb-12">
            <span className="eyebrow">The private client room</span>
            <h1 className="display-title mt-5 text-5xl sm:text-6xl">Welcome to your story.</h1>
            <p className="mt-4 max-w-xl text-sm leading-7 text-neutral-500">A considered place to keep the details, ask a question, and follow what comes next.</p>
          </div>
          {notice && <div role="status" className="mb-5 border border-gold/30 bg-gold/[.06] p-4 text-sm text-gold">{notice}</div>}
          {error && <div role="alert" className="mb-5 border border-red-900/70 bg-red-950/30 p-4 text-sm text-red-200">{error}</div>}
          {user ? (
            <div className="grid gap-6 lg:grid-cols-[1fr_290px]">
              <section className="border border-line bg-panel p-5 sm:p-8">
                <div className="flex items-start justify-between gap-4">
                  <div><span className="eyebrow">Your calendar</span><h2 className="display-title mt-3 text-3xl">Inquiries & bookings</h2></div>
                  <Link href="/book" className="outline-button !px-3 !py-2.5">New inquiry <ArrowRight size={13} /></Link>
                </div>
                <div className="mt-7 grid gap-3">
                  {bookings.length ? bookings.map((booking) => (
                    <article key={booking.id} className="border border-line bg-[#080808] p-5">
                      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                        <div>
                          <h3 className="display-title text-2xl">{booking.package.title}</h3>
                          <p className="mt-2 text-xs text-neutral-500">{new Date(`${booking.eventDate.slice(0, 10)}T00:00:00`).toLocaleDateString(undefined, { dateStyle: "long" })} · {booking.timeSlot}</p>
                          <p className="mt-1 text-xs text-neutral-600">{booking.venue}</p>
                        </div>
                        <span className={`status-pill ${booking.status === "CONFIRMED" ? "border-gold/40 text-gold" : ""}`}>{booking.status}</span>
                      </div>
                      <div className="mt-5 border-t border-line pt-4">
                        <span className="eyebrow">Payment details</span>
                        {booking.agreedPrice == null ? (
                          <p className="mt-2 text-xs text-neutral-500">Your final quote is being prepared by the studio.</p>
                        ) : (
                          <>
                            <p className="mt-2 text-[.62rem] uppercase tracking-[.12em] text-gold">{Number(booking.amountPaid) >= Number(booking.agreedPrice) ? "Paid in full" : Number(booking.amountPaid) > 0 ? "Partially paid" : "Payment pending"}</p>
                            <div className="mt-3 grid gap-2 text-xs sm:grid-cols-3">
                              <p><span className="block text-neutral-600">Agreed total</span><strong className="mt-1 block font-medium text-neutral-200">${Number(booking.agreedPrice).toLocaleString()}</strong></p>
                              <p><span className="block text-neutral-600">Paid so far</span><strong className="mt-1 block font-medium text-neutral-200">${Number(booking.amountPaid).toLocaleString()}</strong></p>
                              <p><span className="block text-neutral-600">Balance due</span><strong className="mt-1 block font-medium text-gold">${Math.max(0, Number(booking.agreedPrice) - Number(booking.amountPaid)).toLocaleString()}</strong></p>
                            </div>
                          </>
                        )}
                        {booking.paymentDueDate && <p className="mt-3 text-xs text-neutral-500">Next payment due {new Date(`${booking.paymentDueDate.slice(0, 10)}T00:00:00`).toLocaleDateString(undefined, { dateStyle: "long" })}</p>}
                        <p className="mt-2 text-[.62rem] text-neutral-600">This portal displays payment records updated by the studio; it does not process payments.</p>
                      </div>
                      {(booking.status === "PENDING" || booking.status === "CONFIRMED") && (
                        <div className="mt-5 flex flex-wrap gap-2">
                          <button className="outline-button !px-3 !py-2" onClick={() => { setRescheduling(rescheduling === booking.id ? null : booking.id); setNewDate(booking.eventDate.slice(0, 10)); setNewSlot(booking.timeSlot); }}><RefreshCw size={12} /> Reschedule</button>
                          <button className="outline-button !px-3 !py-2" onClick={() => void cancelBooking(booking.id)}>Cancel</button>
                        </div>
                      )}
                      {rescheduling === booking.id && (
                        <div className="mt-4 grid gap-2 border-t border-line pt-4 sm:grid-cols-[1fr_1fr_auto]">
                          <input aria-label="New date" type="date" min={today} value={newDate} onChange={(event) => setNewDate(event.target.value)} className="field text-xs" />
                          <select aria-label="New time slot" value={newSlot} onChange={(event) => setNewSlot(event.target.value)} className="field text-xs">{timeSlots.map((slot) => <option key={slot}>{slot}</option>)}</select>
                          <button className="gold-button !px-3 !py-2" onClick={() => void rescheduleBooking(booking.id)}>Save</button>
                        </div>
                      )}
                    </article>
                  )) : <div className="border border-dashed border-line p-10 text-center"><CalendarDays className="mx-auto text-gold" size={22} /><p className="mt-4 text-sm text-neutral-400">No inquiries just yet.</p><Link href="/book" className="mt-3 inline-flex text-xs text-gold">Start your inquiry <ArrowRight size={13} className="ml-1" /></Link></div>}
                </div>
              </section>
              <aside className="h-fit border border-line bg-panel p-6">
                <div className="flex items-center justify-between"><span className="eyebrow">Your details</span><ShieldCheck size={17} className="text-gold" /></div>
                <p className="display-title mt-4 text-2xl">{user.name}</p>
                <p className="mt-1 text-xs text-neutral-500">{user.email}</p>
                <div className="my-6 h-px bg-line" />
                <span className="eyebrow">Studio updates</span>
                <label className="mt-4 flex cursor-pointer items-center justify-between text-xs text-neutral-400">Email updates<input type="checkbox" checked={user.notificationPrefs.email} onChange={(event) => void updateNotifications("email", event.target.checked)} className="accent-[#d4af37]" /></label>
                <label className="mt-4 flex cursor-pointer items-center justify-between text-xs text-neutral-400">SMS updates<input type="checkbox" checked={user.notificationPrefs.sms} onChange={(event) => void updateNotifications("sms", event.target.checked)} className="accent-[#d4af37]" /></label>
                {!user.phone && user.notificationPrefs.sms && <p className="mt-2 text-[.62rem] text-amber-300">Add a phone number during registration to receive SMS.</p>}
                <button onClick={() => void signOut()} className="outline-button mt-7 w-full"><LogOut size={13} /> Sign out</button>
                {user.role === "ADMIN" && <Link href="/admin" className="mt-4 block text-center text-xs text-gold">Open studio dashboard</Link>}
              </aside>
            </div>
          ) : (
            <div className="grid overflow-hidden border border-line bg-panel lg:grid-cols-[.8fr_1.2fr]">
              <div className="hidden border-r border-line bg-[#080808] p-10 lg:block">
                <span className="eyebrow">A little more personal</span>
                <h2 className="display-title mt-6 text-4xl leading-tight">Your celebration, held with care.</h2>
                <p className="mt-4 text-sm leading-7 text-neutral-500">Sign in to follow your inquiry, update your preferences and keep all your planning details together.</p>
                <div className="mt-12 flex items-center gap-3 text-xs text-neutral-600"><Check size={14} className="text-gold" />Private, secure client access</div>
              </div>
              <div className="p-6 sm:p-10">
                <div className="mb-7 flex gap-6 border-b border-line">
                  <button onClick={() => setMode("login")} className={`border-b pb-3 text-[.62rem] uppercase tracking-[.15em] ${mode === "login" ? "border-gold text-gold" : "border-transparent text-neutral-500"}`}>Sign in</button>
                  <button onClick={() => setMode("register")} className={`border-b pb-3 text-[.62rem] uppercase tracking-[.15em] ${mode === "register" ? "border-gold text-gold" : "border-transparent text-neutral-500"}`}>Create account</button>
                </div>
                <form onSubmit={submitAuth} className="grid gap-4">
                  {mode === "register" && <label className="grid gap-2 text-[.6rem] uppercase tracking-[.13em] text-neutral-500">Your name<input className="field normal-case tracking-normal" value={name} onChange={(event) => setName(event.target.value)} required minLength={2} maxLength={120} /></label>}
                  <label className="grid gap-2 text-[.6rem] uppercase tracking-[.13em] text-neutral-500">Email address<input className="field normal-case tracking-normal" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
                  {mode === "register" && <label className="grid gap-2 text-[.6rem] uppercase tracking-[.13em] text-neutral-500">Phone for SMS <span className="text-neutral-700">(optional)</span><input className="field normal-case tracking-normal" type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} maxLength={40} /></label>}
                  <label className="grid gap-2 text-[.6rem] uppercase tracking-[.13em] text-neutral-500">Password<input className="field normal-case tracking-normal" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} value={password} onChange={(event) => setPassword(event.target.value)} required minLength={mode === "register" ? 12 : 1} maxLength={128} /></label>
                  {mode === "register" && <p className="text-[.65rem] leading-5 text-neutral-600">Use at least 12 characters. We&apos;ll email you a verification link before your first sign-in.</p>}
                  <button className="gold-button mt-2 w-full" disabled={busy}>{busy ? "One moment…" : mode === "login" ? "Sign in to your account" : "Create your account"} <ArrowRight size={14} /></button>
                </form>
                <div className="my-6 flex items-center gap-3 text-[.58rem] uppercase tracking-[.15em] text-neutral-700"><span className="h-px flex-1 bg-line" />or<span className="h-px flex-1 bg-line" /></div>
                <a href={`${API_URL}/api/auth/google`} className="outline-button w-full">Continue with Google</a>
                <p className="mt-5 text-center text-[.62rem] leading-5 text-neutral-600">Couple passcode? <Link href="/couple-portal" className="text-gold hover:text-white">Enter your private gallery.</Link></p>
              </div>
            </div>
          )}
        </div>
      </section>
      <SiteFooter />
    </main>
  );
}