// Prueba de la lógica de cadena contra un Horizon falso que verifica firmas, umbrales, secuencia y reservas.
import assert from "node:assert/strict";
import { Account, Keypair, Transaction, Networks, Operation, Asset, Memo, TransactionBuilder, BASE_FEE } from "@stellar/stellar-sdk";
import * as chain from "../src/lib/chain";

type Acc = { seq: bigint; xlm: number; signers: Map<string, number>; th: [number, number, number]; trust: Set<string>; assets: Map<string, number>; sub: number };
const ledger = new Map<string, Acc>();
const payments: Array<Record<string, string>> = [];
let txCount = 0;

const notFound = () => Object.assign(new Error("Not Found"), { response: { status: 404 } });
const fail = (codes: object) => Object.assign(new Error("fail"), { response: { data: { extras: { result_codes: codes } } } });
const newAcc = (pub: string, xlm: number): Acc => ({ seq: 1000n, xlm, signers: new Map([[pub, 1]]), th: [0, 0, 0], trust: new Set(), assets: new Map(), sub: 0 });
const minBal = (a: Acc) => 1 + 0.5 * (a.signers.size - 1 + a.sub);

const fakeServer = {
  async loadAccount(pub: string) {
    const a = ledger.get(pub); if (!a) throw notFound();
    return new Account(pub, a.seq.toString());
  },
  async submitTransaction(tx: Transaction) {
    const src = ledger.get(tx.source); if (!src) throw fail({ transaction: "tx_no_source_account" });
    if (BigInt(tx.sequence) !== src.seq + 1n) throw fail({ transaction: "tx_bad_seq" });
    const weightOf = (acc: Acc) => {
      let w = 0; const seen = new Set<string>();
      for (const sig of tx.signatures) for (const [k, kw] of acc.signers) {
        if (!seen.has(k) && kw > 0 && Keypair.fromPublicKey(k).verify(tx.hash(), sig.signature)) { w += kw; seen.add(k); }
      }
      return w;
    };
    const need = (acc: Acc, level: 0 | 1 | 2) => Math.max(acc.th[level], 1) <= weightOf(acc);
    // Aplicar sobre copia
    const snapshot = new Map([...ledger].map(([k, v]) => [k, structuredClone({ ...v, signers: [...v.signers], trust: [...v.trust], assets: [...v.assets] })]));
    const restore = () => { ledger.clear(); for (const [k, v] of snapshot) ledger.set(k, { ...v, signers: new Map(v.signers), trust: new Set(v.trust), assets: new Map(v.assets) } as Acc); };
    try {
      for (const op of tx.operations as Array<Record<string, any>>) {
        const opSrc = ledger.get(op.source ?? tx.source)!;
        if (op.type === "createAccount") {
          if (!need(opSrc, 1)) throw fail({ operations: ["op_bad_auth"] });
          if (ledger.has(op.destination)) throw fail({ operations: ["op_already_exists"] });
          if (Number(op.startingBalance) < 1) throw fail({ operations: ["op_low_reserve"] });
          opSrc.xlm -= Number(op.startingBalance);
          ledger.set(op.destination, newAcc(op.destination, Number(op.startingBalance)));
        } else if (op.type === "changeTrust") {
          if (!need(opSrc, 1)) throw fail({ operations: ["op_bad_auth"] });
          opSrc.trust.add(`${op.line.code}:${op.line.issuer}`); opSrc.sub++;
        } else if (op.type === "setOptions") {
          if (!need(opSrc, 2)) throw fail({ operations: ["op_bad_auth"] });
          if (op.signer) opSrc.signers.set(op.signer.ed25519PublicKey, op.signer.weight);
          if (op.masterWeight !== undefined) opSrc.signers.set(op.source ?? tx.source, op.masterWeight);
          if (op.lowThreshold !== undefined) opSrc.th = [op.lowThreshold, op.medThreshold, op.highThreshold];
        } else if (op.type === "payment") {
          if (!need(opSrc, 1)) throw fail({ operations: ["op_bad_auth"] });
          const dst = ledger.get(op.destination); if (!dst) throw fail({ operations: ["op_no_destination"] });
          const asset: Asset = op.asset; const amt = Number(op.amount);
          if (asset.isNative()) {
            if (opSrc.xlm - amt < minBal(opSrc)) throw fail({ operations: ["op_underfunded"] });
            opSrc.xlm -= amt; dst.xlm += amt;
          } else {
            const key = `${asset.getCode()}:${asset.getIssuer()}`;
            if (!dst.trust.has(key)) throw fail({ operations: ["op_no_trust"] });
            dst.assets.set(key, (dst.assets.get(key) ?? 0) + amt);
          }
          payments.push({ type: "payment", asset_type: asset.isNative() ? "native" : "credit_alphanum12", from: op.source ?? tx.source, to: op.destination, amount: op.amount, transaction_hash: tx.hash().toString("hex"), memo: tx.memo.value ? Buffer.from(tx.memo.value as Uint8Array).toString("hex") : "" });
        }
      }
      src.xlm -= 0.00001; src.seq += 1n; txCount++;
      return { hash: tx.hash().toString("hex") };
    } catch (e) { restore(); throw e; }
  },
  payments() {
    let addr = "";
    const q = { forAccount(a: string) { addr = a; return q; }, order() { return q; }, limit() { return q; },
      async call() { return { records: payments.filter((p) => p.from === addr || p.to === addr) }; } };
    return q;
  },
};

