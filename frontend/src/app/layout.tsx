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

/** Default document title and description for the personal vacancy aggregator. */
export const metadata: Metadata = {
  title: "JobRadar",
  description: "Personal vacancy search and matching",
};

/** Set the document language and expose both Geist font variables to all routes. */
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-dvh flex flex-col font-sans text-[.92rem] text-ink selection:bg-[#a31139]">
        {children}
      </body>
    </html>
  );
}
