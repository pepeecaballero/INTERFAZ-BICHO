import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { isTelemetry, canAnimate, connectionFresh, navigationFresh, advanceAnimation } from '../simulador/src/monitor/telemetry.ts';

import { isCurrent, stopStatus } from '../simulador/src/monitor/operation-status.mjs';

// Ejecutar el modelo y el publicador reales del panel, sin servidor ni navegador.
const html = readFileSync(new URL('../index.html',import.meta.url),'utf8');
function panel() {
  const messages=[];
  const frame={contentWindow:{postMessage:packet=>messages.push(structuredClone(packet))},hasAttribute:()=>true};
  const jobs=new Map(), nodes=new Map(), logs=[];
  let nextJob=0;
  const ctx=vm.createContext({Date,Math,location:{origin:'http://localhost'},$:id=>{
    if(id==='simulator')return frame;
    if(!nodes.has(id))nodes.set(id,{addEventListener(){},showModal(){this.open=true},close(){this.open=false}});
    return nodes.get(id);
  },isCurrent,drawAll(){},log(...entry){logs.push(entry)},
  setTimeout(fn,delay){jobs.set(++nextJob,{fn,delay});return nextJob},
  clearTimeout(id){jobs.delete(id)},
  addEventListener(){},curView:()=> 'operacion',f:(v)=>String(v)});
  const model=html.slice(html.indexOf('const MODS='),html.indexOf('/* ---------- registro ---------- */'));
  const publisher=html.slice(html.indexOf('const MODULE_3D='),html.indexOf("addEventListener('message',event=>"));
  const commands=html.slice(html.indexOf('function blockReason'),html.indexOf('/* ---------- diálogo'));
  vm.runInContext(model+'\n'+publisher+'\n'+commands,ctx);
  return {ctx,logs,flush(){for(const [id,job] of [...jobs].sort((a,b)=>a[1].delay-b[1].delay)){if(jobs.delete(id))job.fn();}}, sample(){messages.length=0;vm.runInContext('publishTelemetry()',ctx);return messages[0];},run(code){vm.runInContext(code,ctx);}};
}
const animation=()=>({theta1:0,phi:180,alphaDeg:10,cutterAngle:0,trackPhase:0,bagPhase:0,conveyorPhase:0});

test('el publicador emite cinco módulos, sensores y todos los motores válidos',()=>{
  const p=panel(),data=p.sample(); assert.ok(isTelemetry(data));
  assert.equal(data.modules.length,5); assert.equal(data.modules.flatMap(m=>m.readings).filter(r=>r.unit==='°C').length,9);
  assert.equal(data.state,'EXCAVANDO'); assert.ok(canAnimate(data,0,100));
});
test('el cabezal sigue las RPM del panel; el avance convierte cm/min a m/s',()=>{
  const data=panel().sample(), a=animation(); data.rpm=60;data.advance=60;
  advanceAnimation(a,data,0,10,0.1);
  assert.ok(Math.abs(a.cutterAngle-Math.PI/5)<1e-10);
  assert.ok(Math.abs(a.trackPhase-0.001)<1e-10);
});
test('sobretemperatura identifica motor y módulo; la falla detiene la animación',()=>{
  const p=panel();p.run("MOT.find(m=>m.id==='m3').tc=78");const data=p.sample();
  assert.ok(isTelemetry(data));assert.equal(data.state,'FALLA');assert.equal(data.running,false);
  const mod=data.modules.find(m=>m.id==='propulsion');assert.equal(mod.status,'FALLA');
  assert.equal(mod.readings.find(r=>r.id==='m3-t').value,78);
  const a=animation();advanceAnimation(a,data,0,10,0.1);assert.equal(a.cutterAngle,0);
});
test('advertencia térmica mantiene movimiento; no se confunde con falla',()=>{
  const p=panel();p.run("MOT.find(m=>m.id==='m3').tc=68");const data=p.sample();
  assert.equal(data.state,'ADVERTENCIA');assert.equal(data.modules.find(m=>m.id==='propulsion').status,'ADVERTENCIA');assert.ok(canAnimate(data,0,1));
});
test('paro, pausa, desconexión y paquetes vencidos nunca animan',()=>{
  for(const code of ["S.estop=1;S.esStage='enviado'",'S.mining=0','S.cye=0']) {
    const p=panel();p.run(code);const data=p.sample();assert.ok(isTelemetry(data));assert.equal(canAnimate(data,0,10),false);
    const a=animation();advanceAnimation(a,data,0,10,0.1);assert.equal(a.cutterAngle,0);
    if(code==='S.cye=0'){assert.equal(data.rpm,null);assert.ok(data.modules.every(m=>m.status==='SINDATO'));}
  }
  const data=panel().sample();assert.equal(connectionFresh(data,0,2501),false);assert.equal(canAnimate(data,0,2501),false);
  assert.equal(canAnimate(null,0,0),false);
});
test('GNC perdido no inventa pose; sensor vencido se marca sin dato',()=>{
  const p=panel();p.run('S.f.gnc=1;SN.water.t=Date.now()-11000');const data=p.sample();
  assert.equal(data.navigation,false);assert.equal(data.heading,null);assert.equal(data.chain,null);
  const water=data.modules[0].readings.find(r=>r.id==='water');assert.equal(water.value,null);assert.equal(water.status,'SINDATO');
});
test('rechaza versiones, NaN, estructuras incompletas y módulos duplicados',()=>{
  const data=panel().sample();
  for(const bad of [null,{}, {...data,version:2},{...data,rpm:NaN},{...data,modules:[data.modules[0],...data.modules.slice(0,4)]},{...data,modules:[null]}])assert.equal(isTelemetry(bad),false);
});


