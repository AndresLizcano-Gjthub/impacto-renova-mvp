"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Award, BadgeCheck, CheckCircle2, CircleDollarSign, Clock3, ExternalLink, FileCheck2, Heart, LockKeyhole, Plus, Printer, RefreshCw, ShieldCheck, Trash2, Upload, X, AlertTriangle } from "lucide-react";
import {
  AppState, Donation, MODULES, ModuleKey, Org, Project, STORAGE_KEY, TxRef, acctUrl, inEscrow, initialState, money, pct, raised, released, sha256Hex, short, txUrl,
} from "@/lib/data";

type Mode = "live" | "sim";
type Tab = "proyectos" | "organizacion" | "fundacion";
type Notice = { kind: "ok" | "err"; text: string } | null;
type VerifyRes = { simulated: true } | { simulated: false; inXlm: number; outXlm: number };

const COP_PER_XLM = 10000;
const nowIso = () => new Date().toISOString();
const fmtDate = (iso: string) => new Date(iso).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" });

export default function Home() {
  const [state, setState] = useState<AppState>(initialState);
  const [hydrated, setHydrated] = useState(false);
  const [mode, setMode] = useState<Mode | null>(null);
  const [foundationAddr, setFoundationAddr] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("proyectos");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [cert, setCert] = useState<{ projectId: string; donationId: string } | null>(null);
  const [orgId, setOrgId] = useState("o1");
  const [showCreate, setShowCreate] = useState(false);
  const [adminTokenInput, setAdminTokenInput] = useState("");
  const [adminAuthed, setAdminAuthed] = useState(false);

  // ---------- persistencia ----------
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) setState(JSON.parse(raw));
    } catch { /* sin almacenamiento */ }
    setHydrated(true);
    const savedAdminToken = sessionStorage.getItem("impacto.foundationToken");
    if (savedAdminToken) {
      fetch("/api/chain", { method: "POST", headers: { "content-type": "application/json", "x-foundation-token": savedAdminToken }, body: JSON.stringify({ action: "auth-check" }) })
        .then((r) => { if (r.ok) setAdminAuthed(true); else sessionStorage.removeItem("impacto.foundationToken"); })
        .catch(() => sessionStorage.removeItem("impacto.foundationToken"));
    }
    fetch("/api/chain").then((r) => r.json()).then((j) => { setMode(j.mode); setFoundationAddr(j.foundation); }).catch(() => setMode("sim"));
  }, []);
  useEffect(() => {
    if (!hydrated) return;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* ignorar */ }
  }, [state, hydrated]);

  // ---------- helpers de estado ----------
  const patchProject = useCallback((id: string, fn: (p: Project) => Project) =>
    setState((s) => ({ ...s, projects: s.projects.map((p) => (p.id === id ? fn(p) : p)) })), []);
  const patchOrg = useCallback((id: string, fn: (o: Org) => Org) =>
    setState((s) => ({ ...s, orgs: s.orgs.map((o) => (o.id === id ? fn(o) : o)) })), []);

  async function call<T>(action: string, body: object = {}): Promise<T> {
    const token = sessionStorage.getItem("impacto.foundationToken") ?? "";
    const r = await fetch("/api/chain", { method: "POST", headers: { "content-type": "application/json", "x-foundation-token": token }, body: JSON.stringify({ action, ...body }) });
    const j = await r.json();
    if (!r.ok || !j.ok) throw new Error(j.error || "No se pudo completar la operación.");
    if (j.mode) setMode(j.mode);
    return j as T;
  }
  async function authenticateFoundation() {
    const token = adminTokenInput.trim();
    const r = await fetch("/api/chain", { method: "POST", headers: { "content-type": "application/json", "x-foundation-token": token }, body: JSON.stringify({ action: "auth-check" }) });
    const j = await r.json();
    if (!r.ok || !j.ok) throw new Error(j.error || "No se pudo validar el acceso.");
    sessionStorage.setItem("impacto.foundationToken", token);
    setAdminAuthed(true);
    setAdminTokenInput("");
    ok("Acceso autorizado para esta sesión.");
  }
  function logoutFoundation() {
    sessionStorage.removeItem("impacto.foundationToken");
    setAdminAuthed(false);
    ok("Sesión de fundación cerrada.");
  }
  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label); setNotice(null);
    try { await fn(); } catch (e) { setNotice({ kind: "err", text: (e as Error).message }); } finally { setBusy(null); }
  }
  const ok = (text: string) => setNotice({ kind: "ok", text });

  /** Crea la cuenta de la organización (y la deja lista para recibir el Sello) si todavía no existe en la cadena. */
  async function ensureOrg(org: Org): Promise<Org> {
    let o = org;
    if (!o.address) {
      const r = await call<{ address: string; txs: TxRef[] }>("init-org");
      o = { ...o, address: r.address, accountTxs: r.txs };
      patchOrg(o.id, () => o);
    }
    if (o.sealed && !o.sealTx) {
      const r = await call<{ txs: TxRef[] }>("grant-seal", { orgAddress: o.address });
      o = { ...o, sealTx: r.txs[0] };
      patchOrg(o.id, () => o);
    }
    return o;
  }

  // ---------- acciones ----------
  const completeModule = (id: string, k: ModuleKey) => patchOrg(id, (o) => ({ ...o, modules: { ...o.modules, [k]: true } }));
  const requestSeal = (id: string) => { patchOrg(id, (o) => ({ ...o, sealRequested: true })); ok("Solicitud enviada a Reciclando Sonrisas. La fundación revisará tu formación."); };

  const grantSeal = (org: Org) => run("Emitiendo el Sello Renova en Stellar…", async () => {
    const withAcc = await ensureOrg({ ...org, sealed: true });
    patchOrg(org.id, () => ({ ...withAcc, sealRequested: true, sealed: true }));
    ok(`Sello Renova otorgado a ${org.name}.`);
  });

  const publish = (orgId: string, f: { title: string; description: string; emoji: string; category: string; milestones: { title: string; amount: number }[] }) =>
    run("Creando el escrow del proyecto en Stellar…", async () => {
      const r = await call<{ address: string; txs: TxRef[] }>("create-escrow");
      const goal = f.milestones.reduce((s, m) => s + m.amount, 0);
      const p: Project = {
        id: "p" + Date.now(), orgId, title: f.title, description: f.description, emoji: f.emoji, category: f.category, goal, donations: [],
        milestones: f.milestones.map((m) => ({ ...m, status: "Pendiente" })), escrow: { address: r.address, txs: r.txs },
      };
      setState((s) => ({ ...s, projects: [p, ...s.projects] }));
      setShowCreate(false); setTab("proyectos"); setActiveId(p.id);
      ok("Campaña publicada. Su escrow ya existe y solo la fundación puede liberar fondos.");
    });

  const createEscrowForProject = (p: Project) => run("Creando escrow verificable en Stellar Testnet…", async () => {
    if (!adminAuthed) throw new Error("Autoriza primero el panel de fundación.");
    if (p.escrow) throw new Error("Este proyecto ya tiene una cuenta escrow.");
    const r = await call<{ address: string; txs: TxRef[] }>("create-escrow");
    patchProject(p.id, (x) => ({ ...x, escrow: { address: r.address, txs: r.txs } }));
    ok("Escrow creado en Stellar Testnet. La campaña ya puede recibir aportes firmados por Varial.");
  });

  const donate = (p: Project, amount: number, alias: string, hash: string) => {
    const d: Donation = { id: "d" + Date.now(), alias: alias.trim().slice(0, 30) || "Donante anónimo", amount, tx: { hash, simulated: false }, at: nowIso() };
    patchProject(p.id, (x) => ({ ...x, donations: [...x.donations, d] }));
    setCert({ projectId: p.id, donationId: d.id });
    ok("¡Aporte confirmado en Stellar Testnet! Ya puedes abrir el comprobante de la transacción.");
  };

  const submitEvidence = (p: Project, i: number, note: string, url: string, file: File | null) => run("Calculando la huella de la evidencia…", async () => {
    if (!note.trim() && !url.trim() && !file) throw new Error("Agrega una descripción, un enlace o un archivo como evidencia.");
    if (file && file.size > 15 * 1024 * 1024) throw new Error("El archivo supera 15 MB.");
    const hash = file ? await sha256Hex(await file.arrayBuffer()) : await sha256Hex(`${note.trim()}|${url.trim()}`);
    patchProject(p.id, (x) => ({
      ...x, milestones: x.milestones.map((m, k) => k === i ? { ...m, status: "Evidencia enviada", rejectReason: undefined, evidence: { note: note.trim(), url: url.trim(), fileName: file?.name ?? "", hash, at: nowIso() } } : m),
    }));
    ok("Huella SHA-256 calculada en este navegador y guardada en los datos locales de demostración. La liberación autorizada puede incluir esa huella en Stellar Testnet.");
  });

  const approve = (p: Project, i: number) => run("Liberando fondos desde el escrow…", async () => {
    const m = p.milestones[i];
    if (!m.evidence) throw new Error("Este hito no tiene evidencia.");
    if (inEscrow(p) < m.amount) throw new Error(`Aún no hay fondos suficientes en el escrow: faltan ${money(m.amount - inEscrow(p))} para liberar este hito.`);
    if (!p.escrow) throw new Error("El proyecto aún no tiene escrow.");
    const org = state.orgs.find((o) => o.id === p.orgId)!;
    const o = await ensureOrg(org);
    const r = await call<{ txs: TxRef[] }>("release", { escrowAddress: p.escrow.address, orgAddress: o.address, amountCop: m.amount, evidenceHash: m.evidence.hash });
    patchProject(p.id, (x) => ({ ...x, milestones: x.milestones.map((mm, k) => k === i ? { ...mm, status: "Liberado", releaseTx: r.txs[0], at: nowIso() } : mm) }));
    ok(`Hito liberado: ${money(m.amount)} pasaron del escrow a ${org.name}.`);
  });

  const reject = (p: Project, i: number, reason: string) => {
    patchProject(p.id, (x) => ({ ...x, milestones: x.milestones.map((m, k) => k === i ? { ...m, status: "Rechazado", rejectReason: reason.trim() || "La evidencia no es suficiente." } : m) }));
    ok("Evidencia devuelta a la organización para que la complete.");
  };

  const resetDemo = () => { setState(initialState()); setActiveId(null); setCert(null); setNotice(null); ok("Demostración reiniciada."); };

  // ---------- derivados ----------
  const orgOf = (p: Project) => state.orgs.find((o) => o.id === p.orgId)!;
  const active = state.projects.find((p) => p.id === activeId) ?? null;
  const certData = useMemo(() => {
    if (!cert) return null;
    const p = state.projects.find((x) => x.id === cert.projectId); const d = p?.donations.find((x) => x.id === cert.donationId);
    return p && d ? { p, d } : null;
  }, [cert, state.projects]);
  const totals = useMemo(() => ({
    raised: state.projects.reduce((s, p) => s + raised(p), 0),
    released: state.projects.reduce((s, p) => s + released(p), 0),
    sealed: state.orgs.filter((o) => o.sealed).length,
  }), [state]);
  const pendingEvidence = state.projects.flatMap((p) => p.milestones.map((m, i) => ({ p, m, i }))).filter((x) => x.m.status === "Evidencia enviada");
  const pendingSeals = state.orgs.filter((o) => o.sealRequested && !o.sealed);

  return (
    <main>
      <header className="topbar">
        <a className="brand" href="#"><span className="brand-mark">i</span><span>impacto<span className="brand-dot">.</span></span></a>
        <nav>
          <button className={tab === "proyectos" ? "navlink active" : "navlink"} onClick={() => setTab("proyectos")}>Explorar proyectos</button>
          <button className={tab === "organizacion" ? "navlink active" : "navlink"} onClick={() => setTab("organizacion")}>Mi organización</button>
          <button className={tab === "fundacion" ? "navlink active" : "navlink"} onClick={() => setTab("fundacion")}>Panel de fundación{pendingEvidence.length + pendingSeals.length > 0 && <span className="badge-count">{pendingEvidence.length + pendingSeals.length}</span>}</button>
        </nav>
        <button className="outline-btn" onClick={() => { setTab("organizacion"); setShowCreate(true); }}><Plus size={16} /> Publicar proyecto</button>
      </header>

      <div className={`chainbar ${mode === "live" ? "live" : "sim"}`} role="status">
        <span className="chain-dot" />
        <span>
        {mode === null && "Conectando con Stellar…"}
        {mode === "live" && <>Stellar <b>testnet</b> en vivo · cada aporte y liberación es una transacción real de prueba{foundationAddr && <> · <a href={acctUrl(foundationAddr)} target="_blank" rel="noreferrer">cuenta de la fundación <ExternalLink size={12} /></a></>}</>}
        {mode === "sim" && <>Modo <b>simulado</b>: este servidor no tiene salida a Stellar. El flujo funciona igual, pero los hashes no existen en la cadena.</>}
        </span>
      </div>

      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow"><span className="eyebrow-dot" /> BLOQUE SOLIDARIO · RENOVA</div>
          <h1>De la capacitación al<br /><em>financiamiento.</em></h1>
          <p>Una organización que completa su proceso de fortalecimiento puede presentar una campaña con hitos. En este prototipo, los aportes se prueban en Stellar Testnet y cada liberación autorizada queda trazable.</p>
          <div className="hero-actions"><button className="primary-btn" onClick={() => { setTab("proyectos"); setTimeout(() => document.getElementById("projects")?.scrollIntoView({ behavior: "smooth" }), 50); }}>Ver proyectos <ArrowRight size={17} /></button><span className="secure-note"><ShieldCheck size={16} /> Escrow por hitos en Stellar</span></div>
        </div>
        <div className="hero-art">
          <div className="orbit orbit-one" /><div className="orbit orbit-two" />
          <div className="hero-card"><div className="hero-card-top"><span>ESCROW EN STELLAR</span><span className="live-dot" /></div><div className="hero-emoji">🥁</div><div className="hero-card-title">Tu aporte espera.<br /><strong>La evidencia lo libera.</strong></div><div className="mini-progress"><span /></div><div className="hero-card-foot"><span>Fondos con propósito</span><b>Auditable en testnet</b></div></div>
          <div className="floating-tag"><BadgeCheck size={15} /> Evidencia por cada hito</div>
          <div className="floating-coin"><LockKeyhole size={19} /></div>
        </div>
      </section>

      <section className="stats">
        <div><span className="stat-label">CASOS DE DEMOSTRACIÓN</span><strong>{state.projects.length.toString().padStart(2, "0")}</strong><small>Datos de ejemplo en este navegador</small></div>
        <div><span className="stat-label">APORTES DE PRUEBA</span><strong>{money(totals.raised)}</strong><small>Equivalencia de demostración COP/XLM</small></div>
        <div><span className="stat-label">SELLOS EN TESTNET</span><strong>{totals.sealed}</strong><small>Solo cuentan los emitidos en esta sesión</small></div>
      </section>

      {notice && <div className={`notice ${notice.kind}`}>{notice.kind === "ok" ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}<span>{notice.text}</span><button onClick={() => setNotice(null)} aria-label="Cerrar"><X size={16} /></button></div>}

      {tab === "proyectos" && <section className="projects-section" id="projects">
        <div className="section-heading"><div><div className="eyebrow">INICIATIVAS CON PROPÓSITO</div><h2>Proyectos que merecen<br /><em>una oportunidad.</em></h2></div><p>Los casos de ejemplo muestran el recorrido. Los aportes de prueba solo se habilitan cuando la organización obtiene el Sello Renova en esta demostración.</p></div>
        <div className="project-grid">
          {state.projects.map((p) => {
            const org = orgOf(p); const r = raised(p);
            return <article className="project-card" key={p.id}>
              <div className="project-visual"><span className="project-emoji">{p.emoji}</span><span className="category">{p.category}</span>{p.demo && <span className="verified">Caso de demostración</span>}{org.sealed && <span className="verified"><BadgeCheck size={14} /> Sello Renova en testnet</span>}</div>
              <div className="project-content"><div className="org">{org.name} · {org.location}</div><h3>{p.title}</h3><p>{p.description}</p>
                <div className="progress-meta"><span>{money(r)} <small>en escrow</small></span><b>{pct(r, p.goal)}%</b></div>
                <div className="progress"><span style={{ width: `${pct(r, p.goal)}%` }} /></div>
                <div className="goal-row"><span>Meta: {money(p.goal)}</span><span>{p.milestones.filter((m) => m.status === "Liberado").length}/{p.milestones.length} hitos liberados</span></div>
                <button className="card-btn" onClick={() => { setActiveId(p.id); setNotice(null); }}>Ver proyecto y aportar <ArrowRight size={16} /></button>
              </div>
            </article>;
          })}
        </div>
      </section>}

      {tab === "organizacion" && <OrgPanel state={state} orgId={orgId} setOrgId={setOrgId} onModule={completeModule} onRequest={requestSeal} onEvidence={submitEvidence} onCreate={() => setShowCreate(true)} onOpen={setActiveId} />}

      {tab === "fundacion" && <FoundationPanel state={state} pendingSeals={pendingSeals} pendingEvidence={pendingEvidence} adminAuthed={adminAuthed} adminTokenInput={adminTokenInput} setAdminTokenInput={setAdminTokenInput} onAuthenticate={() => run("Validando acceso de fundación…", authenticateFoundation)} onLogout={logoutFoundation} onGrant={grantSeal} onApprove={approve} onReject={reject} onCert={(pid, did) => setCert({ projectId: pid, donationId: did })} onReset={resetDemo} onOpen={setActiveId} onCreateEscrow={createEscrowForProject} />}

      <section className="how-section"><div className="eyebrow">ASÍ FUNCIONA</div><h2>De la intención al <em>impacto.</em></h2><div className="steps">
        <div className="step"><span>01</span><div className="step-icon"><BadgeCheck /></div><h3>Fortalecimiento y Sello</h3><p>La organización completa los módulos de Renova y la fundación emite su Sello como activo RENOVA en Stellar.</p></div>
        <div className="step"><span>02</span><div className="step-icon"><Heart /></div><h3>Campaña con hitos</h3><p>Publica meta, presupuesto y entregables. Se crea un escrow propio, que solo la fundación puede mover.</p></div>
        <div className="step"><span>03</span><div className="step-icon"><ShieldCheck /></div><h3>Donación protegida</h3><p>Los aportes quedan en el escrow. Se liberan por hito cuando hay evidencia aprobada, y su huella va en la transacción.</p></div>
        <div className="step"><span>04</span><div className="step-icon"><CircleDollarSign /></div><h3>Transparencia total</h3><p>Cuánto entró, cuánto salió y con qué evidencia, verificable en el explorador. Sin datos personales en la cadena.</p></div>
      </div></section>

      <footer><a className="brand" href="#"><span className="brand-mark">i</span><span>impacto<span className="brand-dot">.</span></span></a><span>Propuesta para Reciclando Sonrisas · Renova · Bloque Solidario</span><span className="footer-note">Prototipo en Stellar testnet: sin dinero real.</span></footer>

      {active && <ProjectModal p={active} org={orgOf(active)} mode={mode} onClose={() => setActiveId(null)} onDonate={donate} onCert={(did) => setCert({ projectId: active.id, donationId: did })} call={call} />}
      {showCreate && <CreateModal org={state.orgs.find((o) => o.id === orgId)!} orgs={state.orgs} orgId={orgId} setOrgId={setOrgId} onClose={() => setShowCreate(false)} onPublish={publish} />}
      {certData && <CertModal p={certData.p} d={certData.d} org={orgOf(certData.p)} onClose={() => setCert(null)} />}
      {busy && <div className="busy" role="alert"><div className="busy-box"><RefreshCw className="spin" size={22} /><span>{busy}</span></div></div>}
    </main>
  );
}

