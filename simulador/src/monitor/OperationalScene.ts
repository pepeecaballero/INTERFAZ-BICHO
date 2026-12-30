import * as THREE from 'three';
import { Tunnel } from './Tunnel';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { BichoModel } from '../three/BichoModel';
import { createTextures } from '../three/materials';
import { tryLoadRealGeometry } from '../three/assetSwap';
import { advanceAnimation, connectionFresh, navigationFresh, MODULE_IDS, type Telemetry, type ModuleId, type AnimationState } from './telemetry';

export type ViewMode = 'auto'|'profile'|'plan'|'free';
const tint = { OK: 0x000000, DETENIDO: 0x000000, ADVERTENCIA: 0xf29b12, FALLA: 0xef3340, SINDATO: 0x65748a };
export class OperationalScene {
  private tunnel = new Tunnel();
  private view:ViewMode='auto';
  private pose:{chain:number;heading:number;pitch:number;roll:number}|null=null;
  private from:typeof this.pose=null;
  private poseAt=0;
  private nose=new THREE.Vector3();
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  // El marco orienta las vistas. OrbitControls trabaja siempre con el eje Y local,
  // incluso mirando desde arriba, sin saltar en el polo de la órbita.
  private rig = new THREE.Group();
  private manual = false;
  private framing = false;
  private fixedOrigin = new THREE.Vector3();
  private camera = new THREE.PerspectiveCamera(38, 1, 0.02, 100);
  // OrbitControls usa lookAt en coordenadas globales. La cámara de entrada
  // queda sin padre y el marco orienta únicamente la cámara de render.
  private orbitCamera = this.camera.clone();
  private controls: OrbitControls;
  private textures: ReturnType<typeof createTextures>;
  private model: BichoModel;
  private observer: ResizeObserver;
  private frame = 0;
  private disposed = false;
  private loaded = false;
  private active = true;
  private last = performance.now();
  private lastRender = 0;
  private data: Telemetry | null = null;
  private receivedAt = 0;
  private animation: AnimationState = { theta1: 0, phi: 180, alphaDeg: 10, cutterAngle: 0, trackPhase: 0, bagPhase: 0, conveyorPhase: 0 };
  private materials = new Map<ModuleId, THREE.MeshStandardMaterial[]>();
  private halos = new Map<ModuleId, THREE.Mesh>();
  private onLost = (e: Event) => { e.preventDefault(); cancelAnimationFrame(this.frame); this.onError(); };
  constructor(private host: HTMLDivElement, private onReady: (real: boolean) => void, private onError: () => void, private onManual: (value:boolean) => void) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'default' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.3;
    this.renderer.localClippingEnabled = true;
    this.scene.background = new THREE.Color(0x101826);
    host.appendChild(this.renderer.domElement);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onLost);
    this.scene.add(this.rig);
    this.rig.add(this.camera);
    this.controls = new OrbitControls(this.orbitCamera, this.renderer.domElement);
    this.controls.minDistance = .55;
    this.controls.maxDistance = 42;
    this.controls.enablePan = true;
    this.controls.screenSpacePanning = true;
    this.controls.addEventListener('change',this.beginInspection);
    this.scene.add(new THREE.HemisphereLight(0xeaf2ff, 0x687085, 3));
    for (const [x,y,z] of [[4,5,4],[-4,2,-3]]) {
      const light = new THREE.DirectionalLight(0xffffff, 3); light.position.set(x,y,z); this.scene.add(light);
    }
    this.textures = createTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.model = new BichoModel(this.textures);
    this.model.root.position.z = -BichoModel.CENTER_Z;
    this.model.root.visible = false;
    this.scene.add(this.model.root,this.tunnel.root);
    this.setView('auto');
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.resize();
    tryLoadRealGeometry(this.model).then(real => {
      if (this.disposed) { this.model.dispose(); return; }
      this.model.root.visible = true;
      this.loaded = true;
      this.prepareStatusMaterials();
      this.onReady(real);
    }).catch(() => { if (!this.disposed) this.onError(); });
    this.frame = requestAnimationFrame(this.loop);
  }
  private prepareStatusMaterials() {
    const seen = new Set<THREE.Mesh>();
    for (const id of MODULE_IDS) {
      const materials: THREE.MeshStandardMaterial[] = [];
      for (const group of this.model.groups[id]) group.traverse(o => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh || seen.has(mesh)) return;
        seen.add(mesh);
        const clone = (material: THREE.Material) => {
          const copy = material.clone(); this.model.trackOwnedMaterial(copy);
          if (copy instanceof THREE.MeshStandardMaterial) materials.push(copy);
          return copy;
        };
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(clone) : clone(mesh.material);
      });
      this.materials.set(id, materials);
      const halo = new THREE.Mesh(new THREE.SphereGeometry(0.072, 16, 12), new THREE.MeshBasicMaterial({ color: 0x65748a }));
      this.model.anchors[id].add(halo);
      this.halos.set(id, halo);
    }
  }
  private beginInspection = () => {
    if(this.manual||this.framing)return;
    this.manual=true;
    this.fixedOrigin.copy(this.tunnel.root.position);
    this.onManual(true);
  };
  setView(mode:ViewMode){
    this.view=mode;
    this.resetCamera();
  }
  resetCamera(){
    this.manual=false;
    this.onManual(false);
    this.rig.position.set(0,0,0);
    this.controls.target.set(0,0,0);
    this.tunnel.root.visible=this.view!=='free'&&!!this.pose;
    this.frameView(this.pose?.chain??0);
  }
  private frameView(chain:number){
    const blend=this.view==='plan'?1:this.view!=='auto'?0:
      THREE.MathUtils.smoothstep(chain,12.5,14)*(1-THREE.MathUtils.smoothstep(chain,22,24));
    this.tunnel.plan.visible=blend>.42;
    this.tunnel.section.visible=!this.tunnel.plan.visible;
    for(const halo of this.halos.values())halo.position.x=-.34*blend;
    const free=this.view==='free';
    this.rig.rotation.z=free?0:THREE.MathUtils.lerp(.12,Math.PI/2,blend);
    if(free)this.orbitCamera.position.set(5,1.5,3.2);
    else this.orbitCamera.position.set(8.3,0,1.65*(1-blend));
    this.framing=true;
    this.controls.update();
    this.framing=false;
  }
  setTelemetry(data: Telemetry, receivedAt: number) {
    this.data=data;this.receivedAt=receivedAt;
    if(!connectionFresh(data,receivedAt,receivedAt)||!navigationFresh(data)||data.chain===null)return;
    const {chain,heading,pitch,roll}=data;
    if(heading===null||pitch===null||roll===null)return;
    if(!this.pose||chain<this.pose.chain||chain-this.pose.chain>1.5||chain===30){
      this.pose={chain,heading,pitch,roll};
    }
    this.from={...this.pose};this.poseAt=receivedAt;
  }
  private positionMachine(now:number,steeringOK:boolean,dt:number){
    const p=this.pose,d=this.data;
    if(!p||!this.from||!d)return;
    if(steeringOK&&d.running){
      const t=THREE.MathUtils.clamp((now-this.poseAt)/500,0,1);
      for(const key of ['chain','heading','pitch','roll'] as const){
        p[key]=THREE.MathUtils.lerp(this.from[key],d[key]??p[key],t);
      }
    }
    const rad=THREE.MathUtils.degToRad;
    this.model.root.rotation.set(-rad(p.pitch),rad(p.heading),rad(p.roll),'YXZ');
    const nose=this.nose.set(0,0,BichoModel.CENTER_Z).applyQuaternion(this.model.root.quaternion);
    this.model.root.position.copy(nose).negate();
    if(this.view==='free')return;
    this.tunnel.root.visible=true;
    this.tunnel.follow(p.chain,nose,steeringOK&&d.running&&d.rpm?dt:0);
    if(!this.manual)this.frameView(p.chain);
    else if(this.view==='auto'){
      // El terreno se desplaza respecto al CAD centrado. Compensar esa traslación
      // mantiene la cámara fija en el punto inspeccionado mientras BICHO avanza.
      this.rig.position.subVectors(this.tunnel.root.position,this.fixedOrigin);
    }
  }
  setActive(active: boolean) { this.active = active; }
  private resize() {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w,h); this.camera.aspect = w/h;
    // Mantener el largo visible al cambiar la proporción del visor sin perder el zoom del usuario.
    this.camera.fov = THREE.MathUtils.clamp(33 / this.camera.aspect, 16, 60);
    this.camera.updateProjectionMatrix();
    this.orbitCamera.aspect=this.camera.aspect;
    this.orbitCamera.fov=this.camera.fov;
    this.orbitCamera.updateProjectionMatrix();
  }
  private loop = (now: number) => {
    if (this.disposed) return;
    this.frame = requestAnimationFrame(this.loop);
    if (!this.active || document.hidden) { this.last=now; return; }
    if(now-this.lastRender<1000/30)return;
    this.lastRender=now;
    const dt = Math.min((now-this.last)/1000,0.1); this.last = now;
    const data = this.data, fresh = connectionFresh(data,this.receivedAt,now);
    if (this.loaded) {
      advanceAnimation(this.animation,data,this.receivedAt,now,dt);
      const steeringOK = fresh && navigationFresh(data) && !['FALLA','SINDATO'].includes(data.modules.find(m => m.id === 'direccion')!.status);
      if (steeringOK) {
        // Ángulos de los dos sensores del panel, sin aplicar el piloto/física del antiguo simulador.
        this.animation.theta1 = data.wedge1 ?? this.animation.theta1;
        this.animation.phi = data.wedge2 === null ? this.animation.phi : 180 + data.wedge2;
      }
      this.model.update(this.animation,{ explode:0,cutaway:0,ghost:{},jetsOn:false,jetIntensity:0,muckLoad:0,dt });
      this.positionMachine(now,steeringOK,dt);
      for (const id of MODULE_IDS) {
        const status = fresh ? data.modules.find(m=>m.id===id)!.status : 'SINDATO';
        for (const material of this.materials.get(id) ?? []) { material.emissive.setHex(tint[status]); material.emissiveIntensity = status === 'FALLA' ? 0.65 : 0.35; }
        const halo = this.halos.get(id)!;
        (halo.material as THREE.MeshBasicMaterial).color.setHex(status === 'OK' || status === 'DETENIDO' ? 0x75bfac : tint[status]);
      }
    }
    this.camera.position.copy(this.orbitCamera.position);
    this.camera.quaternion.copy(this.orbitCamera.quaternion);
    this.rig.updateMatrixWorld();
    this.renderer.render(this.scene,this.camera);
  };
  dispose() {
    this.disposed=true; cancelAnimationFrame(this.frame); this.observer.disconnect();
    this.controls.removeEventListener('change',this.beginInspection);
    this.controls.dispose();
    this.renderer.domElement.removeEventListener('webglcontextlost',this.onLost);
    for (const halo of this.halos.values()) { halo.geometry.dispose(); (halo.material as THREE.Material).dispose(); }
    this.tunnel.dispose();this.model.dispose(); this.textures.dispose(); this.renderer.dispose(); this.renderer.domElement.remove();
  }
}
