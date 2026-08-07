import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Work Library",
    template: "%s — Work Library",
  },
  description: "A protected library of decision records, evidence, presentations, and working references.",
  openGraph: {
    title: "Work Library",
    description: "Private decision records with their evidence and authorization state intact.",
    type: "website",
    images: [{ url: "/work-library-social.png", width: 1792, height: 916, alt: "Work Library — Decision. Evidence. Authority." }],
  },
  twitter: { card: "summary_large_image", images: ["/work-library-social.png"] },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
