import type { Metadata, Viewport } from "next";
import { Chakra_Petch, Instrument_Sans } from "next/font/google";
import "./globals.css";

const chakra = Chakra_Petch({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-chakra",
  display: "swap",
});

const instrument = Instrument_Sans({
  subsets: ["latin"],
  variable: "--font-instrument",
  display: "swap",
});

export const metadata: Metadata = {
  title: "ControlPlane.ai",
  description:
    "Real-time AI governance: every answer is guarded, routed, grounded and audited before you see it.",
};

export const viewport: Viewport = {
  themeColor: "#0e1116",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${chakra.variable} ${instrument.variable}`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
