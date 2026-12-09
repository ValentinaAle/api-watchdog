import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "API Watchdog | API Monitoring",
  description: "Secure API monitoring with real-time health, performance, and availability insights.",
  applicationName: "API Watchdog",
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    shortcut: "/icon.svg",
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}<span className="demo-data-badge">Demo data</span></body></html>;
}
