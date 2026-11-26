import type { Metadata } from "next";

export const metadata: Metadata = { title: "Caja" };

export default function CashierLayout({ children }: { children: React.ReactNode }) {
  return <div className="dark min-h-dvh bg-background text-foreground">{children}</div>;
}
