"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";

interface ThemeProviderProps {
  children: React.ReactNode;
  nonce?: string;
}

export const ThemeProvider = ({ children, nonce }: ThemeProviderProps) => (
  <NextThemesProvider
    nonce={nonce}
    attribute="class"
    defaultTheme="system"
    disableTransitionOnChange
    enableSystem
    storageKey="cryptowatch-theme"
  >
    {children}
  </NextThemesProvider>
);

export default ThemeProvider;
