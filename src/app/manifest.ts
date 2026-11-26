import type { MetadataRoute } from "next";

/** PWA instalable en Android, iOS y Chrome/Edge de escritorio. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/cashier",
    name: "VeriPago — Caja",
    short_name: "VeriPago",
    description: "Valida pagos de DeUna y transferencias en tu caja, en vivo y sin ver tu cuenta bancaria.",
    lang: "es-EC",
    dir: "ltr",
    start_url: "/cashier?source=pwa",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "any",
    background_color: "#121a2e",
    theme_color: "#121a2e",
    categories: ["business", "finance", "productivity"],
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Monitor de caja", short_name: "Caja", url: "/cashier", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Panel del dueño", short_name: "Panel", url: "/owner", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