test('abrir o cancelar el diálogo no envía el paro ni interrumpe el avance',()=>{
  const p=panel();
  p.run("$('estop').onclick()");
  assert.equal(p.sample().running,true);
  assert.equal(p.sample().stopStage,null);
  p.run("$('cancelStop').onclick();$('confirmStop').onclick()");
  p.flush();
  assert.equal(p.sample().running,true);
  assert.equal(p.logs.length,0);
});

test('al confirmar el paro se revalida el enlace y se ignoran dobles confirmaciones',()=>{
  const p=panel();
  p.run("$('estop').onclick();S.cye=0;$('confirmStop').onclick()");
  assert.equal(p.sample().stopStage,null);
  p.run("S.cye=1;$('estop').onclick();$('confirmStop').onclick();$('confirmStop').onclick()");
  assert.equal(p.logs.filter(([,text])=>text.includes('enviado a Control')).length,1);
});

test('el paro cancela el avance pendiente y publica sus etapas sin reactivar motores',()=>{
  const p=panel();
  p.run("S.mining=0;$('bStart').onclick();$('estop').onclick();$('confirmStop').onclick()");
  const sent=p.sample();
  assert.equal(sent.stopStage,'enviado');
  assert.match(stopStatus(sent.stopStage),/sin confirmar/);
  assert.equal(canAnimate(sent,0,10),false);
  p.flush();
  assert.equal(p.sample().stopStage,'confirmado');
  assert.equal(p.sample().running,false);
  assert.ok(p.logs.some(([kind])=>kind==='Cancelado'));
  assert.ok(!p.logs.some(([kind,label])=>kind==='Aceptado'&&label==='Iniciar avance'));
});

test('la respuesta de un avance se revalida si aparece una falla',()=>{
  const p=panel();
  p.run("S.mining=0;$('bStart').onclick();MOT.find(m=>m.id==='m3').tc=78");
  p.flush();
  p.run("MOT.find(m=>m.id==='m3').tc=42");
  assert.equal(p.sample().state,'LISTA');
});

test('un mensaje recién recibido no renueva datos antiguos ni una pose vencida',()=>{
  const p=panel();p.run('S.lastNav=Date.now()-5000');
  const data=p.sample();
  assert.equal(connectionFresh(data,0,10),true);
  assert.equal(navigationFresh(data),false);
  assert.equal(data.chain,null);
  p.run('S.lastT=Date.now()-5000');
  const stale=p.sample();
  assert.equal(stale.state,'SIN');
  assert.equal(stale.rpm,null);
  assert.equal(connectionFresh({...data,sampledAt:Date.now()-5000},0,10),false);
});

test('el cabezal tiene dos motores y una sola señal de giro compartida', () => {
  const data = panel().sample();
  const cutter = data.modules.find(module => module.id === 'cabezal');
  assert.deepEqual(cutter.readings.filter(reading => reading.unit === '°C').map(reading => reading.name),
    ['Motor M1 · temperatura', 'Motor M2 · temperatura']);
  assert.equal(cutter.readings.filter(reading => reading.unit === 'RPM').length, 1);
});