/* ====================== utilidades de UI ====================== */
function TxLink({ tx, label }: { tx: TxRef; label?: string }) {
  if (tx.simulated) return <span className="tx sim" title="Transacción simulada: no existe en la cadena">{label ? label + " · " : ""}{short(tx.hash, 6)} <i>simulado</i></span>;
  return <a className="tx" href={txUrl(tx)} target="_blank" rel="noreferrer">{label ? label + " · " : ""}{short(tx.hash, 6)} <ExternalLink size={12} /></a>;
}
let modalSeq = 0; const modalStack: number[] = [];
function Modal({ children, onClose, wide, className = "" }: { children: React.ReactNode; onClose: () => void; wide?: boolean; className?: string }) {
  const cb = useRef(onClose); cb.current = onClose;
  useEffect(() => {
    const id = ++modalSeq; modalStack.push(id);
    const f = (e: KeyboardEvent) => { if (e.key === "Escape" && modalStack[modalStack.length - 1] === id) cb.current(); };
    window.addEventListener("keydown", f);
    return () => { window.removeEventListener("keydown", f); modalStack.splice(modalStack.indexOf(id), 1); };
  }, []);
  return <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}><div className={`modal ${wide ? "wide" : ""} ${className}`}><button className="modal-close" onClick={onClose} aria-label="Cerrar"><X /></button>{children}</div></div>;
}
const statusClass = (s: string) => s === "Liberado" ? "st-ok" : s === "Evidencia enviada" ? "st-review" : s === "Rechazado" ? "st-bad" : "st-wait";

