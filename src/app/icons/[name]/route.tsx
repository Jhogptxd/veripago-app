import { renderPwaIcon } from "@/lib/pwa-icon";

// Íconos PNG de la PWA: /icons/icon-192.png, /icons/icon-512.png, /icons/maskable-512.png
const ICONS: Record<string, { size: number; maskable?: boolean }> = {
  "icon-192.png": { size: 192 },
  "icon-512.png": { size: 512 },
  "maskable-192.png": { size: 192, maskable: true },
  "maskable-512.png": { size: 512, maskable: true },
};

export const dynamic = "force-static";

export function generateStaticParams() {
  return Object.keys(ICONS).map((name) => ({ name }));
}

export async function GET(_: Request, { params }: { params: Promise<{ name: string }> }) {
  const icon = ICONS[(await params).name];
  if (!icon) return new Response("Not found", { status: 404 });
  const res = renderPwaIcon(icon.size, { maskable: icon.maskable });
  res.headers.set("Cache-Control", "public, max-age=604800, immutable");
  return res;
}
