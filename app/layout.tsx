import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Rasora — Bandingkan Harga GoFood & GrabFood",
  description:
    "Temukan makanan dan bandingkan harga di GoFood dan GrabFood sebelum memesan.",
};

export default function RootLayout({ children, }: { children: React.ReactNode; }) {
  return (
    <html lang="id" className={`${inter.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col bg-background text-foreground">
        {children}
      </body>
    </html>
  );
}
