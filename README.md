# Oscila. — Laboratorio de señales y sistemas

Un laboratorio interactivo en español para **Señales y Sistemas II**. Incluye dos módulos: un sistema mecánico de un grado de libertad (masa conectada en paralelo a resortes y amortiguadores) y un laboratorio de **filtros activos y pasivos**. Ambos incluyen simulación, gráficas, ecuaciones, historia y una guía rápida.

![Así se ve el laboratorio Oscila](capturas/oscila.png)

![Módulo de filtros activos y pasivos](capturas/filtros.png)

## Abrir o descargar el laboratorio

**Lo más fácil:** descarga únicamente `index.html` y ábrelo con doble clic en Chrome, Edge, Firefox o Safari. El archivo es autónomo: incluye el diseño, la simulación, los iconos y la fuente. No necesitas descargar la carpeta `assets`, instalar nada ni tener Internet.

En GitHub, abre `index.html` y usa **Download raw file** (el icono de descarga), o descarga el repositorio como ZIP y abre el `index.html` de la carpeta descomprimida. La vista de código de GitHub muestra el archivo como texto; no es el simulador.

Si prefieres un servidor local, ejecuta `npm start` y abre `http://localhost:3000`. También puedes usar `npm run dev`. El servidor acepta `PORT` o `--port` (por ejemplo, `npm start -- --port 4173`).

## Cómo experimentar

1. Al abrir la página se muestra una respuesta libre de ejemplo. Puedes pausarla o reiniciarla.
2. Pulsa **Empujar masa** para aplicar un impulso, o arrastra el bloque y suéltalo. La flecha junto al botón cambia la dirección del empuje. Con el bloque enfocado también puedes usar las flechas del teclado.
3. Cambia la masa, la rigidez por resorte y el amortiguamiento por elemento. Puedes agregar hasta tres resortes y tres amortiguadores, o quitarlos todos. Los elementos se conectan en paralelo y sus valores se suman.
4. Ajusta el impulso y la velocidad de reproducción. Los casos **Oscilante**, **Crítico** y **Suave** permiten comparar regímenes.
5. Alterna la gráfica entre posición, velocidad y energía. Puedes descargar los datos en CSV. Las líneas verticales tenues marcan cambios de parámetros o impulsos.
6. Activa **Ver fuerzas** para visualizar la fuerza elástica y la fuerza viscosa. La ecuación y los hitos históricos están debajo del laboratorio.

## Filtros activos y pasivos

Abre la pestaña **Filtros** (o entra directamente con `index.html#filtros`). El ejemplo inicial mezcla 400 Hz a 0.6 V y 1600 Hz a 1 V; el RC pasa bajos de 600 Hz atenúa el tono de 1600 Hz y hace que el de 400 Hz sea dominante a la salida.

1. Elige una señal: **seno puro**, **cuadrada**, **triangular** o **dos tonos**. Cambia la frecuencia y amplitud; en dos tonos también puedes ajustar f₂ y A₂. Las cuadradas y triangulares se aproximan con armónicos impares del 1.º al 17.º.
2. Selecciona **Pasivo** o **Activo** y un circuito. Los pasivos disponibles son RC pasa bajos/pasa altos y RLC pasa banda/elimina banda. Los activos se limitan a RC con amplificador operacional (pasa bajos/pasa altos) y Sallen-Key (pasa bajos/pasa altos).
3. Ajusta la frecuencia de corte o central, el factor Q y la ganancia K cuando correspondan. Los circuitos activos requieren alimentación; se modela un op-amp ideal, sin saturación ni limitaciones de ancho de banda.
4. Usa **Aplicar filtro** para confirmar la selección; los controles también se actualizan en vivo. Alterna entre **Tiempo** y **Espectro** para comparar entrada y salida. La respuesta del filtro muestra **magnitud en dB** o **fase**; la tabla detalla cada componente y permite exportar los datos en CSV.
5. La sección de teoría clasifica los filtros por energía, respuesta y orden y muestra el circuito y sus ecuaciones. La guía rápida explica cómo interpretar los resultados.

Un filtro lineal no crea frecuencias: una senoide conserva su frecuencia aunque cambien amplitud y fase. En una mezcla, la frecuencia dominante puede cambiar porque los tonos se atenúan de forma distinta. Los cálculos se realizan en régimen permanente, no incluyen transitorios y los circuitos se consideran ideales. En los filtros Sallen-Key se muestran valores de R y C de ejemplo compatibles con la frecuencia y Q seleccionadas.

## Modelo físico

La posición `x(t)` se mide desde el equilibrio, con sentido positivo a la derecha. La superficie no tiene fricción; la disipación proviene exclusivamente de los amortiguadores viscosos.

```text
m ẍ(t) + c ẋ(t) + k x(t) = F(t)
k = Σ kᵢ                         c = Σ cᵢ
ωₙ = √(k/m)                      ζ = c/(2√(km))
E = ½ m v² + ½ k x²              dE/dt = −c v²
Δv = J/m                         X(s)/F(s) = 1/(ms² + cs + k)
```

Después de un empuje, `F(t) = 0`: la masa responde libremente. El impulso `J` se mide en N·s y cambia instantáneamente la velocidad. Si no hay resorte, no existe una frecuencia natural ni una fuerza restauradora; sin amortiguamiento y con resorte, la energía se conserva.

El integrador usa Runge–Kutta de cuarto orden con pasos máximos de `1/240 s`. Los parámetros se pueden cambiar sin interrumpir el movimiento. Los casos críticos y sobreamortiguados se ilustran soltando la masa desde una posición inicial distinta del equilibrio. La visualización adapta su escala si la masa se aleja mucho del equilibrio; las gráficas conservan las unidades físicas.

## Desarrollo y pruebas

- `index.html`: archivo autónomo listo para descargar y abrir; no edites este archivo manualmente.
- `src/index.html`: plantilla HTML editable.
- `styles.css`, `app.js` y `physics.js`: estilos, interfaz y modelo mecánico editables.
- `filters.css`, `filters-app.js` y `filters.js`: estilos, interfaz y modelo de filtros editables.
- `npm run build`: regenera `index.html` con todos los recursos incluidos. `npm start` y `npm run dev` también lo regeneran.
- `npm test`: pruebas de ambos modelos y comprobación de que el HTML autónomo está sincronizado (Node 18 o superior).
- `assets/`: fuentes originales del icono y la fuente Inter; la licencia de Inter está incluida.
- `capturas/oscila.png` y `capturas/filtros.png`: capturas de referencia de ambos módulos.

La interfaz respeta la preferencia de movimiento reducido: el ejemplo se muestra en pausa y se puede iniciar manualmente. No se recopilan datos del usuario.
