import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { Toaster } from "@/components/Toaster";
import "./globals.css";

const sans = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains", display: "swap" });

export const metadata: Metadata = {
  title: {
    default: "CodeGuard AI · AI code review for GitHub pull requests",
    template: "%s · CodeGuard AI",
  },
  description:
    "Connect GitHub once and every pull request gets an AI review: a score, security and bug findings, and suggested fixes next to the diff.",
  applicationName: "CodeGuard AI",
  openGraph: {
    title: "CodeGuard AI",
    description: "AI code review for every GitHub pull request.",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#070b14",
  colorScheme: "dark",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body className="min-h-screen font-sans antialiased">
        {children}
        <Toaster />
      </body>
    </html>
  );
}
