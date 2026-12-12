# Oscila. — Laboratorio de señales y sistemas

Un laboratorio interactivo en español para **Señales y Sistemas II**. El primer módulo explora un sistema mecánico de un grado de libertad: una masa conectada en paralelo a resortes y amortiguadores. Incluye simulación, gráficas en tiempo real, ecuaciones, historia y una guía rápida.

![Así se ve el laboratorio Oscila](capturas/oscila.png)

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
- `styles.css`, `app.js` y `physics.js`: estilos, interfaz y modelo físico editables.
- `npm run build`: regenera `index.html` con todos los recursos incluidos. `npm start` y `npm run dev` también lo regeneran.
- `npm test`: pruebas del modelo y comprobación de que el HTML autónomo está sincronizado (Node 18 o superior).
- `assets/`: fuentes originales del icono y la fuente Inter; la licencia de Inter está incluida.
- `capturas/oscila.png`: captura de referencia del laboratorio.

La interfaz respeta la preferencia de movimiento reducido: el ejemplo se muestra en pausa y se puede iniciar manualmente. No se recopilan datos del usuario.
