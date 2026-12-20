// Adaptador blockchain (solo servidor). Stellar TESTNET con @stellar/stellar-sdk.
//
// Diseño del escrow:
//  - Cada proyecto tiene una cuenta Stellar propia (la "cuenta escrow").
//  - La clave maestra de esa cuenta se pone en peso 0 y el único firmante es la fundación.
//    Nadie más puede mover los fondos; cualquiera puede auditarlos en la cadena.
//  - Cada liberación es un pago escrow -> organización con MemoHash = SHA-256 de la evidencia.
//  - El "Sello Renova" es un activo RENOVA emitido por la fundación a la cuenta de la organización.
//  - Ningún dato personal va a la cadena.
//
// Si no hay red hacia Horizon (o CHAIN_MODE=sim) funciona en modo simulado y lo informa.
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { Asset, BASE_FEE, Horizon, Keypair, Memo, Networks, Operation, TransactionBuilder, type xdr } from "@stellar/stellar-sdk";

export const HORIZON_URL = process.env.HORIZON_URL || "https://horizon-testnet.stellar.org";
export const FRIENDBOT_URL = process.env.FRIENDBOT_URL || "https://friendbot.stellar.org";
export const SEAL_CODE = "RENOVA";
export const COP_PER_XLM = 10000; // tasa de demostración
export const EXPLORER = "https://stellar.expert/explorer/testnet";

export type Mode = "live" | "sim";

// ---------- servidor Horizon (inyectable para pruebas) ----------
let serverOverride: Horizon.Server | null = null;
export function __setServer(s: unknown) { serverOverride = s as Horizon.Server; }
let _server: Horizon.Server | null = null;
const server = () => serverOverride ?? (_server ??= new Horizon.Server(HORIZON_URL));

let fetchOverride: typeof fetch | null = null;
export function __setFetch(f: typeof fetch) { fetchOverride = f; }
const doFetch: typeof fetch = (...a) => (fetchOverride ?? fetch)(...a);

// ---------- modo ----------
let modeCache: { mode: Mode; at: number } | null = null;
export function __resetMode() { modeCache = null; }
export async function getMode(): Promise<Mode> {
  const forced = process.env.CHAIN_MODE;
  if (forced === "live" || forced === "sim") return forced;
  if (serverOverride) return "live";
  if (modeCache && Date.now() - modeCache.at < 60_000) return modeCache.mode;
  let mode: Mode = "sim";
  try {
    const r = await doFetch(HORIZON_URL, { signal: AbortSignal.timeout(4000) });
    if (r.ok) mode = "live";
  } catch { /* sin red */ }
  modeCache = { mode, at: Date.now() };
  return mode;
}

// ---------- utilidades ----------
export const copToXlm = (cop: number) => (cop / COP_PER_XLM).toFixed(7);
const fakeHash = () => randomBytes(32).toString("hex");

let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

function explain(e: unknown): Error {
  const err = e as { response?: { data?: { extras?: { result_codes?: unknown }; detail?: string } }; message?: string };
  const codes = err?.response?.data?.extras?.result_codes;
  if (codes) return new Error("Stellar rechazó la transacción: " + JSON.stringify(codes));
  return new Error(err?.message || "Error de red con Stellar");
}

// ---------- clave de la fundación ----------
let foundationKp: Keypair | null = null;
export function foundation(): Keypair {
  if (foundationKp) return foundationKp;
  if (process.env.FOUNDATION_SECRET) return (foundationKp = Keypair.fromSecret(process.env.FOUNDATION_SECRET));
  const dir = path.join(process.cwd(), ".data");
  const file = path.join(dir, "foundation.json");
  try {
    const j = JSON.parse(fs.readFileSync(file, "utf8"));
    foundationKp = Keypair.fromSecret(j.secret);
  } catch {
    foundationKp = Keypair.random();
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ secret: foundationKp.secret(), note: "Solo testnet" }), { mode: 0o600 });
  }
  return foundationKp;
}

async function accountExists(pub: string) {
  try { await server().loadAccount(pub); return true; } catch (e) {
    if ((e as { response?: { status?: number } })?.response?.status === 404) return false;
    throw e;
  }
}

async function ensureFoundationFunded() {
  const kp = foundation();
  if (await accountExists(kp.publicKey())) return;
  const r = await doFetch(`${FRIENDBOT_URL}?addr=${encodeURIComponent(kp.publicKey())}`);
  if (!r.ok) throw new Error("Friendbot no pudo fondear la cuenta de la fundación (testnet).");
}

async function submit(sourcePub: string, ops: xdr.Operation[], signers: Keypair[], memo?: Memo): Promise<string> {
  const acc = await server().loadAccount(sourcePub);
  const b = new TransactionBuilder(acc, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET });
  ops.forEach((o) => b.addOperation(o));
  if (memo) b.addMemo(memo);
  b.setTimeout(60);
  const tx = b.build();
  signers.forEach((s) => tx.sign(s));
  const res = await server().submitTransaction(tx);
  return res.hash;
}

// ---------- API pública ----------
export type TxRef = { hash: string; simulated: boolean };
const ref = (hash: string, simulated: boolean): TxRef => ({ hash, simulated });

export async function info() {
  const mode = await getMode();
  return { mode, foundation: mode === "live" ? foundation().publicKey() : null, horizon: HORIZON_URL };
}

