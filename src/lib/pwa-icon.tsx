import { ImageResponse } from "next/og";

/**
 * Ícono de VeriPago dibujado como imagen PNG (para Android, iOS y Chrome de escritorio).
 * `maskable`: el logo ocupa la "zona segura" (80 %) y el fondo llena todo el lienzo.
 */
export function renderPwaIcon(size: number, { maskable = false }: { maskable?: boolean } = {}) {
  const inner = maskable ? size * 0.62 : size * 0.78;
  const radius = maskable ? 0 : size * 0.22;
  return new ImageResponse(
    (
      <div
        style={{
          width: size,
          height: size,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#121a2e",
          borderRadius: radius,
        }}
      >
        <svg width={inner} height={inner} viewBox="0 0 64 64">
          <path d="M14 33.5 26.5 46 50 19" fill="none" stroke="#2fd17a" strokeWidth="7.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    ),
    { width: size, height: size },
  );
}
