import { Prisma } from "@prisma/client";

/** Utilidades de dinero del lado del servidor (Decimal de Prisma). */

export function toDecimal(n: number): Prisma.Decimal {
  return new Prisma.Decimal(n.toFixed(2));
}

export function decToNumber(d: Prisma.Decimal | number | null | undefined): number {
  if (d == null) return 0;
  return typeof d === "number" ? d : d.toNumber();
}
