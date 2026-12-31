"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowDown, ArrowRight, ArrowUpRight, ChevronLeft, ChevronRight, Film, Instagram, Play, Quote, Sparkles, Volume2, VolumeX, X } from "lucide-react";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { SectionTitle } from "@/components/section-title";
import { apiFetch } from "@/lib/api";
import { studioPhotos, studioVideos } from "@/lib/studio-media";
import { useStudioSettings } from "@/lib/studio-settings";

type PortfolioItem = {
  id: string;
  title: string;
  category: string;
  image: string;
  mediaType: "IMAGE" | "VIDEO";
  s3Url?: string;
};

const categories = [
  { id: "ALL", label: "All stories" },
  { id: "WEDDING", label: "Weddings" },
  { id: "PRE_WEDDING", label: "Pre-wedding" },
  { id: "CANDID", label: "Candid" },
  { id: "CINEMATOGRAPHY", label: "Films" },
  { id: "EVENT", label: "Events" },
];

const curated: PortfolioItem[] = [...studioPhotos, ...studioVideos];

type Collection = { name: string; price: string | number; note: string; items: string[]; featured?: boolean };
type ServiceAddOn = { id: string; title: string; category: string; subcategory: string; price: string | number };
type ClientReview = { quote: string; names: string; occasion: string };