/* ====================== modal de proyecto + transparencia ====================== */
function ProjectModal({ p, org, mode, onClose, onDonate, onCert, call }: {
  p: Project; org: Org; mode: Mode | null; onClose: () => void; onDonate: (p: Project, amount: number, alias: string, hash: string) => void; onCert: (did: string) => void;
  call: <T>(a: string, b?: object) => Promise<T>;
}) {
  const [amount, setAmount] = useState("50000");
  const [alias, setAlias] = useState("");
  const [err, setErr] = useState("");
  const [walletAddress, setWalletAddress] = useState("");
  const [walletBusy, setWalletBusy] = useState(false);
  const [ver, setVer] = useState<VerifyRes | null>(null);
  const [verErr, setVerErr] = useState("");
  const r = raised(p), rel = released(p), esc = inEscrow(p);
  const remaining = Math.max(0, p.goal - r);

  const verify = useCallback(async () => {
    if (!p.escrow) return;
    setVerErr("");
    try { setVer(await call<VerifyRes>("verify", { escrowAddress: p.escrow.address, orgAddress: org.address })); }
    catch (e) { setVerErr((e as Error).message); }
  }, [p.escrow, org.address, call]);
  useEffect(() => { if (mode === "live" && p.escrow) void verify(); }, [mode, p.escrow, p.donations.length, rel, verify]);

  async function connectWallet() {
    setErr("");
    const api = (window as Window & { freighterApi?: { isConnected: () => Promise<{ isConnected: boolean; error?: { message: string } }>; requestAccess: () => Promise<{ address?: string; error?: { message: string } }> } }).freighterApi;
    if (!api) { setErr("No se pudo cargar Varial. Recarga la página e instala la extensión oficial en Chrome o Firefox."); return; }
    setWalletBusy(true);
    try {
      const installed = await api.isConnected();
      if (!installed.isConnected) throw new Error("No encuentro la extensión Varial. Instálala en este navegador.");
      const result = await api.requestAccess();
      const address = result.address;
      if (result.error) throw new Error(result.error.message);
      if (!address || !/^G[A-Z2-7]{55}$/.test(address)) throw new Error("Varial no devolvió una dirección Stellar válida.");
      setWalletAddress(address);
    } catch (e) { setErr((e as Error).message || "No se pudo conectar Varial."); }
    finally { setWalletBusy(false); }
  }
  async function go() {
    const a = Number(amount);
    if (!Number.isFinite(a) || a < COP_PER_XLM) return setErr(`El aporte mínimo es ${money(COP_PER_XLM)}.`);
    if (a > remaining) return setErr(`La campaña solo necesita ${money(remaining)} más.`);
    if (!Number.isInteger(a)) return setErr("Ingresa un valor entero en pesos.");
    if (!walletAddress) return setErr("Conecta primero tu billetera Varial.");
    if (!p.escrow) return setErr("Esta campaña todavía no tiene una cuenta escrow creada en Stellar.");
    if (!org.sealed) return setErr("La organización debe tener su Sello Renova emitido en Stellar.");
    setErr(""); setWalletBusy(true);
    try {
      const prepare = await fetch("/api/chain", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "prepare-donation", escrowAddress: p.escrow.address, donorAddress: walletAddress, amountCop: a, projectId: p.id }) });
      const prepared = await prepare.json();
      if (!prepare.ok || !prepared.ok || !prepared.xdr) throw new Error(prepared.error || "No se pudo preparar el pago.");
      const api = (window as Window & { freighterApi?: { signTransaction: (xdr: string, opts: { network: "TESTNET"; address: string }) => Promise<{ signedTxXdr?: string; signerAddress?: string; error?: { message: string } }> } }).freighterApi;
      if (!api) throw new Error("La extensión Varial dejó de estar disponible.");
      const signed = await api.signTransaction(prepared.xdr, { network: "TESTNET", address: walletAddress });
      if (signed.error) throw new Error(signed.error.message);
      if (signed.signerAddress && signed.signerAddress !== walletAddress) throw new Error("La firma proviene de otra cuenta de Varial.");
      const signedXdr = signed.signedTxXdr;
      if (!signedXdr) throw new Error("Varial no devolvió la transacción firmada.");
      const submitted = await fetch("/api/chain", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "submit-donation", signedXdr, escrowAddress: p.escrow.address, donorAddress: walletAddress, amountCop: a, projectId: p.id }) });
      const result = await submitted.json();
      if (!submitted.ok || !result.ok || !result.hash) throw new Error(result.error || "Stellar no confirmó el aporte.");
      onDonate(p, a, alias, result.hash);
    } catch (e) { setErr((e as Error).message || "No se pudo completar el aporte."); }
    finally { setWalletBusy(false); }
  }
  const expectedIn = r / COP_PER_XLM, expectedOut = rel / COP_PER_XLM;
  const match = ver && !ver.simulated && Math.abs(ver.inXlm - expectedIn) < 0.001 && Math.abs(ver.outXlm - expectedOut) < 0.001;

  return <Modal onClose={onClose} wide>
    <div className="modal-emoji">{p.emoji}</div><div className="eyebrow">{p.category}</div><h2>{p.title}</h2><p>{p.description}</p>
    <div className="modal-org">{org.name} · {org.location} {org.sealed ? <span><BadgeCheck size={14} /> Sello Renova en testnet{org.sealTx && <> · <TxLink tx={org.sealTx} /></>}</span> : <span className="status pending">Sello pendiente</span>}</div>

    <h4>Transparencia en tiempo real</h4>
    <div className="trans-grid">
      <div><span>Entró al escrow</span><b>{money(r)}</b><small>≈ {(r / COP_PER_XLM).toFixed(2)} XLM de prueba</small></div>
      <div><span>Liberado a la organización</span><b>{money(rel)}</b><small>{p.milestones.filter((m) => m.status === "Liberado").length} de {p.milestones.length} hitos</small></div>
      <div><span>Protegido en escrow</span><b>{money(esc)}</b><small>Meta {money(p.goal)}</small></div>
    </div>
    <div className="progress"><span style={{ width: `${pct(r, p.goal)}%` }} /></div>
    {p.escrow ? <div className="escrow-box">
      <div><LockKeyhole size={14} /> Cuenta escrow: {mode === "sim" || p.escrow.txs.some((t) => t.simulated) ? <code>{short(p.escrow.address, 10)} <i>simulada</i></code> : <a href={acctUrl(p.escrow.address)} target="_blank" rel="noreferrer"><code>{short(p.escrow.address, 10)}</code> <ExternalLink size={12} /></a>}</div>
      <div className="verify-row">
        <button className="tiny-btn" onClick={verify} disabled={mode === "sim"}><RefreshCw size={12} /> Verificar en Stellar</button>
        {mode === "sim" && <small>Sin conexión a Stellar en este servidor.</small>}
        {ver && !ver.simulated && <small className={match ? "okc" : "badc"}>{match ? "✔ La cadena coincide:" : "⚠ Diferencia con el registro local:"} entraron {ver.inXlm.toFixed(2)} XLM y salieron {ver.outXlm.toFixed(2)} XLM</small>}
        {verErr && <small className="badc">{verErr}</small>}
      </div>
    </div> : <div className="escrow-box"><LockKeyhole size={14} /> El escrow de esta campaña se crea con el primer aporte.</div>}

    <h4>¿En qué se utilizará? Hitos y evidencia</h4>
    {p.milestones.map((m, i) => <div className="modal-milestone-x" key={i}>
      <div className="mm-head"><span className="mm-title">{i + 1}. {m.title}</span><b>{money(m.amount)}</b><span className={`pill ${statusClass(m.status)}`}>{m.status}</span></div>
      {m.evidence && <div className="mm-evidence"><FileCheck2 size={14} /> <span>{m.evidence.note || m.evidence.fileName || "Evidencia adjunta"}{m.evidence.url && <> · <a href={m.evidence.url} target="_blank" rel="noreferrer">ver enlace</a></>}</span><code title="Huella SHA-256 de la evidencia">sha256 {short(m.evidence.hash, 6)}</code></div>}
      {m.rejectReason && <div className="mm-evidence bad">Devuelto: {m.rejectReason}</div>}
      {m.releaseTx && <div className="mm-evidence"><CheckCircle2 size={14} /> Liberado el {fmtDate(m.at!)} · <TxLink tx={m.releaseTx} label="transacción" /></div>}
    </div>)}

    <h4>Aportes registrados ({p.donations.length})</h4>
    {p.donations.length === 0 ? <p className="muted">Aún no hay aportes. Sé la primera persona en apoyar.</p> :
      <div className="don-list">{p.donations.slice().reverse().map((d) => <div className="don" key={d.id}><span>{d.alias}</span><b>{money(d.amount)}</b><TxLink tx={d.tx} /><button className="tiny-btn" onClick={() => onCert(d.id)}><Award size={12} /> Certificado</button></div>)}</div>}

    {remaining > 0 ? <>
      <div className="wallet-connect">
        {walletAddress ? <div className="escrow-box"><BadgeCheck size={15} /> Varial conectada · <code>{short(walletAddress, 9)}</code><button className="tiny-btn" onClick={async () => { const api = (window as Window & { freighterApi?: { disconnect?: () => Promise<{ error?: { message: string } }> } }).freighterApi; try { await api?.disconnect?.(); } finally { setWalletAddress(""); } }}>Desconectar</button></div>
          : <button className="outline-btn full" onClick={connectWallet} disabled={walletBusy}>{walletBusy ? "Conectando…" : "Conectar billetera Varial"}</button>}
      </div>
      <label className="field-label">Aporte equivalente (COP) · mínimo {money(COP_PER_XLM)}</label>
      <input className="amount-input" type="number" min={COP_PER_XLM} step={1000} value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Monto del aporte" />
      <div className="muted">≈ {(Number(amount || 0) / COP_PER_XLM).toFixed(7)} XLM de prueba · tasa fija de demostración: $10.000 COP/XLM.</div>
      <label className="field-label">Nombre o alias para el certificado (opcional)</label>
      <input className="amount-input" value={alias} maxLength={30} onChange={(e) => setAlias(e.target.value)} placeholder="Donante anónimo" />
      {err && <div className="form-err">{err}</div>}
      <button className="primary-btn full" disabled={!org.sealed || !walletAddress || walletBusy || !p.escrow || mode !== "live"} onClick={go}>{walletBusy ? "Esperando confirmación…" : "Firmar aporte con Varial"} <ArrowRight size={17} /></button>
      {(!p.escrow || !org.sealed) && <div className="form-err">Esta campaña necesita un escrow creado y el Sello Renova emitido en Stellar Testnet antes de recibir aportes.</div>}
      {mode !== "live" && <div className="form-err">La conexión real con Stellar Testnet no está disponible. Los pagos simulados están desactivados.</div>}
      <div className="modal-disclaimer"><LockKeyhole size={14} /> Varial te pedirá revisar y firmar el pago. El XLM sale de tu propia billetera y llega al escrow. COP es solo una equivalencia informativa; no es un pago en pesos. Nunca compartimos tu clave privada.</div>
    </> : <div className="modal-disclaimer">La campaña ya alcanzó su meta. ¡Gracias!</div>}
  </Modal>;
}

