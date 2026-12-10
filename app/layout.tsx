import type { Metadata } from "next";
import { headers } from "next/headers";

import { NotificationToaster } from "@/components/layout/NotificationToaster";
import { ThemeProvider } from "@/components/layout/ThemeProvider";
import { ReduxProvider } from "@/redux/Provider";

import "./globals.css";

export const metadata: Metadata = {
  title: "CryptoWatch",
  description: "Real-time cryptocurrency market tracking dashboard",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Lire les en-têtes rend le rendu dynamique : Next.js applique alors le nonce de la CSP à ses scripts.
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  return (
    <html
      lang="en"
      suppressHydrationWarning
      className="h-full antialiased"
    >
      <body className="min-h-full flex flex-col bg-background text-foreground">
        <ThemeProvider nonce={nonce}>
          <ReduxProvider>
            {children}
            <NotificationToaster />
          </ReduxProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
