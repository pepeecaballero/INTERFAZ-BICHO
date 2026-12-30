import * as THREE from 'three';
import { routePoint } from './route.mjs';

// Textura local repetible de arcilla estratificada, sin descargas ni trabajo por cuadro.
function clay() {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=512;
  const ctx=canvas.getContext('2d')!;
  let seed=91;
  const random=()=> (seed=seed*16807%2147483647)/2147483647;
  ctx.fillStyle='#6a4e40';ctx.fillRect(0,0,512,512);
  for(let y=-32;y<550;y+=5+random()*29){
    ctx.fillStyle=['#68483a','#775443','#85604c','#634b42','#573d34','#715044'][Math.floor(random()*6)];
    ctx.beginPath();ctx.moveTo(0,512);
    const phase=random()*6;
    for(let x=0;x<=512;x+=2)ctx.lineTo(x,y+8*Math.sin(x*Math.PI/256+phase)+2*Math.sin(x*Math.PI/64)+random()*2);
    ctx.lineTo(512,512);ctx.fill();
  }
  for(let i=0;i<24000;i++){
    ctx.fillStyle=random()>.55?'#e8b18736':'#201e283d';
    ctx.fillRect(random()*512,random()*512,random()*4,random()*2);
  }
  const tex=new THREE.CanvasTexture(canvas);
  tex.colorSpace=THREE.SRGBColorSpace;tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
  return tex;
}

type Offset=[number,number];
export class Tunnel {
  readonly root=new THREE.Group();
  readonly section=new THREE.Group();
  readonly plan=new THREE.Group();
  private texture=clay();
  private chips=new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({
    color:0xdfad71,size:.022,transparent:true,opacity:.9
  }));
  private elapsed=0;
  private front=new THREE.Plane(new THREE.Vector3(0,0,1),0);
  private excavated=new THREE.Plane(new THREE.Vector3(0,0,-1),0);
  constructor(){
    this.root.add(this.section,this.plan);
    const earth=new THREE.MeshBasicMaterial({map:this.texture,side:THREE.DoubleSide});
    this.chips.geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(48*3),3));
    this.chips.frustumCulled=false;
    this.section.add(this.chips);
    const face=earth.clone();face.clippingPlanes=[this.front];
    const inner=new THREE.MeshBasicMaterial({map:this.texture,color:0x645a62,side:THREE.DoubleSide,clippingPlanes:[this.excavated]});
    // Sección abierta del túnel. El espacio de inspección deja visibles los indicadores del CAD.
    const ribbon=(profile:Offset[],mat:THREE.Material)=>{
      const vertices:number[]=[],uv:number[]=[],indices:number[]=[];
      const n=profile.length;
      for(let i=0;i<=280;i++){
        const p=routePoint(i/10);
        profile.forEach(([x,y],j)=>{
          vertices.push(p.x+x,p.y+y,p.z);
          uv.push(i/24,(p.y+y+x*.5)/2.4);
          const k=i*n+j;
          if(i&&j)indices.push(k-n-1,k-1,k,k-n-1,k,k-n);
        });
      }
      const geo=new THREE.BufferGeometry();
      geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
      geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
      geo.setIndex(indices);
      this.section.add(new THREE.Mesh(geo,mat));
    };
    ribbon([[0,-4],[0,-.43]],earth);
    ribbon([[0,.55],[0,4]],earth);
    ribbon([[0,-.43],[0,.55]],face);
    ribbon([[0,-.43],[-.5,-.43],[-.5,.55],[0,.55]],inner);

    // Costillas de referencia espaciadas un metro en la pared del corte.
    const edges:THREE.Vector3[]=[];
    for(let m=0;m<=28;m++){
      const {x,y,z}=routePoint(m);
      const points=[[0,-.43],[-.49,-.43],[-.49,.55],[0,.55]];
      for(let j=1;j<points.length;j++)for(const [a,b] of points.slice(j-1,j+1))edges.push(new THREE.Vector3(x+a,y+b,z));
    }
    this.section.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(edges),
      new THREE.LineBasicMaterial({color:0x806b5e,clippingPlanes:[this.excavated]})));
    // Marcos de los pozos de lanzamiento y recepción.
    const steel=new THREE.MeshStandardMaterial({color:0x567080,metalness:.32,roughness:.62});
    for(const m of [0,28]){
      const p=routePoint(m),sign=m===0?-1:1;
      for(const h of [-1.49,1.61]){
        const wall=new THREE.Mesh(new THREE.BoxGeometry(.85,2.1,.09),steel);
        wall.position.set(p.x-.39,p.y+h,p.z+sign*.045);this.section.add(wall);
      }
      const platform=new THREE.Mesh(new THREE.BoxGeometry(.94,.08,5),steel);
      platform.position.set(p.x,p.y-.30,p.z+sign*2.5);
      platform.rotation.x=m===0?8*Math.PI/180:-8*Math.PI/180;
      platform.position.y+=.35;
      platform.rotation.order='YXZ';
      platform.rotation.y=m===0?0:5*Math.PI/180;
      platform.position.x+=sign*2.5*Math.sin(platform.rotation.y);
      const rails=new THREE.LineSegments(new THREE.EdgesGeometry(platform.geometry),
        new THREE.LineBasicMaterial({color:0xa0b5c4}));
      platform.add(rails);
      this.section.add(platform);
    }
    const grid=new THREE.GridHelper(40,80,0x497d94,0x24394d);
    grid.position.set(0,-1,15);this.plan.add(grid);
    const path=Array.from({length:301},(_,i)=>{
      const p=routePoint(i/10);return new THREE.Vector3(p.x,-.94,p.z);
    });
    const axis=new THREE.Line(new THREE.BufferGeometry().setFromPoints(path),
      new THREE.LineDashedMaterial({color:0x8aa8be,dashSize:.13,gapSize:.09}));
    axis.computeLineDistances();this.plan.add(axis);
    this.plan.add(new THREE.Line(axis.geometry,new THREE.LineBasicMaterial({color:0x65e3cf,clippingPlanes:[this.excavated]})));
  }
  follow(m:number,center:THREE.Vector3,dt:number){
    const p=routePoint(m);
    this.root.position.set(center.x-p.x,center.y-p.y,center.z-p.z);
    this.chips.visible=m>0&&m<28;
    if(this.chips.visible&&dt>0){
      this.elapsed+=dt;
      const positions=this.chips.geometry.getAttribute('position');
      for(let i=0;i<positions.count;i++){
        const t=(this.elapsed+i*.057)%.35;
        positions.setXYZ(i,.12+.16*Math.sin(17*i)+t*.3,
          .2*Math.cos(17*i)+t*.5-4.905*t*t,-t*(.4+.3*Math.sin(i)));
      }
      positions.needsUpdate=true;
      this.chips.position.set(p.x+.09,p.y,p.z);
    }
    this.front.constant=-center.z;
    this.excavated.constant=center.z;
  }
  dispose(){
    const resources=new Set<THREE.Material|THREE.BufferGeometry>();
    this.root.traverse(o=>{
      if(o instanceof THREE.Mesh||o instanceof THREE.Line||o instanceof THREE.Points){
        resources.add(o.geometry);
        for(const m of [o.material].flat())resources.add(m);
      }
    });
    resources.forEach(r=>r.dispose());this.texture.dispose();
  }
}
