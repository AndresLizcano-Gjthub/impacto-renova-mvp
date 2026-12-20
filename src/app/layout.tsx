import type { Metadata } from "next";
import "./globals.css";
import "./extra.css";

export const metadata: Metadata = {
  title: "Impacto | Renova · Bloque Solidario",
  description: "Donaciones protegidas en un escrow de Stellar, liberadas por hitos con evidencia.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="es"><body>{children}</body></html>;
}
