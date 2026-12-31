"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, Instagram, MapPin, Menu, Moon, Sun, Youtube, X } from "lucide-react";
import { useStudioSettings, useStudioTheme } from "@/lib/studio-settings";

const links = [
  { href: "/#portfolio", label: "Portfolio" },
  { href: "/#experience", label: "Experience" },
  { href: "/#collections", label: "Collections" },
  { href: "/about", label: "About" },
  { href: "/contact", label: "Contact" },
];

function LoginMenu({ mobile = false }: { mobile?: boolean }) {
  return (
    <details className={mobile ? "px-3 py-2" : "group relative"}>
      <summary className={`${mobile ? "block list-none py-2 text-xs uppercase tracking-[.14em] text-neutral-300" : "list-none cursor-pointer text-[.62rem] uppercase tracking-[.16em] text-neutral-400 transition hover:text-gold"} cursor-pointer`}>
        Login <span aria-hidden="true" className="ml-1 text-gold">⌄</span>
      </summary>
      <div className={`${mobile ? "mt-2 grid gap-1 border-l border-line pl-3" : "absolute right-0 top-full z-50 mt-3 grid min-w-48 gap-1 border border-line bg-panel p-2 shadow-2xl"}`}>
        <Link href="/portal" className="px-3 py-2 text-[.62rem] uppercase tracking-[.12em] text-neutral-400 hover:text-gold">Client login</Link>
        <Link href="/admin" className="px-3 py-2 text-[.62rem] uppercase tracking-[.12em] text-neutral-400 hover:text-gold">Studio admin</Link>
        <Link href="/couple-portal" className="px-3 py-2 text-[.62rem] uppercase tracking-[.12em] text-neutral-400 hover:text-gold">Couple gallery</Link>
        <Link href="/demo" className="px-3 py-2 text-[.62rem] uppercase tracking-[.12em] text-neutral-400 hover:text-gold">Guest gallery preview</Link>
      </div>
    </details>
  );
}

function ThemeToggle() {
  const { theme, setStudioTheme } = useStudioTheme();
  const nextTheme = theme === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      className="theme-toggle"
      aria-label={`Switch to ${nextTheme} mode`}
      title={`Switch to ${nextTheme} mode`}
      onClick={() => setStudioTheme(nextTheme)}
    >
      {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
      <span>{theme === "dark" ? "Light" : "Dark"}</span>
    </button>
  );
}

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const settings = useStudioSettings();
  return (
    <header className="site-header fixed inset-x-0 top-0 z-40 border-b border-white/[.06] bg-black/75 backdrop-blur-xl">
      <div className="mx-auto flex h-[72px] max-w-[1440px] items-center justify-between px-5 sm:px-8 lg:px-14">
        <Link href="/" className="group flex items-center gap-3" aria-label={`${settings.studioName} home`}>
          <span className="grid h-9 w-9 place-items-center border border-gold/60 font-display text-lg text-gold">{settings.logoLabel}</span>
          <span className="text-[.62rem] font-semibold tracking-[.24em] text-ivory">{settings.studioName.toUpperCase()}</span>
        </Link>
        <nav className="hidden items-center gap-6 lg:gap-8 md:flex">
          {links.map((link) => <Link key={link.href} href={link.href} className="text-[.62rem] uppercase tracking-[.16em] text-neutral-400 transition hover:text-gold">{link.label}</Link>)}
        </nav>
        <div className="hidden items-center gap-5 md:flex">
          <LoginMenu />
          <ThemeToggle />
          <Link href="/book" className="items-center gap-2 text-[.62rem] font-bold uppercase tracking-[.15em] text-gold md:flex">
            Inquire <ArrowUpRight size={14} />
          </Link>
        </div>
        <button className="grid h-10 w-10 place-items-center text-neutral-200 md:hidden" aria-label={open ? "Close menu" : "Open menu"} onClick={() => setOpen(!open)}>
          {open ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>
      {open && (
        <nav className="glass-card grid gap-1 border-x-0 border-b-0 p-4 md:hidden">
          {links.map((link) => <Link key={link.href} href={link.href} onClick={() => setOpen(false)} className="px-3 py-3 text-xs uppercase tracking-[.14em] text-neutral-300 hover:text-gold">{link.label}</Link>)}
          <LoginMenu mobile />
          <div className="px-3 py-2"><ThemeToggle /></div>
          <Link href="/book" onClick={() => setOpen(false)} className="gold-button mt-2">Inquire now <ArrowUpRight size={14} /></Link>
        </nav>
      )}
    </header>
  );
}

