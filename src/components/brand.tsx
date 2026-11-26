import Link from "next/link";
import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("size-7", className)} aria-hidden>
      <rect width="64" height="64" rx="14" className="fill-ink dark:fill-white/10" />
      <path
        d="M14 33.5 26.5 46 50 19"
        fill="none"
        stroke="var(--signal)"
        strokeWidth="7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Logo({ href = "/", className }: { href?: string; className?: string }) {
  return (
    <Link href={href} className={cn("inline-flex items-center gap-2 font-extrabold tracking-tight", className)}>
      <LogoMark />
      <span className="text-lg">
        Veri<span className="text-ok">Pago</span>
      </span>
    </Link>
  );
}
