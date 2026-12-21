# Impacto · Renova — Bloque Solidario

**Prototipo demostrativo** para ilustrar el recorrido de fortalecimiento de una organización, solicitud del Sello Renova, campaña con hitos, aportes de prueba, revisión de evidencias y liberaciones en **Stellar Testnet**.

> No maneja dinero real ni pesos colombianos. Los valores COP son una equivalencia de demostración (10.000 COP = 1 XLM de prueba). Los aportes usan una billetera temporal creada por el servidor y fondeada en Testnet; todavía no hay conexión de wallet del donante.

## Flujo de demostración
1. Una organización completa los módulos demostrativos y solicita el Sello.
2. La fundación autoriza la emisión del activo RENOVA en Stellar Testnet.
3. La organización publica una campaña con presupuesto e hitos; se crea una cuenta escrow individual.
4. Un aporte de prueba llega al escrow desde una billetera temporal creada por el servidor.
5. La organización envía una descripción, enlace o archivo de evidencia. El navegador calcula SHA-256; al liberar un hito, ese hash se adjunta como MemoHash a la transacción.
6. La fundación autoriza la liberación desde el escrow a la cuenta de la organización.

## Uso de Stellar
| Componente | Implementación actual |
| --- | --- |
| Sello Renova | Activo RENOVA emitido por la cuenta de la fundación a una cuenta de organización. |
| Escrow | Cuenta Stellar individual por campaña; clave maestra con peso 0 y fundación como firmante. |
| Aportes | Pago XLM Testnet desde una cuenta temporal creada y fondeada por el servidor. No es una wallet del donante. |
| Liberaciones | Pago firmado por la fundación desde escrow a organización; MemoHash contiene SHA-256 de la evidencia enviada. |
| Verificación | Lectura de pagos en Horizon Testnet y enlaces al explorador Stellar Expert. |

El escrow actual es **custodial por la fundación**. No es un contrato Soroban ni una integración Trustless Work. No se debe presentar como tal.

## Seguridad
- Las operaciones que modifican la cadena (init-org, grant-seal, create-escrow, donate y release) requieren el token de fundación enviado en el header x-foundation-token.
- La comprobación se realiza en el servidor y usa comparación de tiempo constante.
- El token se conserva en sessionStorage durante la sesión del navegador; no se guarda en localStorage.
- La clave Stellar de la fundación debe existir únicamente como variable de entorno secreta FOUNDATION_SECRET. No hay fallback a archivos locales.
- Los importes enviados por la API deben ser enteros positivos y no superar 10.000.000 COP por operación.
- El endpoint de verificación es de solo lectura.

**No es producción financiera.** Antes de manejar fondos reales se requiere wallet real del usuario, autenticación por roles con sesiones seguras, persistencia transaccional en base de datos, idempotencia, controles antifraude, auditoría independiente y revisión legal/operativa.

## Datos y límites del prototipo
- Los proyectos iniciales son **casos de demostración**, no campañas verificadas ni organizaciones certificadas.
- El estado de campañas, solicitudes, evidencias y certificados vive en localStorage del navegador. No es una base de datos compartida ni una fuente autoritativa.
- Los archivos de evidencia no se suben a almacenamiento persistente: se calcula su huella local y se conserva metadata en el navegador. Para producción se necesita almacenamiento seguro, acceso controlado y trazabilidad.
- Los módulos de fortalecimiento son una simulación de interfaz, no una integración con el LMS o sistema oficial de Renova.
- La equivalencia COP/XLM es fija y solo sirve para la demo; no es una cotización ni una pasarela de pagos.

## Configuración local
```bash
npm install
npm run dev
npm test
npm run lint
npm run build
```

Variables de entorno:
- CHAIN_MODE=live|sim
- FOUNDATION_SECRET — clave Stellar Testnet de la fundación, solo en el servidor.
- FOUNDATION_ADMIN_TOKEN — token para autorizar el panel de fundación.
- HORIZON_URL — por defecto Horizon Testnet.
- FRIENDBOT_URL — por defecto Friendbot Testnet.

Sin FOUNDATION_SECRET, las operaciones de cadena en modo live fallan de forma explícita. En modo simulado los hashes se marcan como simulados y no existen en Stellar.
