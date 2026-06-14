import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import BackgroundField from "@/components/BackgroundField";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Silent Coder — Vulnerability Scanner",
  description:
    "Scan a URL or GitHub repo for security misconfigurations and vulnerable dependencies.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${geistSans.variable} ${geistMono.variable} font-sans antialiased`}>
        {/* Full-screen interactive constellation backdrop (fixed, behind all
            content; reacts to the cursor). Mounted once so every route gets it. */}
        <BackgroundField />
        {children}
      </body>
    </html>
  );
}
