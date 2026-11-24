import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://rnp-buying-quotation.preeyanath-forwork.chatgpt.site"),
  title: "RNP Buying Workspace",
  description:
    "RNP Express workspace for customer requests, quotations, approvals, finance tasks and warehouse aging.",
  openGraph: {
    title: "RNP Buying Workspace",
    description: "Request, Quotation, Approval, Finance and Warehouse in one workspace.",
    images: [{ url: "/og.png", width: 1200, height: 630 }],
  },
  twitter: {
    card: "summary_large_image",
    title: "RNP Buying Workspace",
    description: "Request, Quotation, Approval, Finance and Warehouse in one workspace.",
    images: ["/og.png"],
  },
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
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
