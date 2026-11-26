/**
 * Regla de acceso al simulador (/dev/simulator y /api/dev/*). Función pura para poder probarla:
 *  - desarrollo / pruebas: abierto
 *  - producción: SOLO con sesión activa de SuperAdmin
 */
export function simulatorAccessAllowed(nodeEnv: string | undefined, hasAdminSession: boolean): boolean {
  if (nodeEnv !== "production") return true;
  return hasAdminSession;
}
