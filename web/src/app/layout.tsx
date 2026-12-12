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
  title: "GambitIQ: Chess Game Review",
  description:
    "Paste a chess game in PGN and review every move with Stockfish: best lines, evaluation graph and more.",
  icons: { icon: { url: "/logo.svg", type: "image/svg+xml" } },
};

// Runs before the first paint so the page never flashes the wrong theme:
// the saved choice wins, otherwise the system setting.
const THEME_SCRIPT = `try{var t=localStorage.getItem("gambitiq.theme");document.documentElement.classList.toggle("dark",t?t==="dark":matchMedia("(prefers-color-scheme: dark)").matches)}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The theme script changes <html>'s class before React hydrates.
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
