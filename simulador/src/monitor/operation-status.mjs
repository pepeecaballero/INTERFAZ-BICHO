export const DATA_TIMEOUT_MS = 2500;

export function isCurrent(sampledAt, now = Date.now()) {
  return Number.isFinite(sampledAt) && sampledAt <= now && now - sampledAt <= DATA_TIMEOUT_MS;
}

export function dataStatus(current, sampledAt) {
  if (current) return 'Datos vigentes';
  return sampledAt === null ? 'Sin datos' : 'Datos no vigentes';
}

export function stopStatus(stage) {
  switch (stage) {
    case 'enviado': return 'Paro solicitado · detención sin confirmar';
    case 'aceptado': return 'Paro aceptado · detención sin confirmar';
    case 'confirmado': return 'Paro confirmado · motores detenidos';
    default: return 'Paro activo · detención sin confirmar';
  }
}
