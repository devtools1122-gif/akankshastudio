"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, CalendarDays, MessageCircle, X } from "lucide-react";

const answers = [
  { title: "Packages & rituals", text: "Choose your collection and select any add-on rituals—like Haldi, Mehndi, or candid cinema—on the booking form.", href: "/book", label: "Explore booking" },
  { title: "Check a date", text: "Send a booking inquiry to see available time windows. The studio will confirm your celebration personally.", href: "/book", label: "Check availability" },
  { title: "My photos", text: "Couples can unlock their album with the event code, wedding date, and private passcode from the studio.", href: "/couple-portal", label: "Open couple portal" },
  { title: "Guest selfie search", text: "Scan the event QR code, share your contact details, then use a clear selfie to look for your gallery photos.", href: "/demo", label: "Try the demo" },
];

export function StudioAssistant() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [answer, setAnswer] = useState(0);
  if (pathname.startsWith("/admin")) return null;
  return (
    <div className="fixed bottom-5 right-5 z-40">
      <AnimatePresence>
        {open && (
          <motion.section initial={{ opacity: 0, y: 14, scale: .97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10, scale: .98 }} className="assistant-panel mb-3 w-[min(360px,calc(100vw-2.5rem))] overflow-hidden border border-line shadow-2xl">
            <div className="flex items-center justify-between border-b border-line p-4"><div className="flex items-center gap-3"><span className="grid h-9 w-9 place-items-center border border-gold/30 text-gold"><MessageCircle size={16} /></span><div><h2 className="text-xs">Studio concierge</h2><p className="mt-1 text-[.58rem] text-neutral-500">Choose a topic for a quick answer</p></div></div><button onClick={() => setOpen(false)} aria-label="Close assistant" className="text-neutral-500 hover:text-gold"><X size={16} /></button></div>
            <div aria-live="polite" className="assistant-message m-4 border border-line p-4"><p className="text-xs leading-6 text-neutral-400">{answers[answer].text}</p><Link href={answers[answer].href} className="mt-3 inline-flex items-center gap-2 text-[.6rem] uppercase tracking-[.12em] text-gold">{answers[answer].label}<ArrowRight size={12} /></Link></div>
            <div className="grid grid-cols-2 gap-2 px-4 pb-4">{answers.map((item, index) => <button key={item.title} onClick={() => setAnswer(index)} className={`border px-3 py-2.5 text-left text-[.58rem] transition ${index === answer ? "border-gold/60 text-gold" : "border-line text-neutral-500 hover:border-gold/40"}`}>{item.title}</button>)}</div>
            <Link href="/contact" className="flex items-center gap-2 border-t border-line px-4 py-3 text-[.58rem] uppercase tracking-[.13em] text-neutral-500 hover:text-gold"><CalendarDays size={13} /> Need a person? Contact the studio</Link>
          </motion.section>
        )}
      </AnimatePresence>
      <button onClick={() => setOpen((value) => !value)} aria-label={open ? "Close studio concierge" : "Open studio concierge"} className="ml-auto flex items-center gap-2 border border-gold/50 bg-black px-4 py-3 text-[.6rem] uppercase tracking-[.13em] text-gold shadow-xl transition hover:bg-gold hover:text-black">
        {open ? <X size={15} /> : <MessageCircle size={15} />} {open ? "Close" : "Ask the studio"}
      </button>
    </div>
  );
}
