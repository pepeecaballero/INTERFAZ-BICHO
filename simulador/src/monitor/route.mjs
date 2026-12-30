// Perfil ilustrativo entre pozos. La distancia se mide sobre el eje, desde el cabezal.
const rad = Math.PI / 180;
export function routeAngles(m) {
  const heading = 5 * Math.max(0, Math.min(1, (m - 14) / 8));
  const ramp = Math.max(0, Math.min(1, (8 - Math.min(m, 30 - m)) / 6));
  const pitch = ramp ? (m < 15 ? -8 : 8) * ramp : 0;
  return { heading, pitch };
}

// Integrar la tangente unitaria cada 5 cm una sola vez para reutilizarla en el visor.
const samples = [{ x:0, y:0, z:0 }];
for (let i=0; i<600; i++) {
  const {heading,pitch} = routeAngles((i+0.5)/20);
  const {x,y,z} = samples[i], horizontal = Math.cos(pitch*rad)/20;
  samples.push({ x:x+horizontal*Math.sin(heading*rad), y:y+Math.sin(pitch*rad)/20,
    z:z+horizontal*Math.cos(heading*rad) });
}
export function routePoint(m) {
  const t=Math.max(0,Math.min(600,m*20)), i=Math.min(599,Math.floor(t));
  const a=samples[i], b=samples[i+1], u=t-i;
  return {x:a.x+(b.x-a.x)*u, y:a.y+(b.y-a.y)*u, z:a.z+(b.z-a.z)*u};
}
export function routePhase(m) {
  return m>=30?'Llegada':m>=28?'Salida':m>=22?'Ascenso':m>=14?'Giro':m>=8?'Crucero':m>=3.536?'Descenso':'Entrada';
}
