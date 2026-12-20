import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Agent Arena — give a spec to an AI team, watch them build it",
  description:
    "A spec-driven AI software team you can watch: agents clarify, design, build, test and review a spec, producing a real PR plus a replay with requirement coverage, cost and every decision.",
  openGraph: {
    title: "Agent Arena",
    description:
      "Give a spec to an AI team. Watch them build it. Real PR, full replay, computed coverage, capped cost.",
    type: "website",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-zinc-950">{children}</body>
    </html>
  );
}
