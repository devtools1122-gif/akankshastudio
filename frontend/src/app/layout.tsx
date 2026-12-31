import type { Metadata } from "next";
import { StudioSettingsProvider } from "@/lib/studio-settings";
import { StudioAssistant } from "@/components/studio-assistant";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  return {
    metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
    title: {
      default: "Akanksha Studio — Wedding Stories, Artfully Told",
      template: "%s | Akanksha Studio",
    },
    description: "A boutique wedding photography and cinematic film studio creating considered, enduring love stories.",
    applicationName: "Akanksha Studio",
    openGraph: {
      type: "website",
      siteName: "Akanksha Studio",
      title: "Akanksha Studio — Wedding Stories, Artfully Told",
      description: "Fine-art wedding photography and cinematic films.",
      images: ["/atelier-mark.svg"],
    },
    icons: { icon: "/atelier-mark.svg" },
    robots: { index: true, follow: true },
  };
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="bg-black">
      <body className="min-h-screen bg-black text-ivory antialiased">
        <StudioSettingsProvider>
          {children}
          <StudioAssistant />
        </StudioSettingsProvider>
      </body>
    </html>
  );
}