export default function HomePage() {
  const [muted, setMuted] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState("ALL");
  const [selectedItem, setSelectedItem] = useState<PortfolioItem | null>(null);
  const [portfolio, setPortfolio] = useState(curated);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [rituals, setRituals] = useState<ServiceAddOn[]>([]);
  const settings = useStudioSettings();
  const reduceMotion = useReducedMotion();
  const videoRef = useRef<HTMLVideoElement>(null);
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch<{ media: Array<{ id: string; originalFilename: string; s3Url: string; mediaType: "IMAGE" | "VIDEO"; category: string; event: { title: string } }> }>("/portfolio")
      .then(({ media }) => {
        if (active && media.length) {
          setPortfolio(media.map((item) => ({
            id: item.id,
            title: item.event.title || item.originalFilename,
            category: item.category,
            image: item.s3Url,
            s3Url: item.mediaType === "VIDEO" ? item.s3Url : undefined,
            mediaType: item.mediaType,
          })));
        }
      })
      .catch(() => undefined);
    apiFetch<{ packages: Array<{ id: string; title: string; category: string; subcategory: string; isAddOn: boolean; price: string | number; durationHours: number; deliverablesJson: string[] }> }>("/packages")
      .then(({ packages }) => {
        const collections = packages.filter((servicePackage) => !servicePackage.isAddOn);
        if (active) setRituals(packages.filter((servicePackage) => servicePackage.isAddOn));
        if (active && collections.length) {
          setCollections(collections.map((servicePackage) => ({
            name: servicePackage.title,
            price: Number(servicePackage.price).toLocaleString(),
            note: servicePackage.subcategory || servicePackage.category,
            items: servicePackage.deliverablesJson,
            featured: servicePackage.title.toLowerCase() === "gold",
          })));
        }
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);

  const visibleItems = useMemo(
    () => selectedCategory === "ALL" ? portfolio : portfolio.filter((item) => item.category === selectedCategory),
    [portfolio, selectedCategory],
  );
  const viewerIndex = selectedItem ? portfolio.findIndex((item) => item.id === selectedItem.id) : -1;
  const moveViewer = (direction: -1 | 1) => {
    if (viewerIndex < 0 || portfolio.length < 2) return;
    setSelectedItem(portfolio[(viewerIndex + direction + portfolio.length) % portfolio.length]);
  };

  useEffect(() => {
    if (!selectedItem) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelectedItem(null);
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        moveViewer(-1);
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        moveViewer(1);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [selectedItem, portfolio]);

  const reels = useMemo(() => {
    const publishedVideos = portfolio.filter((item) => item.mediaType === "VIDEO");
    return publishedVideos.length ? publishedVideos.slice(0, 3) : studioVideos;
  }, [portfolio]);
  const reviews = useMemo<ClientReview[]>(() => settings.clientFeedback
    .split("\n")
    .map((line) => line.split("|").map((part) => part.trim()))
    .filter((parts) => parts.length >= 3 && parts[0] && parts[1] && parts[2])
    .slice(0, 6)
    .map(([quote, names, occasion]) => ({ quote, names, occasion })),
  [settings.clientFeedback]);

  function toggleSound() {
    const nextMuted = !muted;
    setMuted(nextMuted);
    if (videoRef.current) videoRef.current.muted = nextMuted;
  }

  return (
    <main>
      <SiteHeader />
      <section className="hero-section relative flex min-h-[760px] items-end overflow-hidden bg-black pb-20 pt-32 sm:min-h-[850px] sm:pb-24 lg:min-h-[940px] lg:pb-28">
        <Image
          src={settings.heroImageUrl}
          alt=""
          fill
          priority
          unoptimized
          sizes="100vw"
          className="hero-media slow-pan object-cover object-center opacity-55"
        />
        <video ref={videoRef} autoPlay loop playsInline muted={muted} poster={settings.heroImageUrl} className="hero-media slow-pan absolute inset-0 h-full w-full object-cover opacity-60">
          <source src="/media/0604.mp4" type="video/mp4" />
        </video>
        <div className="hero-shade-left absolute inset-0 bg-gradient-to-r from-black via-black/55 to-black/5" />
        <div className="hero-shade-bottom absolute inset-0 bg-gradient-to-t from-black via-transparent to-black/35" />
        <div className="relative z-10 mx-auto w-full max-w-[1440px] px-5 sm:px-8 lg:px-14">
          <motion.div initial={{ opacity: 0, y: 28 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1, ease: "easeOut" }} className="hero-copy max-w-3xl">
            <span className="eyebrow flex items-center gap-3"><span className="gold-rule" />{settings.heroEyebrow}</span>
            <h1 className="display-title mt-7 text-[3.55rem] leading-[.99] text-ivory sm:text-7xl lg:text-[6.6rem]">
              {settings.heroTitle}<br /><span className="italic text-gold">{settings.heroAccent}</span>
            </h1>
            <p className="mt-7 max-w-lg text-sm leading-7 text-neutral-300 sm:text-base">
              {settings.heroDescription}
            </p>
            <div className="mt-9 flex flex-col gap-3 sm:flex-row">
              <Link href="/book" className="gold-button">Check availability <ArrowUpRight size={15} /></Link>
              <a href="#portfolio" className="outline-button">Explore the stories <ArrowDown size={14} /></a>
            </div>
            <div className="mt-16 flex items-center gap-4 text-[.62rem] uppercase tracking-[.18em] text-neutral-400">
              <span className="h-px w-9 bg-gold/70" /> Thoughtfully documenting celebrations worldwide
            </div>
          </motion.div>
        </div>
        <button onClick={toggleSound} className="hero-sound absolute bottom-8 right-5 z-20 flex items-center gap-2 border border-white/20 bg-black/45 px-3 py-2 text-[.58rem] uppercase tracking-[.14em] text-neutral-300 backdrop-blur-md sm:right-8 lg:right-14" aria-label={muted ? "Unmute showreel" : "Mute showreel"}>
          {muted ? <VolumeX size={14} /> : <Volume2 size={14} />} {muted ? "Sound off" : "Sound on"}
        </button>
        <div className="absolute bottom-8 left-5 z-10 hidden text-[.58rem] uppercase tracking-[.18em] text-neutral-500 sm:left-8 sm:block lg:left-14">01 / 04 — the feeling of it</div>
      </section>

      <section className="studio-marquee overflow-hidden border-y border-line bg-[#050505] py-5" aria-label="Studio highlights">
        <div className="studio-marquee-track flex w-max items-center gap-8 text-[.58rem] uppercase tracking-[.18em] text-neutral-500">
          {[0, 1].map((copy) => <div key={copy} className="flex items-center gap-8 px-4" aria-hidden={copy === 1}>
            <span>{settings.studioName}</span><span className="text-gold">✳</span>
            <span>Films that feel like memory</span><span className="text-gold">✳</span>
            <span>Photographs to become heirlooms</span><span className="text-gold">✳</span>
            <span>Every ritual, remembered</span><span className="text-gold">✳</span>
          </div>)}
        </div>
      </section>

      <section id="portfolio" className="scroll-mt-24 px-5 py-24 sm:px-8 sm:py-32 lg:px-14">
        <div className="mx-auto max-w-[1440px]">
          <div className="flex flex-col justify-between gap-8 lg:flex-row lg:items-end">
            <SectionTitle eyebrow={settings.portfolioEyebrow} title={settings.portfolioTitle} description="Not just how it looked. The way the room felt, the way your hands found each other, and everything in between." />
            <Link href="/book" className="hidden items-center gap-2 pb-1 text-[.62rem] uppercase tracking-[.15em] text-gold lg:flex">Tell us your story <ArrowRight size={14} /></Link>
          </div>
          <div className="no-scrollbar mt-10 flex gap-2 overflow-x-auto pb-2">
            {categories.map((category) => (
              <button key={category.id} onClick={() => setSelectedCategory(category.id)} className={`whitespace-nowrap border px-4 py-2.5 text-[.59rem] uppercase tracking-[.13em] transition ${selectedCategory === category.id ? "border-gold bg-gold text-black" : "border-line text-neutral-400 hover:border-neutral-500 hover:text-ivory"}`}>{category.label}</button>
            ))}
          </div>
          <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-5">
            {visibleItems.map((item, index) => (
              <motion.button
                key={item.id}
                layout
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                whileHover={reduceMotion ? undefined : { y: -5 }}
                whileTap={reduceMotion ? undefined : { scale: .985 }}
                viewport={{ once: true, margin: "-30px" }}
                transition={{ duration: .45, delay: (index % 3) * .06 }}
                onClick={() => setSelectedItem(item)}
                aria-label={`Open ${item.title} in the photo gallery`}
                className={`group relative block w-full cursor-zoom-in overflow-hidden bg-panel text-left ${index % 5 === 1 ? "aspect-[.78]" : index % 4 === 2 ? "aspect-[.82]" : "aspect-[.92]"}`}
              >
                <Image src={item.image} alt={item.title} fill sizes="(max-width: 768px) 50vw, 33vw" unoptimized className="object-cover transition duration-700 group-hover:scale-[1.04] group-hover:opacity-70" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent opacity-90" />
                {item.mediaType === "VIDEO" && <span className="absolute left-4 top-4 grid h-10 w-10 place-items-center rounded-full border border-white/40 bg-black/25 backdrop-blur"><Play size={14} fill="white" /></span>}
                <div className="absolute inset-x-0 bottom-0 p-4 sm:p-6">
                  <span className="text-[.52rem] uppercase tracking-[.2em] text-gold">{categories.find((category) => category.id === item.category)?.label ?? item.category}</span>
                  <h3 className="photo-overlay-text display-title mt-2 text-xl text-white sm:text-2xl">{item.title}</h3>
                </div>
              </motion.button>
            ))}
          </div>
          {!visibleItems.length && <div className="border border-line bg-panel p-10 text-center text-sm text-neutral-500">More stories from this collection are coming soon.</div>}
        </div>
      </section>

      {rituals.length > 0 && <section className="px-5 py-20 sm:px-8 sm:py-28 lg:px-14">
        <div className="mx-auto max-w-[1440px]">
          <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
            <SectionTitle eyebrow="Every chapter matters" title="Rituals, your way." description="From haldi and mehndi to the last dance, choose the moments that make your celebration yours." />
            <Link href="/book" className="outline-button self-start sm:self-auto">Build your collection <ArrowRight size={14} /></Link>
          </div>
          <div className="mt-9 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {rituals.slice(0, 8).map((ritual, index) => (
              <motion.article key={ritual.id} initial={{ opacity: 0, y: 22 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: .2 }} transition={{ duration: .5, delay: (index % 4) * .07 }} className="motion-card border border-line bg-panel p-5 sm:p-6">
                <span className="flex items-center justify-between text-[.55rem] uppercase tracking-[.17em] text-neutral-600"><span>{ritual.category}</span><Sparkles size={14} className="text-gold" /></span>
                <h3 className="display-title mt-7 text-2xl">{ritual.subcategory}</h3>
                <p className="mt-2 text-xs leading-5 text-neutral-500">{ritual.title}</p>
                <p className="mt-5 text-xs text-gold">From ${Number(ritual.price).toLocaleString()}</p>
              </motion.article>
            ))}
          </div>
        </div>
      </section>}

      <section id="experience" className="relative overflow-hidden border-y border-line bg-[#070707] px-5 py-24 sm:px-8 sm:py-32 lg:px-14">
        <div className="absolute -right-36 top-0 h-[500px] w-[500px] rounded-full bg-gold/[.035] blur-[120px]" />
        <div className="relative mx-auto grid max-w-[1440px] gap-12 lg:grid-cols-[.9fr_1.1fr] lg:items-center lg:gap-24">
          <div>
            <SectionTitle eyebrow={settings.experienceEyebrow} title={settings.experienceTitle} description="We make room for the real thing: the nervous laugh, the deep breath, the people who made you who you are. Our work begins with noticing." />
            <Link href="/book" className="outline-button mt-8">Get to know us <ArrowRight size={14} /></Link>
          </div>
          <div className="grid gap-px border border-line bg-line sm:grid-cols-2">
            {[
              ["01", "We listen first", "Your people, rituals and little details shape how we tell the story."],
              ["02", "We move gently", "Quiet direction when you need it; space to be completely yourselves."],
              ["03", "We craft with care", "Every frame is considered, edited and finished by our small team."],
              ["04", "We stay with you", "From the first hello to the day your photographs arrive home."],
            ].map(([number, title, copy]) => (
              <div key={number} className="bg-[#070707] p-6 sm:p-8">
                <span className="font-display text-sm italic text-gold">{number}</span>
                <h3 className="display-title mt-8 text-2xl">{title}</h3>
                <p className="mt-3 text-xs leading-6 text-neutral-500">{copy}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="films" className="overflow-hidden border-y border-line bg-[#070707] px-5 py-20 sm:px-8 sm:py-28 lg:px-14">
        <div className="mx-auto max-w-[1440px]">
          <motion.div initial={{ opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: .2 }} transition={{ duration: .55 }} className="flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
            <SectionTitle eyebrow="Little films, lasting feelings" title="In motion." description="A few moving frames from the celebrations we love to remember." />
            {(settings.reelsUrl || settings.instagramUrl) && <a href={settings.reelsUrl || settings.instagramUrl} target="_blank" rel="noreferrer" className="outline-button self-start sm:self-auto"><Instagram size={14} /> Follow the reels <ArrowUpRight size={13} /></a>}
          </motion.div>
          <div className="mt-9 grid gap-4 md:grid-cols-3">
            {reels.map((item, index) => (
              <motion.button key={item.id} type="button" initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: .2 }} transition={{ duration: .55, delay: index * .08 }} onClick={() => setSelectedItem(item)} className="group relative aspect-[.9] overflow-hidden border border-line bg-panel text-left">
                <video src={item.s3Url} poster={item.image} muted loop playsInline autoPlay preload="metadata" aria-label={`Preview ${item.title}`} className="h-full w-full object-cover transition duration-700 group-hover:scale-[1.04]" />
                <span className="absolute left-4 top-4 flex items-center gap-2 border border-white/30 bg-black/50 px-3 py-2 text-[.55rem] uppercase tracking-[.15em] text-white backdrop-blur"><Film size={13} /> Film {String(index + 1).padStart(2, "0")}</span>
                <span className="absolute inset-x-0 bottom-0 flex items-end justify-between bg-gradient-to-t from-black/85 to-transparent p-5 pt-16"><span><span className="block text-[.52rem] uppercase tracking-[.18em] text-gold">Watch the story</span><span className="photo-overlay-text display-title mt-2 block text-xl text-white">{item.title}</span></span><span className="photo-overlay-text grid h-10 w-10 place-items-center rounded-full border border-white/50 text-white transition group-hover:border-gold group-hover:bg-gold group-hover:text-black"><Play size={14} fill="currentColor" /></span></span>
              </motion.button>
            ))}
          </div>
        </div>
      </section>

      <section id="collections" className="scroll-mt-24 px-5 py-24 sm:px-8 sm:py-32 lg:px-14">
        <div className="mx-auto max-w-[1440px]">
          <SectionTitle centered eyebrow="Made for your kind of day" title="The collections." description="Thoughtful coverage, a calm creative team, and photographs that feel like you. Every collection can be shaped around your celebration." />
          <div className="mt-14 grid gap-4 lg:grid-cols-3">
            {collections.map((collection) => (
              <article key={collection.name} className={`relative flex flex-col border p-6 sm:p-8 ${collection.featured ? "border-gold/60 bg-[#10100c] shadow-gold" : "border-line bg-panel"}`}>
                {collection.featured && <span className="absolute right-5 top-5 text-[.53rem] uppercase tracking-[.17em] text-gold">Most loved</span>}
                <span className="eyebrow">{collection.note}</span>
                <h3 className="display-title mt-6 text-3xl">{collection.name}</h3>
                <div className="mt-6 flex items-baseline gap-2"><span className="text-sm text-gold">$</span><span className="display-title text-5xl">{collection.price}</span><span className="text-xs text-neutral-600">starting at</span></div>
                <div className="my-7 h-px bg-line" />
                <ul className="mb-9 grid flex-1 gap-4">
                  {collection.items.map((item) => <li key={item} className="flex items-start gap-3 text-xs text-neutral-400"><span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-gold" />{item}</li>)}
                </ul>
                <Link href={`/book?package=${encodeURIComponent(collection.name)}`} className={collection.featured ? "gold-button w-full" : "outline-button w-full"}>Select collection <ArrowUpRight size={14} /></Link>
              </article>
            ))}
            {!collections.length && <div className="border border-line bg-panel p-8 text-center lg:col-span-3"><p className="text-sm text-neutral-500">Collections and pricing are coming soon.</p></div>}
          </div>
          <p className="mt-6 text-center text-[.62rem] tracking-[.07em] text-neutral-600">Custom celebrations and intimate gatherings are always welcome.</p>
        </div>
      </section>

      {reviews.length > 0 && <section className="px-5 py-20 sm:px-8 sm:py-28 lg:px-14">
        <div className="mx-auto max-w-[1440px]">
          <SectionTitle centered eyebrow="Kind words, kept close" title="From our couples." description="A few notes from people who trusted us with their day." />
          <div className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {reviews.map((review, index) => (
              <motion.blockquote key={`${review.names}-${index}`} initial={{ opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: .2 }} transition={{ duration: .45, delay: index * .07 }} className="motion-card flex min-h-56 flex-col border border-line bg-panel p-6 sm:p-8">
                <Quote size={20} className="text-gold" />
                <p className="display-title mt-5 flex-1 text-xl leading-relaxed">&ldquo;{review.quote}&rdquo;</p>
                <footer className="mt-6 border-t border-line pt-4"><p className="text-xs text-ivory">{review.names}</p><p className="mt-1 text-[.56rem] uppercase tracking-[.15em] text-neutral-500">{review.occasion}</p></footer>
              </motion.blockquote>
            ))}
          </div>
        </div>
      </section>}

      <section className="px-5 pb-24 sm:px-8 sm:pb-32 lg:px-14">
        <div className="relative mx-auto max-w-[1440px] overflow-hidden border border-line bg-[#0a0a0a] px-6 py-16 text-center sm:px-12 sm:py-24">
          <Image src="/media/design-04-jpg.webp" alt="" fill sizes="100vw" className="object-cover opacity-20" />
          <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/65 to-black/90" />
          <div className="relative">
            <span className="eyebrow">The beginning of something</span>
            <h2 className="display-title mx-auto mt-5 max-w-3xl text-4xl leading-tight sm:text-6xl">Tell us what you&apos;re dreaming of.</h2>
            <p className="mx-auto mt-5 max-w-md text-sm leading-7 text-neutral-400">A date, a place, the people you love most. We would be honored to hear about it.</p>
            <Link href="/book" className="gold-button mt-8">Begin your inquiry <ArrowUpRight size={15} /></Link>
          </div>
        </div>
      </section>
      <SiteFooter />

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "PhotographyBusiness",
            name: `${settings.studioName} Wedding Photography & Cinema`,
            description: "Fine-art wedding photography and cinematic wedding films.",
            url: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
            image: settings.heroImageUrl,
            priceRange: "$$–$$$$",
            areaServed: "Worldwide",
            sameAs: [settings.instagramUrl, settings.youtubeUrl, settings.reelsUrl].filter(Boolean),
          }),
        }}
      />

      <AnimatePresence>
        {selectedItem && (
          <motion.div className="fixed inset-0 z-50 grid place-items-center bg-black/95 p-4 backdrop-blur" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduceMotion ? 0 : .24 }} onClick={() => setSelectedItem(null)} role="dialog" aria-modal="true" aria-label="Portfolio image viewer">
            <button onClick={() => setSelectedItem(null)} className="absolute right-4 top-4 z-20 grid h-12 w-12 place-items-center border border-white/20 bg-black/70 text-white transition hover:border-gold hover:text-gold sm:right-6 sm:top-6" aria-label="Close image viewer"><X size={20} /></button>
            <div
              className="relative h-[78vh] max-h-[900px] w-full max-w-6xl"
              onClick={(event) => event.stopPropagation()}
              onTouchStart={(event) => { touchStartX.current = event.touches[0]?.clientX ?? null; }}
              onTouchEnd={(event) => {
                const start = touchStartX.current;
                const end = event.changedTouches[0]?.clientX;
                touchStartX.current = null;
                if (start !== null && end !== undefined && Math.abs(end - start) > 48) moveViewer(end < start ? 1 : -1);
              }}
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.div key={selectedItem.id} className="absolute inset-0" initial={{ opacity: 0, scale: reduceMotion ? 1 : .985 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduceMotion ? 0 : .2 }}>
                  {selectedItem.mediaType === "VIDEO" && selectedItem.s3Url
                    ? <video src={selectedItem.s3Url} controls autoPlay playsInline className="h-full w-full object-contain" />
                    : <Image src={selectedItem.image} alt={selectedItem.title} fill sizes="100vw" unoptimized className="object-contain" />}
                </motion.div>
              </AnimatePresence>
              {portfolio.length > 1 && <>
                <button type="button" onClick={() => moveViewer(-1)} className="absolute left-3 top-1/2 z-10 grid h-12 w-12 -translate-y-1/2 place-items-center border border-white/20 bg-black/65 text-white transition hover:border-gold hover:text-gold sm:left-5" aria-label="Previous image"><ChevronLeft size={24} /></button>
                <button type="button" onClick={() => moveViewer(1)} className="absolute right-3 top-1/2 z-10 grid h-12 w-12 -translate-y-1/2 place-items-center border border-white/20 bg-black/65 text-white transition hover:border-gold hover:text-gold sm:right-5" aria-label="Next image"><ChevronRight size={24} /></button>
              </>}
              <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 bg-gradient-to-t from-black/85 to-transparent px-4 pb-4 pt-12 sm:px-7 sm:pb-6">
                <div>
                  <p className="mb-1 text-[.55rem] uppercase tracking-[.16em] text-white/60">{categories.find((category) => category.id === selectedItem.category)?.label ?? selectedItem.category}</p>
                  <p aria-live="polite" className="text-sm text-white sm:text-base">{selectedItem.title}</p>
                </div>
                <span className="shrink-0 text-[.62rem] tracking-[.14em] text-white/75">{String(viewerIndex + 1).padStart(2, "0")} / {String(portfolio.length).padStart(2, "0")}</span>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}