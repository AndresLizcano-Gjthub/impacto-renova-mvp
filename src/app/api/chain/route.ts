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
    const mode = await chain.getMode();
    if (b.action === "prepare-donation") {
      if (mode !== "live") return NextResponse.json({ ok: false, error: "Stellar Testnet no está disponible. No se puede simular una firma de billetera." }, { status: 503 });
      const cop = Number(b.amountCop);
      if (!isAddr(b.escrowAddress) || !isAddr(b.donorAddress)) throw new Error("Dirección de billetera o escrow inválida.");
      if (!Number.isSafeInteger(cop) || cop < chain.COP_PER_XLM || cop > 10000000) throw new Error("Monto de aporte inválido.");
      const projectId = String(b.projectId ?? "").replace(/[^A-Za-z0-9-]/g, "").slice(0, 20);
      if (!projectId) throw new Error("Identificador de proyecto inválido.");
      const amountXlm = chain.copToXlm(cop);
      const xdr = await chain.prepareDonorPayment(b.escrowAddress, amountXlm, projectId, b.donorAddress);
      return NextResponse.json({ ok: true, mode, xdr, amountXlm });
    }
    if (b.action === "submit-donation") {
      if (mode !== "live") return NextResponse.json({ ok: false, error: "Stellar Testnet no está disponible." }, { status: 503 });
      if (!isAddr(b.escrowAddress) || !isAddr(b.donorAddress) || typeof b.signedXdr !== "string" || b.signedXdr.length > 20000) throw new Error("Datos de transacción inválidos.");
      const cop = Number(b.amountCop);
      if (!Number.isSafeInteger(cop) || cop < chain.COP_PER_XLM || cop > 10000000) throw new Error("Monto de aporte inválido.");
      const projectId = String(b.projectId ?? "").replace(/[^A-Za-z0-9-]/g, "").slice(0, 20);
      const hash = await chain.submitDonorPayment(b.signedXdr, b.donorAddress, b.escrowAddress, chain.copToXlm(cop), projectId);
      return NextResponse.json({ ok: true, mode, hash });
    }
    if (b.action !== "verify" && !isFoundationAuthorized(req)) {
      return NextResponse.json({ ok: false, error: "Esta operación requiere acceso autorizado de la fundación." }, { status: 401 });
    }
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
