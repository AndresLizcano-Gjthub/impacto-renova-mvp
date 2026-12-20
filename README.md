# Impacto · Renova — Reto Bloque Solidario (QuillaBlocks × Reciclando Sonrisas)

Recorrido completo: **Fortalecimiento → Sello Renova → Campaña → Donación en escrow → Evidencia y liberación por hitos → Transparencia**, sobre **Stellar testnet**.

## Qué hace la blockchain aquí (y por qué)
| Pieza | Implementación en Stellar |
|---|---|
| **Escrow por proyecto** | Cuenta Stellar propia. Su clave maestra queda en peso 0 y el **único firmante es la fundación**: los fondos no pueden moverse sin su firma, y cualquiera puede auditar el saldo. |
| **Liberación por hitos** | Pago escrow → organización firmado por la fundación, con **MemoHash = SHA-256 de la evidencia**: la prueba queda atada a la transacción sin subir datos a la cadena. |
| **Sello Renova** | Activo `RENOVA` emitido por la fundación a la cuenta de la organización (credencial verificable por cualquiera). |
| **Aporte** | Pago de una billetera de prueba al escrow (el nombre/alias NO se escribe en la cadena). |
| **Transparencia** | `Verificar en Stellar` lee los pagos del escrow en Horizon y compara con el registro de la app. |

Ningún dato personal va a la cadena. Todo es testnet.

## Cómo correrlo
```bash
npm install
npm run dev            # http://localhost:3000
npm test               # lógica de cadena contra un Horizon falso (firmas, umbrales, reservas)
```
- Con internet, la app detecta Horizon y opera en **vivo** en testnet (la cuenta de la fundación se crea sola con Friendbot y su clave queda en `.data/foundation.json`, ignorado por git; o define `FOUNDATION_SECRET`).
- Sin red (o con `CHAIN_MODE=sim`) funciona en **modo simulado** y la interfaz lo indica; los hashes simulados se marcan como tales.
- Variables: `CHAIN_MODE=live|sim`, `FOUNDATION_SECRET`, `HORIZON_URL`, `FRIENDBOT_URL`.

## Límites honestos (próximos pasos)
- Escrow **custodial por la fundación** (alineado con el reto: ella aprueba). Siguiente paso: contrato Soroban o **Trustless Work** (la capa `src/lib/chain.ts` es el adaptador a reemplazar).
- El donante usa una billetera de prueba generada por el servidor; falta conectar una wallet real (Freighter/Varial).
- Estado de la app en `localStorage` (demo); falta base de datos.
- Tasa de demo: 10.000 COP = 1 XLM de prueba.

## Guion del video demo (≈3 min)
1. **Problema** (15 s): organizaciones del Atlántico sin forma de recibir donaciones con trazabilidad. Caso: niños que bailan y recogen residuos necesitan $1.000.000.
2. **Fortalecimiento + Sello** (30 s): *Mi organización* → módulos → solicitar sello → *Panel de fundación* → otorgar (activo RENOVA).
3. **Campaña** (30 s): *Nueva campaña* → "Usar el caso de los tambores" → publicar (se crea el escrow).
4. **Donación protegida** (30 s): *Explorar* → aportar $600.000 → certificado de donación.
5. **Evidencia y liberación** (45 s): organización sube evidencia → fundación la revisa (devolver/aprobar) → liberar $500.000 con el hash de la evidencia.
6. **Transparencia** (30 s): modal del proyecto → entró/liberado/en escrow → *Verificar en Stellar* → abrir la transacción en stellar.expert.
7. **Cierre** (10 s): "Cada peso protegido, cada avance verificable".

## Regrabar el video demo
Con la app corriendo (`npm run build && npm start -- -p 3113`, con internet para modo en vivo):
```bash
npm i -D playwright && npx playwright install chromium
APP_URL=http://localhost:3113 OUT=./video node test/video.js   # genera un .webm con subtítulos
ffmpeg -i video/*.webm -c:v libx264 -pix_fmt yuv420p demo.mp4
```