/* ====================== certificado ====================== */
function CertModal({ p, d, org, onClose }: { p: Project; d: Donation; org: Org; onClose: () => void }) {
  return <Modal onClose={onClose} className="cert-modal">
    <div className="cert" id="certificate">
      <div className="cert-top"><span className="brand-mark">i</span><div><b>Fundación Reciclando Sonrisas</b><small>Programa Renova · Bloque Solidario</small></div></div>
      <div className="eyebrow">CERTIFICADO DE DONACIÓN</div>
      <h2>Gracias, {d.alias}.</h2>
      <p>La Fundación Reciclando Sonrisas certifica que se registró un aporte de <b>{money(d.amount)}</b> al proyecto <b>“{p.title}”</b> de <b>{org.name}</b>, protegido en un escrow de Stellar y liberable únicamente por hitos con evidencia aprobada.</p>
      <dl>
        <dt>Fecha</dt><dd>{fmtDate(d.at)}</dd>
        <dt>Certificado N.º</dt><dd>{d.tx.hash.slice(0, 12).toUpperCase()}</dd>
        <dt>Transacción</dt><dd><code>{d.tx.hash}</code></dd>
        {p.escrow && <><dt>Escrow</dt><dd><code>{p.escrow.address}</code></dd></>}
        <dt>Red</dt><dd>{d.tx.simulated ? "Simulación (la transacción no existe en la cadena)" : "Stellar testnet (red de pruebas)"}</dd>
      </dl>
      {!d.tx.simulated && <a className="tx" href={txUrl(d.tx)} target="_blank" rel="noreferrer">Verificar en el explorador <ExternalLink size={12} /></a>}
      <small className="muted">Ningún dato personal se almacena en la cadena. Prototipo de demostración.</small>
    </div>
    <button className="primary-btn full no-print" onClick={() => window.print()}><Printer size={16} /> Imprimir o guardar en PDF</button>
  </Modal>;
}

