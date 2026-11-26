import type { Metadata } from "next";
import { DemoExperience } from "./demo-experience";

export const metadata: Metadata = {
  title: "Demo en vivo",
  description: "Mira en 1 minuto cómo VeriPago confirma pagos de DeUna en tu caja y detiene capturas falsas o repetidas.",
};

export default function DemoPage() {
  return <DemoExperience />;
}