export function SiteFooter() {
  const settings = useStudioSettings();
  const hasSocialLinks = Boolean(settings.instagramUrl || settings.youtubeUrl || settings.reelsUrl);
  const mapUrl = settings.mapUrl || (settings.studioAddress ? `https://maps.google.com/?q=${encodeURIComponent(settings.studioAddress)}` : "");
  const mapEmbedUrl = settings.studioAddress
    ? `https://maps.google.com/maps?q=${encodeURIComponent(settings.studioAddress)}&output=embed`
    : "";
  return (
    <footer className="site-footer border-t border-line px-5 py-10 sm:px-8 lg:px-14">
      <div className="mx-auto grid max-w-[1440px] gap-9 sm:grid-cols-2 lg:grid-cols-[1.25fr_1fr_1fr_1fr]">
        <div>
          <span className="text-[.62rem] font-semibold tracking-[.24em] text-ivory">{settings.studioName.toUpperCase()}</span>
          <p className="mt-2 text-xs text-neutral-600">{settings.tagline}</p>
          {settings.studioAddress && <a href={mapUrl} target="_blank" rel="noreferrer" className="mt-4 flex max-w-xs items-start gap-2 text-xs leading-5 text-neutral-500 hover:text-gold"><MapPin size={14} className="mt-0.5 shrink-0" />{settings.studioAddress}</a>}
          {settings.studioPhone && <a href={`tel:${settings.studioPhone}`} className="mt-3 block text-xs text-neutral-500 hover:text-gold">Call / WhatsApp: +91 {settings.studioPhone}</a>}
          {mapEmbedUrl && <div className="mt-4 overflow-hidden border border-line"><iframe src={mapEmbedUrl} title="Akanksha Studio location map" loading="lazy" referrerPolicy="no-referrer-when-downgrade" className="h-36 w-full" /><a href={mapUrl} target="_blank" rel="noreferrer" className="block border-t border-line px-3 py-2 text-[.55rem] uppercase tracking-[.13em] text-neutral-500 hover:text-gold">Open in maps ↗</a></div>}
        </div>
        <div className="grid content-start gap-3 text-[.58rem] uppercase tracking-[.15em] text-neutral-500">
          <span className="mb-1 text-[.55rem] text-neutral-700">Explore</span>
          <Link href="/about" className="hover:text-gold">About us</Link>
          <Link href="/contact" className="hover:text-gold">Contact us</Link>
          <Link href="/book" className="hover:text-gold">Inquire</Link>
          <Link href="/#portfolio" className="hover:text-gold">Portfolio</Link>
        </div>
        <div className="grid content-start gap-3 text-[.58rem] uppercase tracking-[.15em] text-neutral-500">
          <span className="mb-1 text-[.55rem] text-neutral-700">Log in</span>
          <Link href="/portal" className="hover:text-gold">Client login</Link>
          <Link href="/couple-portal" className="hover:text-gold">Couple gallery</Link>
          <Link href="/admin" className="hover:text-gold">Studio admin</Link>
          <Link href="/demo" className="hover:text-gold">Guest gallery preview</Link>
          {settings.contactEmail && <a href={`mailto:${settings.contactEmail}`} className="hover:text-gold">{settings.contactEmail}</a>}
          {settings.personalEmail && <a href={`mailto:${settings.personalEmail}`} className="hover:text-gold">{settings.personalEmail}</a>}
        </div>
        <div className="grid content-start gap-4">
          <span className="text-[.55rem] uppercase tracking-[.15em] text-neutral-700">Follow the stories</span>
          <div className="flex flex-wrap gap-3">
            {settings.instagramUrl && <a href={settings.instagramUrl} target="_blank" rel="noreferrer" aria-label="Instagram" className="social-link"><Instagram size={16} /></a>}
            {settings.youtubeUrl && <a href={settings.youtubeUrl} target="_blank" rel="noreferrer" aria-label="YouTube" className="social-link"><Youtube size={16} /></a>}
            {settings.reelsUrl && <a href={settings.reelsUrl} target="_blank" rel="noreferrer" className="social-link text-[.55rem]">REELS ↗</a>}
          </div>
          {!hasSocialLinks && <p className="max-w-xs text-[.6rem] leading-5 text-neutral-600">{settings.demoMode ? "Social profiles are not configured yet. Add the studio’s official URLs in Admin → Site & branding." : "Our social profiles are coming soon."}</p>}
          <p className="text-[.6rem] tracking-[.1em] text-neutral-700">© {new Date().getFullYear()} {settings.studioName.toUpperCase()}</p>
        </div>
      </div>
    </footer>
  );
}