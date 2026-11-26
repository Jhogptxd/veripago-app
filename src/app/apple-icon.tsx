import { renderPwaIcon } from "@/lib/pwa-icon";

// Ícono de "Agregar a pantalla de inicio" en iOS (Safari no acepta SVG aquí)
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return renderPwaIcon(180, { maskable: true });
}
