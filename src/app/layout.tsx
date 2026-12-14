import type { Metadata } from "next";

import "./globals.css";

export const metadata: Metadata = {
  title: "Applify AI",
  description: "Upload a resume, answer once, and the app finds matching jobs and applies for you.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