test('los módulos sin señales confirmadas no publican lecturas de ejemplo como disponibles', () => {
  const data = panel().sample();
  assert.equal('slurry' in data, false);
  const extraction = data.modules.find(module => module.id === 'muck');
  assert.equal(extraction.status, 'SINDATO');
  assert.deepEqual(extraction.readings, []);
  const casing = data.modules.find(module => module.id === 'casing');
  assert.equal(casing.status, 'OK');
  const extension = casing.readings.find(reading => reading.id === 'stretch');
  assert.match(extension.name, /simulada/);
  assert.equal(extension.unit, 'm');
  assert.equal(extension.value, 2.4);
  const p = panel();
  p.run('S.cye=0');
  assert.equal(p.sample().modules.find(module => module.id === 'casing').readings[0].value, null);
  const propulsion = data.modules.find(module => module.id === 'propulsion');
  assert.ok(propulsion.readings.some(reading => reading.id === 'bag'));
});

test('Operación reúne el visor, la cruceta y las tarjetas sin pestañas duplicadas',()=>{
  const section=html.match(/<section class="view" id="v-operacion">([\s\S]*?)<\/section>/)[1];
  const [metrics,controls]=section.split('<div class="operation-grid">');
  assert.match(metrics,/id="cAv"[\s\S]*id="cDev"[\s\S]*id="cExit"[\s\S]*id="mods"/);
  assert.match(controls,/id="simulator"[\s\S]*id="manual-control"[\s\S]*id="pad"/);
  assert.doesNotMatch(html,/data-v="(control|vista-3d)"/);
});

test('la tarjeta usa la misma lectura de falla que el visor y descarta valores vencidos',()=>{
  const p=panel();
  p.run(html.slice(html.indexOf('function moduleDetails'),html.indexOf('function renderModules')));
  const card=()=>vm.runInContext("moduleDetails(telemetrySnapshot().modules.find(m=>m.id==='propulsion'),'pro')",p.ctx);
  p.run('MOT[3].tc=78;SN.bag.v=4.8');
  const pro=p.sample().modules.find(m=>m.id==='propulsion');
  assert.equal(pro.status,'FALLA');
  assert.match(card(),/Motor M1 · temperatura.*78 °C/);
  assert.match(card(),/Presión de bolsa de propulsión.*4.8 PSI/);
  p.run('S.lastT=0');
  assert.doesNotMatch(card(),/78 °C|4.8 PSI/);
});

import { routeAngles, routePoint, routePhase } from '../simulador/src/monitor/route.mjs';

function tripPanel(){
  const p=panel();
  Object.assign(p.ctx,{routeAngles,jit:()=>0,document:{querySelector:()=>null,querySelectorAll:()=>[]}});
  p.run(html.slice(html.indexOf('function setF('),html.indexOf('function scenario('))+
    html.slice(html.indexOf('function enforceInterlocks()'),html.indexOf('const hot=')));
  return p;
}

test('la demo recorre 30 m en el panel y se detiene con rumbo de 5 grados',()=>{
  const p=tripPanel();
  p.run("$('trip').onclick()");
  assert.equal(p.sample().chain,0);
  assert.equal(p.sample().speedFactor,1800);
  assert.ok(p.sample().pitch<0);
  p.run('for(let i=0;i<50;i++)tick()');
  const mid=p.sample();
  assert.ok(Math.abs(mid.chain-18)<1e-6);
  assert.ok(Math.abs(mid.heading-2.5)<1e-6);
  assert.equal(routePhase(mid.chain),'Giro');
  p.run('for(let i=0;i<40;i++)tick()');
  const end=p.sample();
  assert.equal(end.chain,30);
  assert.equal(end.heading,5);
  assert.ok(end.pitch>0);
  assert.equal(end.running,false);
  assert.equal(end.advance,0);
  assert.equal(end.speedFactor,1);
  assert.ok(routePoint(15).y<routePoint(0).y);
  assert.ok(Math.abs(routePoint(30).y)<1e-6);
});

test('la demo respeta la pausa, la pérdida de GNC, las fallas y el paro',()=>{
  const p=tripPanel();
  p.run("$('trip').onclick();tick();$('bPause').onclick()");
  p.flush();
  const at=p.sample().chain;
  p.run('tick()');
  assert.equal(p.sample().chain,at);
  p.run('S.mining=1;S.f.gnc=1;tick()');
  assert.equal(p.sample().chain,null);
  p.run("S.f.gnc=0;MOT[3].tc=80;tick();$('trip').onclick()");
  const fail=p.sample();
  assert.equal(fail.chain,at);
  assert.equal(fail.running,false);
  assert.equal(fail.modules.find(m=>m.id==='propulsion').status,'FALLA');
  p.run("MOT[3].tc=45;$('trip').onclick();tick();$('estop').onclick();$('confirmStop').onclick();$('trip').onclick();tick()");
  assert.equal(p.sample().stopStage,'enviado');
  assert.equal(p.sample().speedFactor,1);
  assert.equal(p.sample().running,false);
});