/* ====================== panel de la organización ====================== */
function OrgPanel({ state, orgId, setOrgId, onModule, onRequest, onEvidence, onCreate, onOpen }: {
  state: AppState; orgId: string; setOrgId: (s: string) => void; onModule: (id: string, k: ModuleKey) => void; onRequest: (id: string) => void;
  onEvidence: (p: Project, i: number, note: string, url: string, f: File | null) => void; onCreate: () => void; onOpen: (id: string) => void;
}) {
  const org = state.orgs.find((o) => o.id === orgId)!;
  const done = MODULES.filter((m) => org.modules[m.key]).length;
  const all = done === MODULES.length;
  const mine = state.projects.filter((p) => p.orgId === org.id);
  const [forms, setForms] = useState<Record<string, { note: string; url: string; file: File | null }>>({});
  const f = (k: string) => forms[k] ?? { note: "", url: "", file: null };
  const setF = (k: string, v: Partial<{ note: string; url: string; file: File | null }>) => setForms((s) => ({ ...s, [k]: { ...f(k), ...v } }));

  return <section className="foundation-section">
    <div className="section-heading"><div><div className="eyebrow">PASO A PASO RENOVA</div><h2>Mi <em>organización.</em></h2></div>
      <p>Simula a una organización comunitaria: formación, Sello Renova, campaña y entrega de evidencias.</p></div>
    <div className="org-picker"><label className="field-label" htmlFor="orgsel">Organización</label>
      <select id="orgsel" className="amount-input" value={orgId} onChange={(e) => setOrgId(e.target.value)}>{state.orgs.map((o) => <option key={o.id} value={o.id}>{o.name} — {o.location}</option>)}</select></div>

    <div className="review-card">
      <div className="review-head"><div><span className="org">1 · Fortalecimiento</span><h3>{org.name}</h3><small className="muted">{org.focus} · {done}/{MODULES.length} módulos completados</small></div>
        {org.sealed ? <span className="status approved">Sello Renova otorgado</span> : org.sealRequested ? <span className="status pending">Sello en revisión</span> : <span className="status pending">Sin sello</span>}</div>
      {MODULES.map((m) => <div className="milestone" key={m.key}><div className="milestone-icon">{org.modules[m.key] ? <CheckCircle2 /> : <Clock3 />}</div><div className="milestone-info"><b>{m.title}</b><small>{m.text}</small></div>
        <div className="milestone-actions">{org.modules[m.key] ? <span className="evidence-label">Completado</span> : <button className="tiny-btn approve" onClick={() => onModule(org.id, m.key)}>Marcar como completado</button>}</div></div>)}
      <div className="review-foot">
        {org.sealed ? <span><Award size={16} /> La fundación ya emitió el Sello Renova{org.sealTx ? <> · <TxLink tx={org.sealTx} /></> : <> (se registrará en Stellar con la primera liberación)</>}.</span>
          : org.sealRequested ? <span><Clock3 size={16} /> Solicitud enviada. Reciclando Sonrisas debe otorgar el sello desde su panel.</span>
          : <button className="primary-btn" disabled={!all} onClick={() => onRequest(org.id)}>{all ? "Solicitar Sello Renova" : "Completa los 3 módulos para solicitar el sello"}</button>}
      </div>
    </div>

    <div className="review-card">
      <div className="review-head"><div><span className="org">2 · Campaña</span><h3>Mis proyectos</h3></div>
        <button className="outline-btn" disabled={!org.sealed} onClick={onCreate}><Plus size={16} /> Nueva campaña</button></div>
      {!org.sealed && <p className="muted pad">Necesitas el Sello Renova para publicar una campaña y pedir fondos.</p>}
      {org.sealed && mine.length === 0 && <p className="muted pad">Aún no has publicado campañas.</p>}
      {mine.map((p) => <div className="proj-block" key={p.id}>
        <div className="pb-head"><h4>{p.emoji} {p.title}</h4><span className="muted">{money(raised(p))} de {money(p.goal)} en escrow</span><button className="tiny-btn" onClick={() => onOpen(p.id)}>Ver transparencia</button></div>
        {p.milestones.map((m, i) => { const k = `${p.id}-${i}`; const v = f(k); const can = m.status === "Pendiente" || m.status === "Rechazado";
          return <div className="milestone col" key={k}>
            <div className="mm-head"><span className="mm-title">{i + 1}. {m.title}</span><b>{money(m.amount)}</b><span className={`pill ${statusClass(m.status)}`}>{m.status}</span></div>
            {m.rejectReason && <div className="mm-evidence bad">La fundación devolvió esta evidencia: {m.rejectReason}</div>}
            {m.evidence && !can && <div className="mm-evidence"><FileCheck2 size={14} /> {m.evidence.note || m.evidence.fileName} <code>sha256 {short(m.evidence.hash, 6)}</code></div>}
            {m.releaseTx && <div className="mm-evidence"><CheckCircle2 size={14} /> Fondos recibidos · <TxLink tx={m.releaseTx} /></div>}
            {can && <div className="evid-form">
              <textarea className="amount-input textarea" placeholder="Describe lo que se hizo y cómo lo comprobamos (sin nombres ni fotos de niños)" value={v.note} onChange={(e) => setF(k, { note: e.target.value })} aria-label={`Descripción de evidencia ${m.title}`} />
              <input className="amount-input" placeholder="Enlace a fotos, factura o video (opcional)" value={v.url} onChange={(e) => setF(k, { url: e.target.value })} aria-label={`Enlace de evidencia ${m.title}`} />
              <label className="file-btn"><Upload size={14} /> {v.file ? v.file.name : "Adjuntar archivo (factura, foto)"}<input type="file" hidden onChange={(e) => setF(k, { file: e.target.files?.[0] ?? null })} /></label>
              <button className="primary-btn" onClick={() => { onEvidence(p, i, v.note, v.url, v.file); setForms((s) => { const n = { ...s }; delete n[k]; return n; }); }}>Enviar evidencia</button>
            </div>}
          </div>; })}
      </div>)}
    </div>
  </section>;
}

