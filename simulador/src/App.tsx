import { dataStatus, stopStatus } from './monitor/operation-status.mjs';
import { useEffect, useRef, useState } from 'react';
import { routePhase } from './monitor/route.mjs';
import { OperationalScene, type ViewMode } from './monitor/OperationalScene';
import { canAnimate, connectionFresh, navigationFresh, isTelemetry, type Telemetry } from './monitor/telemetry';
import './monitor/styles.css';

const globalNames = { LISTA:'Detenida',EXCAVANDO:'Excavando',ADVERTENCIA:'Advertencia',FALLA:'Detenida por falla',PARO:'Paro de emergencia',SIN:'Sin conexión' };
const format = (value: number | null, unit = '') => value === null ? '—' : `${value.toLocaleString('es-CL',{maximumFractionDigits:1})} ${unit}`;

export default function App() {
  const [view,setView]=useState<ViewMode>('auto');
  const [manual,setManual]=useState(false);
  const pausedFollow=manual&&view==='auto';
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<OperationalScene | null>(null);
  const latest = useRef<{data:Telemetry; at:number} | null>(null);
  const [sample,setSample] = useState<{data:Telemetry;at:number} | null>(null);
  const [now,setNow] = useState(performance.now());
  const [error,setError] = useState(false);
  const [loaded,setLoaded] = useState(false);
  const [real,setReal] = useState(true);
  const [attempt,setAttempt] = useState(0);
  useEffect(() => {
    if (!host.current) return;
    setLoaded(false); setError(false);
    try {
      scene.current = new OperationalScene(host.current, real => { setLoaded(true); setReal(real); }, () => setError(true), setManual);
      scene.current.setView(view);
      if (latest.current) scene.current.setTelemetry(latest.current.data,latest.current.at);
    } catch (e) { console.error(e); setError(true); }
    return () => { scene.current?.dispose(); scene.current = null; };
  },[attempt]);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (window.parent === window || event.origin !== window.location.origin || event.source !== window.parent) return;
      if (event.data?.type === 'bicho:visibility' && typeof event.data.active === 'boolean') {
        scene.current?.setActive(event.data.active); return;
      }
      if (!isTelemetry(event.data)) return;
      const sample = {data:event.data,at:performance.now()};
      latest.current=sample; setSample(sample); setNow(sample.at);
      scene.current?.setTelemetry(sample.data,sample.at);
    };
    window.addEventListener('message',receive);
    if (window.parent !== window) window.parent.postMessage({type:'bicho:ready'},window.location.origin);
    const timer = window.setInterval(() => setNow(performance.now()),500);
    return () => { window.removeEventListener('message',receive); window.clearInterval(timer); };
  },[]);
  const data = sample?.data ?? null;
  const fresh = connectionFresh(data,sample?.at ?? 0,now);
  const moving = canAnimate(data,sample?.at ?? 0,now);
  const navFresh = fresh && navigationFresh(data);
  const state = fresh ? (data.state === 'PARO' ? stopStatus(data.stopStage) : globalNames[data.state]) : data ? 'Sin datos actuales' : 'Esperando datos del panel';
  return <main className="monitor">
    <header className={`monitor-status ${fresh ? data.state : 'SIN'}`} role="status" aria-live="polite">
      <strong>Vista 3D · {state}</strong><span>Telemetría · {dataStatus(fresh, data?.sampledAt ?? null)} · GNC · {dataStatus(navFresh, data?.navigationSampledAt ?? null)}</span>
    </header>
    <div className="metrics">
      <span>Cabezal <b>{fresh ? format(data.rpm,'RPM') : '—'}</b></span>
      <span>Avance <b>{fresh ? format(data.advance,'cm/min') : '—'}</b></span>
      <span>Recorrido <b>{navFresh ? format(data.chain,'m') : 'Sin datos GNC'}</b></span>
      <span>{navFresh && data.chain!==null ? routePhase(data.chain)+' · Rumbo '+format(data.heading,'°')+' · Inclinación '+format(data.pitch,'°') : 'Sin posición GNC'}</span>
      <span>{fresh && data.state === 'PARO' && data.stopStage !== 'confirmado' ? 'Pose congelada' : moving ? 'Avance ×'+(data?.speedFactor??1) : 'Animación detenida'}</span>
    </div>
    <div className="viewport">
      <div className="canvas-host" ref={host} aria-label="Máquina 3D: estado operativo por módulo" />
      {!loaded && !error && <p className="viewport-note" role="status">Cargando máquina…</p>}
      {loaded && !real && <p className="viewport-note">Modelo CAD no disponible · representación simplificada</p>}
      {error && <div className="graphics-error" role="alert"><strong>Vista 3D no disponible</strong><p>El navegador no pudo mantener WebGL. Los estados del panel siguen visibles abajo.</p><button onClick={()=>setAttempt(n=>n+1)}>Reintentar vista 3D</button></div>}
      <span className="camera-help" role="status">{pausedFollow?'Seguimiento de cámara en pausa':'Arrastra para girar · rueda para zoom · botón derecho para mover'}</span>
      <div className="camera-modes" role="group" aria-label="Cámara 3D">
        {([['auto','Auto'],['profile','Perfil'],['plan','Planta'],['free','Libre']] as const).map(([id,label])=>
          <button key={id} aria-pressed={view===id} onClick={()=>{setView(id);scene.current?.setView(id)}}>{label}</button>)}
        <button className="reset-camera" onClick={()=>scene.current?.resetCamera()}
          title={view==='auto'?'Restablecer cámara y retomar el seguimiento automático':'Restablecer el encuadre de esta vista'}>
          <span aria-hidden="true">↺</span> {pausedFollow?'Retomar Auto':'Restablecer'}
        </button>
      </div>
    </div>
    <div className="legend" aria-label="Colores de estado"><span>● Normal / detenido</span><span className="ADVERTENCIA">● Advertencia</span><span className="FALLA">● Falla</span><span className="SINDATO">● Sin datos</span></div>
    {fresh && data.modules.filter(m=>m.status==='FALLA'||m.status==='ADVERTENCIA'||(m.status==='SINDATO'&&m.readings.length>0)).map(m=>
      <div key={m.id} className={`issue ${m.status}`} role="status">
        <strong>{m.name} · {m.status==='FALLA'?'Falla':m.status==='SINDATO'?'Sin datos':'Advertencia'}</strong>
        {m.readings.filter(r=>r.status!=='OK').map(r=>
          <span key={r.id}>{r.name} · {format(r.value,r.unit)}</span>)}
      </div>)}
    {!fresh && <p className="notice" role="alert">{data ? 'Telemetría ausente o interrumpida. Se detuvo la animación; la última pose no confirma el estado actual de la máquina.' : 'Esta vista recibe el estado desde la interfaz de operación. Ábrela desde la pestaña Operación del panel.'}</p>}
    {fresh && !navFresh && <p className="notice" role="alert">GNC sin datos: se conserva la última orientación conocida.</p>}
  </main>;
}
