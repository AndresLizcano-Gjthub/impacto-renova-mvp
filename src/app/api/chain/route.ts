import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import * as chain from "@/lib/chain";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const isAddr = (s: unknown): s is string => typeof s === "string" && /^G[A-Z2-7]{55}$/.test(s);

function isFoundationAuthorized(req: Request): boolean {
  const expected = process.env.FOUNDATION_ADMIN_TOKEN;
  const supplied = req.headers.get("x-foundation-token") ?? "";
  if (!expected || !supplied) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(supplied);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET() {
  return NextResponse.json({ ok: true, ...(await chain.info()), copPerXlm: chain.COP_PER_XLM });
}

export async function POST(req: Request) {
  try {
    const b = await req.json();
    if (b.action === "auth-check") {
      return isFoundationAuthorized(req)
        ? NextResponse.json({ ok: true })
        : NextResponse.json({ ok: false, error: "Clave de fundación incorrecta." }, { status: 401 });
    }
    if (b.action !== "verify" && !isFoundationAuthorized(req)) {
      return NextResponse.json({ ok: false, error: "Esta operación requiere acceso autorizado de la fundación." }, { status: 401 });
    }
    const mode = await chain.getMode();
    switch (b.action) {
      case "init-org":
        return NextResponse.json({ ok: true, mode, ...(await chain.initOrg()) });
      case "grant-seal":
        if (!isAddr(b.orgAddress)) throw new Error("Dirección de organización inválida.");
        return NextResponse.json({ ok: true, mode, ...(await chain.grantSeal(b.orgAddress)) });
      case "create-escrow":
        return NextResponse.json({ ok: true, mode, ...(await chain.createEscrow()) });
      case "donate": {
        const cop = Number(b.amountCop);
        if (!isAddr(b.escrowAddress)) throw new Error("Escrow inválido.");
        if (!Number.isSafeInteger(cop) || cop < chain.COP_PER_XLM || cop > 10000000) throw new Error(`El aporte mínimo es $${chain.COP_PER_XLM.toLocaleString("es-CO")} COP.`);
        return NextResponse.json({ ok: true, mode, ...(await chain.donate(b.escrowAddress, chain.copToXlm(cop), String(b.projectId ?? "").replace(/[^A-Za-z0-9-]/g, "").slice(0, 20))) });
      }
      case "release": {
        const cop = Number(b.amountCop);
        if (!isAddr(b.escrowAddress) || !isAddr(b.orgAddress)) throw new Error("Direcciones inválidas.");
        if (!Number.isSafeInteger(cop) || cop <= 0 || cop > 10000000) throw new Error("Monto inválido.");
        return NextResponse.json({ ok: true, mode, ...(await chain.release(b.escrowAddress, b.orgAddress, chain.copToXlm(cop), String(b.evidenceHash ?? ""))) });
      }
      case "verify":
        if (!isAddr(b.escrowAddress)) throw new Error("Escrow inválido.");
        return NextResponse.json({ ok: true, mode, ...(await chain.verify(b.escrowAddress, isAddr(b.orgAddress) ? b.orgAddress : undefined)) });
      default:
        throw new Error("Acción desconocida.");
    }
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 400 });
  }
}
