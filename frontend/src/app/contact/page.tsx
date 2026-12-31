"use client";

import { useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight, Mail, MapPin, MessageCircle } from "lucide-react";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { apiFetch, apiJson } from "@/lib/api";
import { useStudioSettings } from "@/lib/studio-settings";

export default function ContactPage() {
  const settings = useStudioSettings();
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  async function composeEmail(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSubmitting(true);
    setSubmitError("");
    try {
      const result = await apiFetch<{ whatsappConfigured: boolean; whatsappSent: boolean; emailSent: boolean }>("/enquiries", apiJson("POST", {
        name: String(form.get("name")),
        email: String(form.get("email")),
        phone: String(form.get("phone") ?? ""),
        celebration: String(form.get("celebration") ?? ""),
        message: String(form.get("message")),
      }));
      setSubmitted(true);
      if (!result.emailSent && !result.whatsappSent) setSubmitError("Your enquiry was saved. Automated notifications are coming soon; please call or email the studio.");
    } catch (cause) {
      setSubmitError(cause instanceof Error ? cause.message : "Your enquiry could not be sent.");
    } finally {
      setSubmitting(false);
    }
  }

  const mapUrl = settings.mapUrl || (settings.studioAddress ? `https://maps.google.com/?q=${encodeURIComponent(settings.studioAddress)}` : "");
  return (
    <main>
      <SiteHeader />
      <section className="px-5 pb-20 pt-36 sm:px-8 sm:pb-28 lg:px-14">
        <div className="mx-auto max-w-[1240px]">
          <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .55 }}>
            <span className="eyebrow flex items-center gap-2"><MessageCircle size={13} /> The first hello</span>
            <h1 className="display-title mt-5 text-5xl sm:text-7xl">Let&apos;s talk about<br /><span className="italic text-gold">your day.</span></h1>
            <p className="mt-5 max-w-xl text-sm leading-7 text-neutral-500">Tell us what you&apos;re planning. We&apos;ll get back to you personally and help shape coverage around your celebration.</p>
          </motion.div>
          <div className="mt-12 grid gap-8 lg:grid-cols-[1fr_.7fr]">
            <form onSubmit={composeEmail} className="grid gap-4 border border-line bg-panel p-5 sm:p-8">
              <label className="grid gap-2 text-[.62rem] uppercase tracking-[.14em] text-neutral-500">Your name<input className="field normal-case tracking-normal" name="name" required minLength={2} maxLength={120} /></label>
              <label className="grid gap-2 text-[.62rem] uppercase tracking-[.14em] text-neutral-500">Email address<input className="field normal-case tracking-normal" type="email" name="email" required maxLength={254} /></label>
              <label className="grid gap-2 text-[.62rem] uppercase tracking-[.14em] text-neutral-500">WhatsApp number<input className="field normal-case tracking-normal" type="tel" name="phone" placeholder="+91 8429744685" pattern="^\+?[1-9]\d{7,14}$" maxLength={16} /></label>
              <label className="grid gap-2 text-[.62rem] uppercase tracking-[.14em] text-neutral-500">What are you celebrating?<input className="field normal-case tracking-normal" name="celebration" placeholder="Wedding, haldi, mehndi, a family gathering…" maxLength={160} /></label>
              <label className="grid gap-2 text-[.62rem] uppercase tracking-[.14em] text-neutral-500">A little about it<textarea className="field resize-y normal-case tracking-normal" name="message" rows={5} required minLength={5} maxLength={4000} placeholder="Date, location, rituals, or anything you want us to know." /></label>
              <button className="gold-button mt-2 w-fit" disabled={submitting}>{submitting ? "Sending enquiry…" : "Send enquiry"} <Mail size={14} /></button>
              {submitError && <p role="alert" className="text-xs text-red-300">{submitError}</p>}
              {submitted && <p role="status" className="text-xs text-emerald-300">Thank you. Your enquiry has been received and the studio has been notified.</p>}
            </form>
            <aside className="grid content-start gap-4">
              <div className="border border-line bg-panel p-6 sm:p-8"><span className="eyebrow">A good place to begin</span><h2 className="display-title mt-4 text-3xl">Have a date in mind?</h2><p className="mt-3 text-xs leading-6 text-neutral-500">Check the studio calendar and tell us about the collection you&apos;re imagining.</p><Link href="/book" className="outline-button mt-5">Check availability <ArrowRight size={13} /></Link></div>
              {settings.contactEmail && <a href={`mailto:${settings.contactEmail}`} className="flex items-center gap-3 border border-line bg-panel p-5 text-sm text-neutral-400 hover:border-gold/40"><Mail size={16} className="text-gold" />{settings.contactEmail}</a>}
              {settings.personalEmail && <a href={`mailto:${settings.personalEmail}`} className="flex items-center gap-3 border border-line bg-panel p-5 text-sm text-neutral-400 hover:border-gold/40"><Mail size={16} className="text-gold" />{settings.personalEmail}</a>}
              {settings.studioPhone && <a href={`tel:${settings.studioPhone}`} className="flex items-center gap-3 border border-line bg-panel p-5 text-sm text-neutral-400 hover:border-gold/40"><MessageCircle size={16} className="text-gold" />+91 {settings.studioPhone}</a>}
              {settings.studioAddress && <a href={mapUrl} target="_blank" rel="noreferrer" className="flex items-start gap-3 border border-line bg-panel p-5 text-xs leading-6 text-neutral-400 hover:border-gold/40"><MapPin size={16} className="mt-1 shrink-0 text-gold" /><span>{settings.studioAddress}<span className="mt-1 block text-gold">Open map ↗</span></span></a>}
            </aside>
          </div>
        </div>
      </section>
      <SiteFooter />
    </main>
  );
}
