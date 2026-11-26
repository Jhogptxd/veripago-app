"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/owner", label: "Resumen" },
  { href: "/owner#cajas", label: "Cajas y motorizados" },
  { href: "/owner#cobro", label: "Cobro y QR" },
  { href: "/owner/setup-email", label: "Conectar correo" },
];

export function OwnerNav() {
  const path = usePathname();
  return (
    <nav className="flex gap-1 text-sm font-semibold">
      {LINKS.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          className={cn(
            "rounded-lg px-3 py-1.5 transition",
            path === l.href ? "bg-ink text-white" : "text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