/* ====================== panel de la fundación ====================== */
function FoundationPanel({ state, pendingSeals, pendingEvidence, adminAuthed, adminTokenInput, setAdminTokenInput, onAuthenticate, onLogout, onGrant, onApprove, onReject, onCert, onReset, onOpen, onCreateEscrow }: {
  state: AppState; pendingSeals: Org[]; pendingEvidence: { p: Project; m: Project["milestones"][number]; i: number }[];
  adminAuthed: boolean; adminTokenInput: string; setAdminTokenInput: (s: string) => void; onAuthenticate: () => void; onLogout: () => void;
  onGrant: (o: Org) => void; onApprove: (p: Project, i: number) => void; onReject: (p: Project, i: number, reason: string) => void;
  onCert: (pid: string, did: string) => void; onReset: () => void; onOpen: (id: string) => void; onCreateEscrow: (p: Project) => void;
}) {
  const [reason, setReason] = useState<Record<string, string>>({});
  const certs = state.projects.flatMap((p) => p.donations.map((d) => ({ p, d })));
  return <section className="foundation-section">
    <div className="section-heading"><div><div className="eyebrow">HERRAMIENTAS DE SEGUIMIENTO</div><h2>Panel de <em>fundación.</em></h2></div><p>Reciclando Sonrisas otorga sellos, revisa evidencias y firma cada liberación del escrow.</p></div>
    <div className="review-card admin-access-card">
      <div className="review-head"><div><span className="org">Acceso restringido</span><h3>Autorización de la fundación</h3></div><span className={`pill ${adminAuthed ? "st-ok" : "st-wait"}`}>{adminAuthed ? "Sesión autorizada" : "Sesión cerrada"}</span></div>
      {adminAuthed ? <div className="review-foot"><span><ShieldCheck size={16} /> Las operaciones que firman transacciones están habilitadas en esta sesión.</span><button className="tiny-btn" onClick={onLogout}>Cerrar sesión</button></div> : <div className="evid-form"><p className="muted">Introduce la clave de acceso del panel. Se conserva solo en la sesión actual del navegador.</p><input className="amount-input" type="password" autoComplete="current-password" placeholder="Clave de acceso de fundación" value={adminTokenInput} onChange={(e) => setAdminTokenInput(e.target.value)} /><button className="primary-btn" disabled={!adminTokenInput.trim()} onClick={onAuthenticate}>Autorizar panel</button></div>}
    </div>
    <div className="foundation-banner"><div className="banner-icon"><ShieldCheck /></div><div><b>Centro de revisión Renova</b><p>La fundación es la única firmante de los escrows. Nadie más puede mover los fondos.</p></div><button className="tiny-btn" onClick={onReset}>Reiniciar demo</button></div>

    <div className="review-card"><div className="review-head"><div><span className="org">Habilitación</span><h3>Solicitudes de Sello Renova ({pendingSeals.length})</h3></div></div>
      {pendingSeals.length === 0 && <p className="muted pad">No hay solicitudes pendientes. Cuando una organización complete sus 3 módulos y lo solicite, aparecerá aquí.</p>}
      {pendingSeals.map((o) => <div className="milestone" key={o.id}><div className="milestone-icon"><Award /></div><div className="milestone-info"><b>{o.name}</b><small>{o.location} · módulos completos</small></div><div className="milestone-actions"><button className="tiny-btn approve" disabled={!adminAuthed} onClick={() => onGrant(o)}>Otorgar Sello Renova</button></div></div>)}
    </div>

    <div className="review-card"><div className="review-head"><div><span className="org">Revisión</span><h3>Evidencias por aprobar ({pendingEvidence.length})</h3></div></div>
      {pendingEvidence.length === 0 && <p className="muted pad">No hay evidencias pendientes.</p>}
      {pendingEvidence.map(({ p, m, i }) => { const k = `${p.id}-${i}`; const free = inEscrow(p);
        return <div className="milestone col" key={k}>
          <div className="mm-head"><span className="mm-title">{p.title} · {m.title}</span><b>{money(m.amount)}</b><span className="pill st-review">En revisión</span></div>
          <div className="mm-evidence"><FileCheck2 size={14} /> <span>{m.evidence?.note || m.evidence?.fileName}{m.evidence?.url && <> · <a href={m.evidence.url} target="_blank" rel="noreferrer">ver enlace</a></>}{m.evidence?.fileName && m.evidence.note && <> · archivo: {m.evidence.fileName}</>}</span><code>sha256 {short(m.evidence?.hash ?? "", 8)}</code></div>
          <div className="mm-evidence"><LockKeyhole size={14} /> En escrow: {money(free)} {free < m.amount && <b className="badc">· faltan {money(m.amount - free)} para poder liberar</b>}</div>
          <div className="evid-form row">
            <input className="amount-input" placeholder="Motivo si la devuelves" value={reason[k] ?? ""} onChange={(e) => setReason((s) => ({ ...s, [k]: e.target.value }))} aria-label="Motivo de devolución" />
            <button className="tiny-btn" disabled={!adminAuthed} onClick={() => onReject(p, i, reason[k] ?? "")}>Devolver</button>
            <button className="tiny-btn approve" disabled={!adminAuthed} onClick={() => onApprove(p, i)}>Aprobar y liberar fondos</button>
          </div>
        </div>; })}
    </div>

    <div className="review-card"><div className="review-head"><div><span className="org">Seguimiento</span><h3>Estado de los escrows</h3></div></div>
      {state.projects.map((p) => <div className="milestone" key={p.id}><div className="milestone-icon">{p.emoji}</div><div className="milestone-info"><b>{p.title}</b><small>Entró {money(raised(p))} · liberado {money(released(p))} · en escrow {money(inEscrow(p))}</small></div><div className="milestone-actions">{p.escrow ? <button className="tiny-btn" onClick={() => onOpen(p.id)}>Ver detalle</button> : <button className="tiny-btn approve" disabled={!adminAuthed} onClick={() => onCreateEscrow(p)}>Crear escrow</button>}</div></div>)}
    </div>

    <div className="review-card"><div className="review-head"><div><span className="org">Donantes</span><h3>Certificados emitidos ({certs.length})</h3></div></div>
      {certs.length === 0 && <p className="muted pad">Aún no se han emitido certificados.</p>}
      {certs.map(({ p, d }) => <div className="milestone" key={d.id}><div className="milestone-icon"><Award /></div><div className="milestone-info"><b>{d.alias} · {money(d.amount)}</b><small>{p.title} · {fmtDate(d.at)}</small></div><div className="milestone-actions"><button className="tiny-btn" onClick={() => onCert(p.id, d.id)}>Ver certificado</button></div></div>)}
    </div>
  </section>;
}

