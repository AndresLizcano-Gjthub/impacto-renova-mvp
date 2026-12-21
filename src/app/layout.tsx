import type { Metadata } from "next";
import Script from "next/script";
import "./globals.css";
import "./extra.css";

export const metadata: Metadata = {
  title: "Impacto | Renova · Bloque Solidario",
  description: "Donaciones protegidas en un escrow de Stellar, liberadas por hitos con evidencia.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="es"><body>{children}<Script src="https://unpkg.com/@stellar/varial-sdk@7.0.0/build/index.min.js" strategy="afterInteractive" /></body></html>;
}