chain.__setServer(fakeServer);
chain.__setFetch((async (url: string) => {
  const addr = new URL(url).searchParams.get("addr")!; ledger.set(addr, newAcc(addr, 10000)); return new Response("{}", { status: 200 });
}) as typeof fetch);

async function main() {
  process.env.FOUNDATION_SECRET = Keypair.random().secret();
  const F = chain.foundation().publicKey();

  // 1) Organización + trustline + Sello
  const org = await chain.initOrg();
  assert.equal(ledger.get(F)!.xlm < 10000, true, "fundación fondeada por friendbot y pagó");
  assert.ok(ledger.get(org.address)!.trust.has(`RENOVA:${F}`), "trustline RENOVA creada");
  await chain.grantSeal(org.address);
  assert.equal(ledger.get(org.address)!.assets.get(`RENOVA:${F}`), 1, "organización tiene 1 RENOVA");

  // 2) Escrow: clave maestra muerta, solo la fundación firma
  const esc = await chain.createEscrow();
  const ea = ledger.get(esc.address)!;
  assert.equal(ea.signers.get(esc.address), 0, "clave maestra del escrow en peso 0");
  assert.equal(ea.signers.get(F), 1, "fundación es el firmante");

  // 3) Donaciones
  await chain.donate(esc.address, chain.copToXlm(600000), "p1");
  await chain.donate(esc.address, chain.copToXlm(400000), "p1");
  assert.equal(Math.round((ea.xlm - 2) * 10) / 10, 100, "escrow recibió 100 XLM (1.000.000 COP)");

  // 4) Nadie más puede mover el escrow
  const thief = Keypair.random();
  ledger.set(thief.publicKey(), newAcc(thief.publicKey(), 100));
  const acc = await fakeServer.loadAccount(esc.address);
  const bad = new TransactionBuilder(acc, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.payment({ destination: thief.publicKey(), asset: Asset.native(), amount: "50" })).setTimeout(30).build();
  bad.sign(thief);
  await assert.rejects(fakeServer.submitTransaction(bad), "firma ajena rechazada");
  const bad2 = new TransactionBuilder(await fakeServer.loadAccount(esc.address), { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.payment({ destination: thief.publicKey(), asset: Asset.native(), amount: "50" })).setTimeout(30).build();
  bad2.sign(Keypair.fromSecret(process.env.FOUNDATION_SECRET!)); // la fundación sí puede (control custodial)
  // (no se envía: solo se comprueba arriba que una firma ajena falla)

  // 5) Liberación con hash de evidencia
  const evidence = "a".repeat(64);
  await chain.release(esc.address, org.address, chain.copToXlm(500000), evidence);
  const rel = payments.find((p) => p.from === esc.address)!;
  assert.equal(rel.memo, evidence, "el hash de evidencia viaja en el memo");
  await assert.rejects(chain.release(esc.address, org.address, chain.copToXlm(500000), "zz"), /Hash/);
  await assert.rejects(chain.release(esc.address, org.address, chain.copToXlm(900000), evidence), /Stellar rechaz/, "no se puede liberar más de lo que hay");

  // 6) Verificación en cadena
  const v = await chain.verify(esc.address, org.address);
  assert.ok(!v.simulated);
  if (!v.simulated) { assert.equal(Math.round(v.inXlm), 100); assert.equal(Math.round(v.outXlm), 50); }

  console.log(`OK modo live (fake horizon): ${txCount} transacciones válidas, escrow bloqueado, memo=hash, verify coincide`);

  // 7) Modo simulado
  chain.__setServer(null); process.env.CHAIN_MODE = "sim";
  const so = await chain.initOrg(); const se = await chain.createEscrow();
  assert.ok(so.txs.every((t) => t.simulated) && se.address.startsWith("G"));
  const sr = await chain.release(se.address, so.address, "10.0000000", evidence);
  assert.ok(sr.txs[0].simulated && /^[0-9a-f]{64}$/.test(sr.txs[0].hash));
  console.log("OK modo simulado");
}
main().catch((e) => { console.error("FALLÓ:", e); process.exit(1); });