/* ====================== crear campaña ====================== */
function CreateModal({ orgs, orgId, setOrgId, org, onClose, onPublish }: {
  org: Org; orgs: Org[]; orgId: string; setOrgId: (s: string) => void; onClose: () => void;
  onPublish: (orgId: string, f: { title: string; description: string; emoji: string; category: string; milestones: { title: string; amount: number }[] }) => void;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [rows, setRows] = useState<{ title: string; amount: string }[]>([{ title: "", amount: "" }]);
  const [err, setErr] = useState("");
  const total = rows.reduce((s, r) => s + (Number(r.amount) || 0), 0);
  const fillExample = () => { setTitle("Tambores y sonido para Ritmo que recicla"); setDescription("Niñas y niños que bailan mientras recogen residuos necesitan tambores y un equipo de sonido."); setRows([{ title: "Compra de tambores", amount: "500000" }, { title: "Equipo de sonido", amount: "250000" }, { title: "Presentación comunitaria con evidencia", amount: "250000" }]); };

  function go() {
    if (!org.sealed) return setErr("Esta organización aún no tiene Sello Renova.");
    if (!title.trim() || !description.trim()) return setErr("Completa el nombre del proyecto y su descripción.");
    const ms = rows.map((r) => ({ title: r.title.trim(), amount: Number(r.amount) }));
    if (ms.some((m) => !m.title || !Number.isInteger(m.amount) || m.amount < COP_PER_XLM)) return setErr(`Cada hito necesita nombre y un monto entero de al menos ${money(COP_PER_XLM)}.`);
    setErr(""); onPublish(orgId, { title: title.trim(), description: description.trim(), emoji: "🤝", category: "Nueva campaña", milestones: ms });
  }
  return <Modal onClose={onClose} className="create-modal"><div className="eyebrow">NUEVA CAMPAÑA</div><h2>Publica un proyecto.</h2><p>Define la meta, el presupuesto y los hitos de pago. Al publicar se crea su escrow en Stellar.</p>
    <label className="field-label" htmlFor="corg">Organización</label>
    <select id="corg" className="amount-input" value={orgId} onChange={(e) => setOrgId(e.target.value)}>{orgs.map((o) => <option key={o.id} value={o.id}>{o.name}{o.sealed ? "" : " (sin sello)"}</option>)}</select>
    <label className="field-label">Nombre del proyecto</label><input className="amount-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ej. Tambores y sonido" />
    <label className="field-label">¿Qué problema resuelve?</label><textarea className="amount-input textarea" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Propósito, beneficiarios y entregables (sin datos personales de menores)" />
    <label className="field-label">Hitos de pago (la meta es la suma)</label>
    {rows.map((r, i) => <div className="ms-row" key={i}>
      <input className="amount-input" placeholder="Entregable" value={r.title} onChange={(e) => setRows((s) => s.map((x, k) => k === i ? { ...x, title: e.target.value } : x))} aria-label={`Entregable ${i + 1}`} />
      <input className="amount-input" type="number" placeholder="Monto COP" value={r.amount} onChange={(e) => setRows((s) => s.map((x, k) => k === i ? { ...x, amount: e.target.value } : x))} aria-label={`Monto ${i + 1}`} />
      <button className="tiny-btn" onClick={() => setRows((s) => s.length > 1 ? s.filter((_, k) => k !== i) : s)} aria-label="Quitar hito"><Trash2 size={13} /></button></div>)}
    <div className="ms-actions"><button className="tiny-btn" onClick={() => setRows((s) => s.length < 6 ? [...s, { title: "", amount: "" }] : s)}><Plus size={13} /> Agregar hito</button><button className="tiny-btn" onClick={fillExample}>Usar el caso de los tambores</button><b>Meta: {money(total)}</b></div>
    {err && <div className="form-err">{err}</div>}
    <button className="primary-btn full" onClick={go}>Publicar campaña <ArrowRight size={17} /></button>
  </Modal>;
}
