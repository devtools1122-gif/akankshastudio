import type { Metadata } from "next";
import { GuestGallery } from "@/components/guest-gallery";

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: "Your private wedding gallery",
    robots: { index: false, follow: false },
  };
}

export default async function GuestPage({
  params,
  searchParams,
}: {
  params: Promise<{ eventSlug: string }>;
  searchParams: Promise<{ share?: string }>;
}) {
  const [{ eventSlug }, { share }] = await Promise.all([params, searchParams]);
  return <GuestGallery eventSlug={eventSlug} shareToken={share ?? ""} />;
}