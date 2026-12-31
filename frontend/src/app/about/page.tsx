"use client";

import Image from "next/image";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight, Heart, Sparkles } from "lucide-react";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { useStudioSettings } from "@/lib/studio-settings";

const principles = [
  ["Notice the real things", "The deep breath before a ceremony, the happy chaos around the dance floor, and every in-between moment."],
  ["Make space for your rituals", "Haldi, mehndi, vows, and all the traditions that make your celebration unmistakably yours."],
  ["Keep the memories close", "Thoughtfully finished photographs and films, in a private gallery made for sharing and keeping."],
];

export default function AboutPage() {
  const settings = useStudioSettings();
  return (
    <main>
      <SiteHeader />
      <section className="relative overflow-hidden px-5 pb-20 pt-36 sm:px-8 sm:pb-28 lg:px-14">
        <div className="mx-auto grid max-w-[1320px] gap-12 lg:grid-cols-[.9fr_1.1fr] lg:items-center">
          <motion.div initial={{ opacity: 0, y: 22 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .7 }}>
            <span className="eyebrow flex items-center gap-2"><Sparkles size={13} /> A little about us</span>
            <h1 className="display-title mt-6 text-5xl leading-[1.05] sm:text-7xl">Your people.<br /><span className="italic text-gold">Your way.</span></h1>
            <p className="mt-7 max-w-xl text-sm leading-7 text-neutral-400">{settings.studioName} photographs celebrations with curiosity, care, and room for every ritual that matters to you.</p>
            <p className="mt-4 max-w-xl text-sm leading-7 text-neutral-500">From the first color of haldi to the last song of the night, we want your images to feel like being there again—not like someone else&apos;s idea of a perfect day.</p>
            <Link href="/book" className="gold-button mt-8">Tell us your story <ArrowRight size={14} /></Link>
          </motion.div>
          <motion.div initial={{ opacity: 0, scale: .97 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: .8, delay: .12 }} className="relative min-h-[420px] overflow-hidden border border-line sm:min-h-[590px]">
            <Image src={settings.heroImageUrl} alt="A wedding celebration in golden light" fill sizes="(max-width: 1024px) 100vw, 55vw" unoptimized className="object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />
            <span className="photo-overlay-text absolute bottom-6 left-6 flex items-center gap-2 text-[.62rem] uppercase tracking-[.18em] text-white"><Heart size={13} className="text-gold" /> Made for the moments that matter</span>
          </motion.div>
        </div>
      </section>
      <section className="border-y border-line bg-panel px-5 py-20 sm:px-8 lg:px-14">
        <div className="mx-auto max-w-[1200px]">
          <p className="eyebrow">How we show up</p>
          <div className="mt-9 grid gap-3 md:grid-cols-3">
            {principles.map(([title, copy], index) => (
              <motion.article key={title} initial={{ opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: .2 }} transition={{ duration: .45, delay: index * .1 }} className="motion-card border border-line bg-black/30 p-6 sm:p-8">
                <span className="font-display text-sm italic text-gold">0{index + 1}</span>
                <h2 className="display-title mt-8 text-2xl">{title}</h2>
                <p className="mt-3 text-xs leading-6 text-neutral-500">{copy}</p>
              </motion.article>
            ))}
          </div>
        </div>
      </section>
      <SiteFooter />
    </main>
  );
}
