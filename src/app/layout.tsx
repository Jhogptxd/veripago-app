import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Manrope } from "next/font/google";
import { PwaRegister } from "@/components/pwa-register";
import "./globals.css";

const manrope = Manrope({ variable: "--font-manrope", subsets: ["latin"] });
const jetbrains = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "VeriPago — Validador anti-estafas de transferencias", template: "%s · VeriPago" },
  description:
    "Valida transferencias y pagos DeUna en menos de 2 segundos cruzando las notificaciones oficiales del banco con la caja.",
  applicationName: "VeriPago",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    // Al declarar `icons` a mano, Next ya no agrega el apple-icon automático: se declara explícito.
    // /apple-icon lo genera src/app/apple-icon.tsx (180×180 PNG; iOS no acepta SVG aquí)
    apple: [{ url: "/apple-icon", sizes: "180x180", type: "image/png" }],
  },
  // Next 15 emite <meta name="mobile-web-app-capable"> (estándar actual) + título y barra de estado de iOS
  appleWebApp: { capable: true, title: "VeriPago", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#121a2e",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover", // pantallas con muesca en modo app instalada
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es" className={`${manrope.variable} ${jetbrains.variable}`}>
      <body className="font-sans antialiased">
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}