/** Crea la cuenta de la organización y su trustline al sello RENOVA. */
export async function initOrg(): Promise<{ address: string; txs: TxRef[] }> {
  if ((await getMode()) === "sim") return { address: Keypair.random().publicKey(), txs: [ref(fakeHash(), true), ref(fakeHash(), true)] };
  return serial(async () => {
    try {
      await ensureFoundationFunded();
      const f = foundation();
      const org = Keypair.random();
      const h1 = await submit(f.publicKey(), [Operation.createAccount({ destination: org.publicKey(), startingBalance: "3" })], [f]);
      const seal = new Asset(SEAL_CODE, f.publicKey());
      const h2 = await submit(org.publicKey(), [Operation.changeTrust({ asset: seal })], [org]);
      return { address: org.publicKey(), txs: [ref(h1, false), ref(h2, false)] };
    } catch (e) { throw explain(e); }
  });
}

/** Emite el Sello Renova (1 RENOVA) a la organización. */
export async function grantSeal(orgAddress: string): Promise<{ txs: TxRef[] }> {
  if ((await getMode()) === "sim") return { txs: [ref(fakeHash(), true)] };
  return serial(async () => {
    try {
      const f = foundation();
      const h = await submit(f.publicKey(), [Operation.payment({ destination: orgAddress, asset: new Asset(SEAL_CODE, f.publicKey()), amount: "1" })], [f]);
      return { txs: [ref(h, false)] };
    } catch (e) { throw explain(e); }
  });
}

/** Crea la cuenta escrow del proyecto: solo la fundación puede firmar movimientos. */
export async function createEscrow(): Promise<{ address: string; txs: TxRef[] }> {
  if ((await getMode()) === "sim") return { address: Keypair.random().publicKey(), txs: [ref(fakeHash(), true), ref(fakeHash(), true)] };
  return serial(async () => {
    try {
      await ensureFoundationFunded();
      const f = foundation();
      const esc = Keypair.random();
      const h1 = await submit(f.publicKey(), [Operation.createAccount({ destination: esc.publicKey(), startingBalance: "2" })], [f]);
      const h2 = await submit(esc.publicKey(), [
        Operation.setOptions({
          signer: { ed25519PublicKey: f.publicKey(), weight: 1 },
          masterWeight: 0, lowThreshold: 1, medThreshold: 1, highThreshold: 1,
        }),
      ], [esc]);
      return { address: esc.publicKey(), txs: [ref(h1, false), ref(h2, false)] };
    } catch (e) { throw explain(e); }
  });
}

/** Aporte: una billetera de prueba (fondeada por la fundación) paga al escrow. */
export async function donate(escrowAddress: string, amountXlm: string, projectId: string): Promise<{ donorAddress: string; txs: TxRef[] }> {
  if ((await getMode()) === "sim") return { donorAddress: Keypair.random().publicKey(), txs: [ref(fakeHash(), true), ref(fakeHash(), true)] };
  return serial(async () => {
    try {
      await ensureFoundationFunded();
      const f = foundation();
      const donor = Keypair.random();
      const start = (Number(amountXlm) + 2).toFixed(7);
      const h1 = await submit(f.publicKey(), [Operation.createAccount({ destination: donor.publicKey(), startingBalance: start })], [f]);
      const h2 = await submit(donor.publicKey(), [Operation.payment({ destination: escrowAddress, asset: Asset.native(), amount: amountXlm })], [donor], Memo.text(`DON-${projectId}`.slice(0, 28)));
      return { donorAddress: donor.publicKey(), txs: [ref(h1, false), ref(h2, false)] };
    } catch (e) { throw explain(e); }
  });
}

/** Liberación de un hito: escrow -> organización, firmada por la fundación, con el hash de la evidencia. */
export async function release(escrowAddress: string, orgAddress: string, amountXlm: string, evidenceHashHex: string): Promise<{ txs: TxRef[] }> {
  if (!/^[0-9a-f]{64}$/i.test(evidenceHashHex)) throw new Error("Hash de evidencia inválido.");
  if ((await getMode()) === "sim") return { txs: [ref(fakeHash(), true)] };
  return serial(async () => {
    try {
      const f = foundation();
      const h = await submit(escrowAddress, [Operation.payment({ destination: orgAddress, asset: Asset.native(), amount: amountXlm })], [f], Memo.hash(evidenceHashHex));
      return { txs: [ref(h, false)] };
    } catch (e) { throw explain(e); }
  });
}

/** Lee la cadena y devuelve cuánto entró y cuánto salió del escrow. */
export async function verify(escrowAddress: string, orgAddress?: string) {
  if ((await getMode()) === "sim") return { simulated: true as const };
  try {
    const f = foundation().publicKey();
    const page = await server().payments().forAccount(escrowAddress).order("asc").limit(200).call();
    let inXlm = 0, outXlm = 0;
    const inHashes: string[] = [], outHashes: string[] = [];
    for (const p of page.records as unknown as Array<Record<string, string>>) {
      if (p.type !== "payment" || p.asset_type !== "native") continue;
      if (p.to === escrowAddress && p.from !== f) { inXlm += Number(p.amount); inHashes.push(p.transaction_hash); }
      if (p.from === escrowAddress && (!orgAddress || p.to === orgAddress)) { outXlm += Number(p.amount); outHashes.push(p.transaction_hash); }
    }
    return { simulated: false as const, inXlm, outXlm, inHashes, outHashes };
  } catch (e) { throw explain(e); }
}
