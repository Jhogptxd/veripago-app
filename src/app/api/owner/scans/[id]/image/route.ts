import { NextResponse } from "next/server";
import { getOwnerSession } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DATA_URI_RE = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/;

/** Captura del comprobante escaneado (evidencia) — solo para el dueño del negocio. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getOwnerSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;

  const scan = await prisma.receiptScan.findFirst({
    where: { id, organizationId: session.orgId },
    select: { imageDataUri: true },
  });
  const m = scan?.imageDataUri?.match(DATA_URI_RE);
  if (!m) return NextResponse.json({ error: "not_found" }, { status: 404 });

  return new NextResponse(Buffer.from(m[2], "base64"), {
    headers: {
      "Content-Type": m[1],
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}
