// Modelo de datos del cliente + datos iniciales. Sin datos personales.
export type TxRef = { hash: string; simulated: boolean };
export type Evidence = { note: string; url: string; fileName: string; hash: string; at: string };
export type MilestoneStatus = "Pendiente" | "Evidencia enviada" | "Liberado" | "Rechazado";
export type Milestone = { title: string; amount: number; status: MilestoneStatus; evidence?: Evidence; rejectReason?: string; releaseTx?: TxRef; at?: string };
export type Donation = { id: string; alias: string; amount: number; tx: TxRef; at: string };
export type Project = {
  id: string; orgId: string; title: string; description: string; category: string; emoji: string;
  goal: number; milestones: Milestone[]; donations: Donation[]; demo?: boolean;
  escrow?: { address: string; txs: TxRef[] };
};
export type ModuleKey = "marketing" | "proyectos" | "contabilidad";
export type Org = {
  id: string; name: string; location: string; focus: string;
  modules: Record<ModuleKey, boolean>; sealRequested: boolean; sealed: boolean;
  address?: string; accountTxs?: TxRef[]; sealTx?: TxRef;
};
export type AppState = { orgs: Org[]; projects: Project[] };

export const MODULES: { key: ModuleKey; title: string; text: string }[] = [
  { key: "marketing", title: "Marketing digital", text: "Identidad, redes y cómo contar su historia para atraer aliados." },
  { key: "proyectos", title: "Formulación de proyectos", text: "Meta, presupuesto, entregables e hitos de pago." },
  { key: "contabilidad", title: "Contabilidad básica", text: "Registrar, soportar y rendir cuentas de cada peso recibido." },
];

export const STORAGE_KEY = "impacto-renova-v3";

export const initialState = (): AppState => ({
  orgs: [
    { id: "o1", name: "Semillero Baila y Recicla", location: "Barranquilla, Atlántico", focus: "Danza comunitaria y reciclaje",
      modules: { marketing: true, proyectos: true, contabilidad: true }, sealRequested: true, sealed: false },
    { id: "o2", name: "Guardianes de la Ciénaga", location: "Puerto Colombia, Atlántico", focus: "Ecoturismo comunitario",
      modules: { marketing: true, proyectos: true, contabilidad: true }, sealRequested: true, sealed: false },
    { id: "o3", name: "Colectivo Manglar Vivo", location: "Tubará, Atlántico", focus: "Restauración de manglar",
      modules: { marketing: true, proyectos: true, contabilidad: false }, sealRequested: false, sealed: false },
    { id: "o4", name: "Artesanas de Usiacurí", location: "Usiacurí, Atlántico", focus: "Artesanías en palma de iraca",
      modules: { marketing: false, proyectos: false, contabilidad: false }, sealRequested: false, sealed: false },
  ],
  projects: [
    { id: "p1", orgId: "o1", title: "Ritmo que recicla", emoji: "🥁", category: "Cultura y ambiente",
      description: "Un grupo de niñas y niños que bailan mientras recogen residuos necesita tambores y un equipo de sonido para seguir transformando su barrio.",
      goal: 1000000, donations: [], demo: true,
      milestones: [
        { title: "Compra de tambores", amount: 500000, status: "Pendiente" },
        { title: "Equipo de sonido", amount: 250000, status: "Pendiente" },
        { title: "Presentación comunitaria con evidencia", amount: 250000, status: "Pendiente" },
      ] },
    { id: "p2", orgId: "o2", title: "Senderos de la ciénaga", emoji: "🦜", category: "Turismo sostenible",
      description: "Señalización, binoculares y capacitación de guías locales para recorridos de avistamiento de aves que cuidan el humedal.",
      goal: 1500000, donations: [], demo: true,
      milestones: [
        { title: "Señalización del sendero", amount: 600000, status: "Pendiente" },
        { title: "Binoculares y materiales", amount: 500000, status: "Pendiente" },
        { title: "Formación de guías locales", amount: 400000, status: "Pendiente" },
      ] },
  ],
});

export const money = (n: number) => "$" + Math.round(n).toLocaleString("es-CO") + " COP";
export const pct = (a: number, b: number) => (b <= 0 ? 0 : Math.min(100, Math.round((a / b) * 100)));
export const short = (h: string, n = 8) => (h.length > 2 * n + 1 ? `${h.slice(0, n)}…${h.slice(-n)}` : h);
export const raised = (p: Project) => p.donations.reduce((s, d) => s + d.amount, 0);
export const released = (p: Project) => p.milestones.filter((m) => m.status === "Liberado").reduce((s, m) => s + m.amount, 0);
export const inEscrow = (p: Project) => raised(p) - released(p);
export const EXPLORER = "https://stellar.expert/explorer/testnet";
export const txUrl = (t: TxRef) => `${EXPLORER}/tx/${t.hash}`;
export const acctUrl = (a: string) => `${EXPLORER}/account/${a}`;

export async function sha256Hex(data: ArrayBuffer | string): Promise<string> {
  const buf = typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data);
  const d = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
