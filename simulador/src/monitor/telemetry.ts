import { DATA_TIMEOUT_MS, isCurrent } from './operation-status.mjs';

export const MODULE_IDS = ['cabezal', 'direccion', 'propulsion', 'casing', 'muck'] as const;
export type ModuleId = typeof MODULE_IDS[number];
export type Status = 'OK' | 'DETENIDO' | 'ADVERTENCIA' | 'FALLA' | 'SINDATO';
export type GlobalState = 'LISTA' | 'EXCAVANDO' | 'ADVERTENCIA' | 'FALLA' | 'PARO' | 'SIN';
export interface Reading { id: string; name: string; value: number | null; unit: string; status: Status }
export interface ModuleData { id: ModuleId; name: string; status: Status; readings: Reading[] }
export interface Telemetry {
  type: 'bicho:telemetry'; version: 3; sampledAt: number; navigationSampledAt: number;
  stopStage: 'enviado' | 'aceptado' | 'confirmado' | null; connected: boolean; running: boolean;
  state: GlobalState; navigation: boolean; rpm: number | null; advance: number | null;
  speedFactor?: number; chain: number | null; water: number | null;
  heading: number | null; pitch: number | null; roll: number | null;
  wedge1: number | null; wedge2: number | null;
  modules: ModuleData[]; alerts: string[];
}
export const STALE_MS = DATA_TIMEOUT_MS;
const statuses = ['OK', 'DETENIDO', 'ADVERTENCIA', 'FALLA', 'SINDATO'];
const states = ['LISTA', 'EXCAVANDO', 'ADVERTENCIA', 'FALLA', 'PARO', 'SIN'];
const numericKeys = ['rpm','advance','chain','water','heading','pitch','roll','wedge1','wedge2'] as const;
const numberOrNull = (x: unknown) => x === null || (typeof x === 'number' && Number.isFinite(x));
export function isTelemetry(value: unknown): value is Telemetry {
  if (!value || typeof value !== 'object') return false;
  const d = value as Telemetry;
  return d.type === 'bicho:telemetry' && d.version === 3 &&
    (d.speedFactor===undefined || [1,600,1800].includes(d.speedFactor)) &&
    Number.isFinite(d.sampledAt) && Number.isFinite(d.navigationSampledAt) &&
    (d.stopStage === null || ['enviado', 'aceptado', 'confirmado'].includes(d.stopStage)) &&
    (d.state !== 'PARO' || d.stopStage !== null) &&
    typeof d.connected === 'boolean' && typeof d.running === 'boolean' && typeof d.navigation === 'boolean' &&
    states.includes(d.state) && numericKeys.every(k => numberOrNull(d[k])) &&
    Array.isArray(d.alerts) && d.alerts.length <= 100 && d.alerts.every(a => typeof a === 'string') &&
    Array.isArray(d.modules) && d.modules.length === MODULE_IDS.length &&
    MODULE_IDS.every(id => d.modules.filter(m => m?.id === id).length === 1) &&
    d.modules.every(m => typeof m.name === 'string' && statuses.includes(m.status) &&
      Array.isArray(m.readings) && m.readings.length <= 100 && m.readings.every(r =>
        r && typeof r.id === 'string' && typeof r.name === 'string' && typeof r.unit === 'string' &&
        numberOrNull(r.value) && statuses.includes(r.status)));
}
export function connectionFresh(data: Telemetry | null, receivedAt: number, now: number): data is Telemetry {
  return !!data?.connected && now - receivedAt <= STALE_MS && isCurrent(data.sampledAt);
}
export function navigationFresh(data: Telemetry | null): boolean {
  return !!data?.navigation && isCurrent(data.navigationSampledAt);
}
export function canAnimate(data: Telemetry | null, receivedAt: number, now: number): boolean {
  return connectionFresh(data, receivedAt, now) && data.running &&
    (data.state === 'EXCAVANDO' || data.state === 'ADVERTENCIA');
}
export interface AnimationState {
  theta1: number; phi: number; alphaDeg: number;
  cutterAngle: number; trackPhase: number; bagPhase: number; conveyorPhase: number;
}
export function advanceAnimation(animation: AnimationState, data: Telemetry | null, receivedAt: number, now: number, dt: number) {
  if (!canAnimate(data, receivedAt, now)) return;
  const seconds = Math.max(0, Math.min(dt, 0.1));
  const moduleOK = (id: ModuleId) => ['OK', 'ADVERTENCIA'].includes(data!.modules.find(m => m.id === id)!.status);
  if (moduleOK('cabezal') && data!.rpm !== null) animation.cutterAngle += data!.rpm / 60 * Math.PI * 2 * seconds;
  if (moduleOK('propulsion') && data!.advance !== null) {
    const distance = Math.max(0, data!.advance) / 100 / 60 * seconds * (data!.speedFactor ?? 1); // cm/min → m/s
    animation.trackPhase += distance;
    animation.bagPhase += distance;
  }
  // No hay caudal/velocidad de extracción medidos: no inventar movimiento de slurry.
}
