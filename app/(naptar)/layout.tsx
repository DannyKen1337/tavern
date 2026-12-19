import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import { Geist, Geist_Mono, Cinzel, Manrope } from "next/font/google";
import "../globals.css";
import "../telefon.css";
import "../motion.css";
import TestBadge from "@/components/TestBadge";
import AppSetup from "@/components/AppSetup";
import FrameEscape from "@/components/FrameEscape";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  preload: false,
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  preload: false,
});

// A Tavern arculat betűi (a weboldallal közösen): Cinzel a címekhez, Manrope a szövegekhez – a nyilvános naptár és az admin használja
const cinzel = Cinzel({ variable: "--font-cinzel", subsets: ["latin", "latin-ext"], weight: ["700"] });
const manrope = Manrope({ variable: "--font-manrope", subsets: ["latin", "latin-ext"], weight: ["400", "500", "600", "700", "800"] });

// A megosztási előnézetekhez (Facebook, Discord) abszolút képcímek kellenek
const siteUrl = process.env.APP_URL
  || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "Tavern",
  description: "A Tavern Debrecen, a Tavern Miskolc és a JátékCéh kártyajáték-eseményei egy helyen: Pokémon, Magic, Lorcana, One Piece és más versenyek. Nézd meg a naptárat és jelentkezz online!",
  manifest: "/tavern.webmanifest",
  appleWebApp: { capable: true, title: "Tavern Klub", statusBarStyle: "black" },
  other: { "apple-mobile-web-app-capable": "yes" },
  icons: { apple: "/tavern-icon-180.png" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#0f0b0c" };

// Az oldalak kérésenként renderelődnek: a CSP nonce-a (proxy.js) minden kérésnél új, és a Next csak így tudja
// ráírni a scriptjeire (egy előre legyártott oldal scriptjei nonce nélkül maradnának, és a böngésző letiltaná őket)
export default async function RootLayout({ children }: LayoutProps<"/">) {
  await connection();
  return (
    <html
      lang="hu"
      className={`${geistSans.variable} ${geistMono.variable} ${cinzel.variable} ${manrope.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}<TestBadge /><AppSetup /><FrameEscape /></body>
    </html>
  );
}
