import Link from "next/link";
import { ArrowRight, Camera, LockKeyhole, QrCode } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";

const demoGuestUrl = `${process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"}/guest/akanksha-portfolio-demo`;

export default function DemoPage() {
  return (
    <main className="min-h-screen bg-black">
      <SiteHeader />
      <section className="px-5 pb-20 pt-32 sm:px-8 lg:px-14">
        <div className="mx-auto max-w-5xl">
          <span className="eyebrow flex items-center gap-2"><QrCode size={13} /> Akanksha Studio · live demo</span>
          <h1 className="display-title mt-5 max-w-3xl text-5xl sm:text-7xl">A little look behind the gallery.</h1>
          <p className="mt-5 max-w-2xl text-sm leading-7 text-neutral-500">Test the guest check-in and see how a private studio gallery works. Demo mode is on by default for local setup; the admin can turn it off in Site &amp; branding.</p>
          <div className="mt-10 grid gap-5 md:grid-cols-[1fr_auto]">
            <div className="grid gap-4">
              <article className="border border-line bg-panel p-6">
                <span className="grid h-10 w-10 place-items-center border border-gold/30 bg-gold/[.06] text-gold"><Camera size={17} /></span>
                <h2 className="display-title mt-5 text-2xl">Guest gallery</h2>
                <p className="mt-2 text-xs leading-6 text-neutral-500">Open the demo event, register your name and WhatsApp number, then review the consent-based selfie search. Real matching works only after event photos have been uploaded and processed to create face data.</p>
                <Link href="/guest/akanksha-portfolio-demo" className="outline-button mt-5">Open guest demo <ArrowRight size={14} /></Link>
              </article>
              <article className="border border-line bg-panel p-6">
                <span className="grid h-10 w-10 place-items-center border border-gold/30 bg-gold/[.06] text-gold"><LockKeyhole size={17} /></span>
                <h2 className="display-title mt-5 text-2xl">Couple album &amp; admin</h2>
                <p className="mt-2 text-xs leading-6 text-neutral-500">Sign in to the custom studio admin, create a private event, and save its one-time couple passcode. Use the event code, wedding date and passcode in the couple portal to try selecting, downloading and locking album choices.</p>
                <div className="mt-5 flex flex-wrap gap-3"><Link href="/admin" className="gold-button">Studio admin <ArrowRight size={14} /></Link><Link href="/couple-portal" className="outline-button">Couple portal</Link></div>
              </article>
            </div>
            <a href={demoGuestUrl} className="flex flex-col items-center justify-center gap-4 border border-gold/25 bg-[#100f09] p-8 text-center">
              <QRCodeSVG value={demoGuestUrl} size={180} bgColor="#100f09" fgColor="#D4AF37" level="M" />
              <span className="text-[.6rem] uppercase tracking-[.15em] text-neutral-400">Scan to open guest demo</span>
            </a>
          </div>
          <p className="mt-6 border border-amber-900/40 bg-amber-950/20 p-4 text-xs leading-6 text-amber-100/70">Demo gallery photos are portfolio samples and do not contain real face-match vectors. Selfie search will explain when no processed event faces are available; it will never fabricate a match.</p>
        </div>
      </section>
      <SiteFooter />
    </main>
  );
}
