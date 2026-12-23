import type { Metadata } from "next";
import { Rajdhani, Exo_2 } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/lib/auth-context";
import { SocketProvider } from "@/lib/socket-context";
import { DuelListener } from "@/components/DuelListener";

const rajdhani = Rajdhani({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-rajdhani",
});

// Rajdhani has no Cyrillic; the browser falls back to Exo 2 for Mongolian letters.
const exo2 = Exo_2({
  subsets: ["latin", "cyrillic"],
  variable: "--font-exo2",
});

export const metadata: Metadata = {
  title: "MLBB Mongolia",
  description: "Ранк тоглолт, лидерборд, клан, турнир — Mobile Legends: Bang Bang",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="mn" className={`${rajdhani.variable} ${exo2.variable}`}>
      <body className="font-body antialiased">
        <AuthProvider>
          <SocketProvider>
            {children}
            <DuelListener />
          </SocketProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
