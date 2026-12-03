import type { Metadata } from "next";
import { Shell } from "@/components/Shell";
import { Providers } from "./providers";
import "./globals.css";

export const metadata: Metadata = {
  title: "BalanceGuard | Inventory-aware swap fees",
  description: "An inventory-aware Uniswap v4 hook and dashboard for Unichain Sepolia.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>
          <Shell>{children}</Shell>
        </Providers>
      </body>
    </html>
  );
}
