# INTERFAZ BICHO

Panel de operación con una vista 3D del estado de la máquina, alimentada por la misma telemetría simulada del panel.

## Uso local

Requiere Node.js 22.12+ o 24 y npm.

```sh
npm ci
npm run dev
```

Abrir http://127.0.0.1:3000 y entrar a **Operación**, donde se reúnen el visor 3D, el control manual y los módulos. Detener con Ctrl+C. No abrir los HTML con file://.

```sh
npm test        # contrato del panel, alarmas y animación ante datos vencidos
npm run lint    # TypeScript
npm run build   # genera dist/ con el panel, visor y modelo GLB
npm run preview # revisar dist/ en http://127.0.0.1:4173
```

## Estado operativo 3D

En Operación, **Demo 30 m** inicia un recorrido simulado desde cero y reinicia la gráfica de desvíos. Acelera el desplazamiento y las orugas ×1800 (unos 42 segundos para 30 m a 2,4 cm/min). El cabezal conserva las RPM indicadas. El botón **Volver a ×1** conserva la posición alcanzada. Pausar e iniciar permiten reanudar la demostración. Al llegar a 30 m el avance se detiene. Para repetir, pulsa **Demo 30 m**. El botón de paro y las fallas con enclavamiento interrumpen la demostración.

El visor recibe el estado del panel. **Auto** sigue el CAD y gira la cámara hacia arriba en la curva. **Perfil** mantiene el corte lateral, **Planta** muestra el trazado desde arriba y **Libre** recupera el modelo aislado sin terreno.

En las cuatro vistas, arrastra con el botón izquierdo para rotar, usa la rueda para acercar o alejar y arrastra con el botón derecho para desplazar. También puedes usar Mayús y arrastrar con el izquierdo. En pantalla táctil, gira con un dedo y desplaza o amplía con dos. **Restablecer** recupera el encuadre de la vista seleccionada. En **Auto**, mover la cámara suspende el seguimiento mientras el recorrido continúa. Pulsa **Retomar Auto** para volver a la posición actual de BICHO. Desde cualquier otra vista, pulsa **Auto** para seguir la máquina.

- El perfil es ilustrativo. El eje desciende desde el pozo de lanzamiento, se nivela a los 8 m, gira gradualmente de 0° a 5° entre los metros 14 y 22 y asciende hacia el pozo de recepción. Se representa una abertura desde el metro 28 para mostrar la salida del cabezal al aproximarse a la meta. Las rampas de hasta 8°, las plataformas, el terreno y las partículas son recursos visuales de la maqueta.
- La longitud del CAD es 3,536 m. El trazado nominal se integra por distancia en `simulador/src/monitor/route.mjs`. El corte deja espacio extra para leer los indicadores. La posición sigue el avance nominal, mientras que la orientación usa rumbo, inclinación y balanceo del panel. Los desvíos en centímetros se muestran en las métricas. Al perder GNC se conserva la última pose y se avisa.
- Módulos: color naranjo para advertencia, rojo para falla, gris para datos ausentes. Las tarjetas muestran el motor más caliente e identifican las lecturas anormales con su valor y unidad.
- Solo en la maqueta, el botón de paro en pantalla abre una confirmación. Cancelar o pulsar Esc cierra el cuadro sin enviar la orden. El escenario de botón físico y las fallas con enclavamiento actúan directamente.
- Pausa, paro, falla con enclavamiento o pérdida de enlace: se detiene la animación. Un paro solicitado o aceptado congela la pose y mantiene la detención como no confirmada. La telemetría vence a los 2,5 s según la fecha de la muestra o la ausencia de mensajes. La vigencia de GNC se indica por separado.
- No se inventa movimiento de extracción ni chorros: faltan mediciones de caudal/velocidad para representarlos.

Probar los escenarios del panel y **Sobretemperatura propulsor** (motor M1 del propulsor a 78 °C, sobre la alarma de 75 °C). Al desactivarlo se normaliza la temperatura; reiniciar el avance desde Operación.

## Referencia mecánica

La [actualización mecánica de BICHO](docs/referencia-mecanica-bicho.md) distingue el diseño documentado de las señales pendientes de integración. El panel presenta dos motores del cabezal y las lecturas simuladas del propulsor. El casing muestra una extensión etiquetada como simulada. La extracción conserva sus señales pendientes de confirmación y ambas cámaras siguen pendientes de integración.

## Arquitectura y alcance

`index.html` sigue siendo la fuente del estado. Publica instantáneas versionadas al iframe local mediante postMessage, cada 0,5 s y al cambiar estados. La vista valida origen, ventana emisora y estructura. No tiene motor físico ni datos simulados propios. Al salir de Operación se suspende el render.

El origen actual es **la maqueta**, no una máquina física. Para usar hardware real se debe reemplazar la fuente del panel por el enlace de telemetría de Control y Estados/GNC.

`simulador/src/monitor/` contiene el contrato, la animación y el visor; `simulador/src/three/` conserva geometría y materiales; `simulador/public/models/` contiene el GLB y su configuración. Los scripts CAD se conservan en `simulador/scripts/`.

La correspondencia de módulos usa los nombres del panel: cabezal, direccionador, propulsor, casing y extracción. El CAD y la maqueta no tienen idéntico inventario de motores: el aviso se localiza a nivel de módulo, con identificación textual del motor; no se presenta una pieza CAD como un motor específico sin ese mapeo.

La conversión provisional de sensores de cuña usa θ₁=w1 y φ=180°+w2 (cero mecánico recto). Antes de usar sensores reales debe calibrarse ese cero, el signo y la correspondencia con los ejes CAD; la representación actual sigue los valores de la maqueta.

La vista necesita WebGL. La telemetría y las alertas permanecen visibles si el render falla. Fuentes Google opcionales, con fuentes de respaldo; el modelo se sirve localmente.
