import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CouncilPay Guard — Invoice Verification",
  description:
    "AI-assisted invoice extraction, math verification, and duplicate-payment prevention for council accounts teams.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col font-sans">{children}</body>
    </html>
  );
}
