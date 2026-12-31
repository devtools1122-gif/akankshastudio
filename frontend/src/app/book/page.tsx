import { BookingForm } from "@/components/booking-form";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";

export default async function BookingPage({
  searchParams,
}: {
  searchParams: Promise<{ package?: string }>;
}) {
  const { package: selectedPackage } = await searchParams;
  return (
    <main>
      <SiteHeader />
      <section className="min-h-screen px-5 pb-20 pt-32 sm:px-8 lg:px-14">
        <div className="mx-auto max-w-[1120px]">
          <div className="mb-12 max-w-2xl">
            <span className="eyebrow">Your story starts here</span>
            <h1 className="display-title mt-5 text-5xl sm:text-6xl">Let&apos;s make a little magic.</h1>
            <p className="mt-5 max-w-lg text-sm leading-7 text-neutral-400">Tell us a little about your day. We&apos;ll be in touch personally, usually within two business days.</p>
          </div>
          <BookingForm initialPackage={selectedPackage ?? ""} />
        </div>
      </section>
      <SiteFooter />
    </main>
  );
}