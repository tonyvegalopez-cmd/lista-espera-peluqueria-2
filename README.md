# Lista de espera para turnos de color y alisado

Página informativa de una peluquería de barrio (Paraná, Argentina) con lista de espera **por servicio**. Cada persona se anota en el servicio que le interesa, recibe un código con numeración global (`E-0010`) y ve su lugar en la fila. Funciona entera en el navegador, con **localStorage**, sin backend.

- **Stack**: React 18 + TypeScript + Tailwind CSS 3 + Vite 5, el mismo de los proyectos Lovable. Pruebas con Vitest y Testing Library.
- **Especificación de dominio**: [`docs/especificacion-dominio.md`](docs/especificacion-dominio.md)
- **Resultados observados de las pruebas**: [`docs/resultados-pruebas.txt`](docs/resultados-pruebas.txt)
- **Capturas a 360 px**: [`00-pagina-completa-360.png`](00-pagina-completa-360.png), [`01-inicio-360.png`](01-inicio-360.png), [`02-errores-360.png`](02-errores-360.png), [`03-revision-360.png`](03-revision-360.png) y [`04-confirmacion-360.png`](04-confirmacion-360.png), en la raíz del repositorio
- **URL de previsualización**: https://lista-espera-peluqueria-2.vercel.app/

---

## Supuestos

> 🟠 **SUPUESTO 1 · Servicios.** La ficha habla de «los cinco servicios del briefing», pero no los detalla. Se usaron: **Color completo** (tope 3), **Retoque de raíz** (8), **Reflejos** (6), **Balayage** (5) y **Alisado sin formol** (4), con duraciones y precios **de ejemplo**. Se cambian en un solo archivo (ver más abajo).
>
> 🟠 **SUPUESTO 2 · Cambio de lista.** El alcance no incluye ninguna pantalla para cambiar de lista y pide «sin crear una pantalla adicional». El cambio se ofrece **en la misma página**: en la confirmación («¿Te equivocaste de servicio?») y en el pie con código + email. La persona se identifica con el email de la inscripción.
>
> 🟠 **SUPUESTO 3 · Corrección autorizada.** No hay rol de administración en el alcance. La corrección (`CORREGIR_INSCRIPCION`) existe en el motor, exige `autorizadoPor` y `motivo` y está cubierta por pruebas, pero no tiene formulario propio en la interfaz.
>
> 🟠 **SUPUESTO 4 · Formato v1.** No existía una versión anterior. Se definió un esquema v1 plano (documentado en `src/persistencia/migracion.ts`) para implementar y probar la migración v1 → v2.
>
> 🟠 **SUPUESTO 5 · Horarios y textos.** El nombre del salón («Salón Ámbar», nombre de prueba), los dos párrafos de presentación y los horarios son de ejemplo.

---

## Cómo correrlo localmente

Requisitos: Node 18 o superior (probado con Node 22).

```bash
npm install
npm run dev          # http://localhost:5173
npm test             # suite completa (57 pruebas)
npm run typecheck    # TypeScript estricto
npm run build        # versión de producción en dist/
npm run build:single # un único index.html autocontenido en dist-single/ (se abre sin servidor)
```

## Estructura

```
src/
  dominio/        Reglas puras: tipos, catálogo, validación, consultas, motor de comandos, integridad
  persistencia/   localStorage (repositorio), datos sintéticos, migración v1→v2, copia JSON
  app/            Capa de aplicación sin React: une motor + guardado (borrador, confirmación, restauración)
  ui/             Componentes React + Tailwind
tests/            Vitest: dominio, persistencia, restauración, conciliación e interfaz
docs/             Especificación de dominio y resultados de pruebas
*.png             Capturas a 360 px (en la raíz)
```

La interfaz **nunca** toca localStorage ni decide reglas: todo cambio pasa por `ejecutar(estado, comando, ahora)` en `src/dominio/motor.ts`.

---

## Datos sintéticos

Al abrir la app por primera vez (sin la clave `kodarvia.peluqueria-lista-espera.v2`) se cargan **9 inscripciones ficticias, de E-0001 a E-0009**, con emails `@example.com`, repartidas así:

| Servicio | Tope | Anotadas | Para qué sirve en la demo |
|---|---|---|---|
| Color completo | 3 | 3 | Arranca con **«Lista completa»** |
| Alisado sin formol | 4 | 3 | Queda **1 lugar**: es el escenario del reto |
| Retoque de raíz | 8 | 1 | |
| Reflejos | 6 | 1 | |
| Balayage | 5 | 1 | |

**Cómo se preparan.** Están en `src/persistencia/semilla.ts` (`INSCRIPCIONES_SEMILLA`) como datos de formulario con fecha fija. `crearEstadoSemilla()` las pasa una por una **por el mismo motor de reglas** que usa la app, así que reciben las mismas validaciones, códigos, eventos e historial. Si un dato sintético viola una regla, la app lo avisa al arrancar.

**Cómo reemplazarlos.** Edita el array (o déjalo vacío para arrancar sin datos), cuida que ninguna lista supere su tope ni repita email y usa **«Reiniciar demo…»** en el pie de la página. Si cambias la cantidad o el reparto, `tests/conciliacion.test.ts` y algunas pruebas de `tests/persistencia.test.ts` fallarán a propósito para que actualices también este README.

## Cambiar servicios, precios y topes

Todo está en **`src/dominio/catalogo.ts`** (`CATALOGO`):

1. Cambia `nombre`, `descripcion`, `duracionMin`, `precioEjemplo` o `tope`, o agrega o quita servicios (el `id` debe ser único).
2. **Sube `version`** (por ejemplo, de 1 a 2). Así:
   - los borradores abiertos se revalidan (`CATALOGO_DESACTUALIZADO`) y nadie confirma con un precio o un tope viejo;
   - al abrir, la app aplica el catálogo nuevo a los datos guardados **si sigue siendo coherente**. Si bajaste un tope por debajo de las inscripciones activas, o quitaste un servicio que tiene inscripciones, se mantiene el catálogo anterior y se muestra un aviso.
3. Los horarios están en el mismo archivo (`HORARIOS`).

---

## localStorage

| Clave | Contenido |
|---|---|
| `kodarvia.peluqueria-lista-espera.v2` | Estado completo: catálogo, inscripciones con historial, ajustes, eventos y registro de comandos |
| `kodarvia.peluqueria-lista-espera.borrador` | Lo que se está escribiendo en el formulario (no ocupa plaza) |
| `peluqueria-lista-espera` | Formato **v1** anterior. Solo se lee para migrar; nunca se borra solo |

**Mirar las inscripciones.** En DevTools → *Application* → *Local Storage*, o desde la consola:

```js
const e = JSON.parse(localStorage.getItem('kodarvia.peluqueria-lista-espera.v2'));
console.table(e.inscripciones.map(i => ({ codigo: i.codigo, ...i.versiones.at(-1).valores })));
```

**Vaciar una lista para probar «Lista completa» sin tocar otras aplicaciones.** No uses `localStorage.clear()`, porque borra las claves de cualquier otra app del mismo dominio. En el pie de la página, **Herramientas de prueba**:

- **Vaciar lista**: cancela las inscripciones activas del servicio elegido, con ajuste autorizado («herramienta de demo»). Quedan en el historial y la plaza se libera.
- **Llenar lista**: agrega inscripciones de prueba (`prueba-…@example.com`) hasta el tope, para ver el caso «Lista completa» en cualquier servicio.
- **Reiniciar demo…**: borra **solo** las dos claves de esta app y vuelve a cargar los 9 datos de ejemplo.

Lo mismo a mano, solo con las claves propias:

```js
localStorage.removeItem('kodarvia.peluqueria-lista-espera.v2');
localStorage.removeItem('kodarvia.peluqueria-lista-espera.borrador');
location.reload();
```

---

## Pruebas

```bash
npm test                          # 57 pruebas en 7 archivos
npx vitest run --reporter=verbose # con el nombre de cada prueba
```

**Resultado observado** (20/12/2026, Node 22, Vitest 2.1.9): **7 archivos, 57 pruebas, 57 pasadas, 0 fallidas, 0 omitidas.** La salida completa está en [`docs/resultados-pruebas.txt`](docs/resultados-pruebas.txt). Además, se rompió adrede la regla del cupo de destino para comprobar que la prueba del reto falla cuando la regla no está (falló; luego se restauró).

| Requisito de la suite | Dónde |
|---|---|
| Fixture aislada del caso específico | `tests/apoyo.ts` → `fixtureColorLlenoAlisadoUnaPlaza()` (catálogo de prueba propio, independiente de la demo) |
| Reloj fijo | `relojFijo('2026-12-09T15:00:00.000Z')`: ninguna prueba depende de la fecha en que se corre |
| Comandos repetidos | `dominio.comandos.test.ts` (mismo id y datos: un efecto; id reutilizado con otros datos: rechazo sin escrituras), `persistencia.test.ts` (doble confirmación) |
| Revisiones desactualizadas | `dominio.comandos.test.ts` (revisión y catálogo), `restauracion.test.ts` (cambio entre validar y confirmar) |
| Fallo del adaptador local | `persistencia.test.ts` y `ui.test.tsx`: `setItem` lanza `QuotaExceededError`; se conservan el estado y el borrador y luego se reintenta |
| Migración v1 → v2 | `persistencia.test.ts`: conserva ids y códigos, orden por fecha, todo o nada, la v1 queda intacta |
| Rechazo de restauración inválida | `restauracion.test.ts`: no JSON, otra app, editada, truncada, sobre el tope, resumen que no concilia |
| Interfaz | `ui.test.tsx`: grilla, «Lista completa», errores por campo, Volver conserva, confirmación con código y lugar, email duplicado, fallo de guardado y reto |

### Criterios de aceptación → evidencia

| Criterio | Prueba |
|---|---|
| Cada servicio muestra lugares restantes y baja al confirmar | `ui.test.tsx` (recorrido completo), `dominio.reglas.test.ts` |
| Lista en el tope deshabilitada en grilla y formulario con «Lista completa» | `ui.test.tsx` (1.ª prueba) |
| Mismo email no dos veces en el mismo servicio (sin espacios, minúsculas) | `dominio.reglas.test.ts`, `ui.test.tsx` |
| Código E global y lugar en la fila del servicio | `dominio.reglas.test.ts`, `ui.test.tsx` |
| Tras recargar, todo sigue igual | `persistencia.test.ts`; también verificado en Chrome real (captura) |
| Uso cómodo a 360 px | Chrome sin interfaz a 360 × 780: `scrollWidth = 360` (sin desplazamiento horizontal), capturas `0x-*-360.png` en la raíz |
| Caso «Cupo por servicio y cambio de lista» | `dominio.cupo.test.ts` (fixture), `persistencia.test.ts` y `ui.test.tsx` (datos de la demo) |
| Mismo id de comando: un efecto; otros datos: rechazo sin escrituras | `dominio.comandos.test.ts` |
| Revisión desactualizada o requisito inválido conserva el estado y muestra la condición | `dominio.comandos.test.ts` |
| Fallo real del adaptador conserva estado y borrador; migración preserva ids; copia inválida no restaura parcialmente | `persistencia.test.ts`, `restauracion.test.ts` |
| Historial y ajuste vinculado sin reescribir antecedentes | `dominio.comandos.test.ts`, `dominio.cupo.test.ts` |
| Resúmenes y exportaciones concilian; sin «0 %» sin datos | `dominio.reglas.test.ts`, `restauracion.test.ts`, `conciliacion.test.ts` |

---

## Recorrido de demostración por etapas

1. **Primera apertura.** La grilla muestra Color completo con **«Lista completa»** (y su botón deshabilitado), Alisado con **«Queda 1 lugar»** y los demás con sus lugares. El pie muestra el resumen: 9 activas y 100 % en Color completo.
2. **Validación.** Pulsa «Anotarme» y luego «Revisar mi inscripción» con el formulario vacío: aparece un mensaje **debajo de cada campo**. En el desplegable de servicios, Color completo está deshabilitado. El comentario tiene contador hasta 300.
3. **Borrador.** Escribe algo y recarga la página: lo escrito sigue ahí, todavía no ocupa plaza y no consume código.
4. **Revisión.** Completa los datos (por ejemplo, Alisado, viernes, tarde) y pulsa «Revisar…». Se ven el resumen con «Editar» en cada campo, el importe de ejemplo y el lugar que tendrías. «Volver» conserva todo.
5. **Confirmación.** «Confirmar» guarda **una sola vez**: código **E-0010**, lugar **4.º**. La tarjeta de Alisado pasa a **«Lista completa»**.
6. **Reto del cupo.** En el pie, «Cambiar de lista con tu código»: `E-0002` + `martina.gomez@example.com` → Buscar → «Color completo» → «Cambiar de lista». Se rechaza y se explica la condición: _«La lista de Color completo está completa (3 de 3). La inscripción E-0002 sigue en Alisado sin formol, lugar 1.»_ Ningún contador cambia.
7. **Cambio válido.** El mismo procedimiento hacia «Reflejos» sí funciona: E-0002 pasa al 2.º lugar de Reflejos, Alisado vuelve a tener 1 lugar y el resto de la fila de Alisado avanza.
8. **Fallo de guardado.** Marca «Simular fallo de guardado», anota a otra persona y confirma: aparece el aviso, **no se pierde lo escrito** y no cambia ningún contador. Desmarca y vuelve a confirmar: se guarda una vez.
9. **Copia.** «Exportar copia» descarga el JSON (o «Ver JSON»). Edita a mano un nombre dentro de la copia y pégala en «Validar copia»: se rechaza por huella y no se restaura nada. Con la copia original, «Validar» muestra qué se restauraría y solo «Confirmar restauración» la aplica.
10. **Otra pestaña.** Abre la app en dos pestañas. Confirma en una; la otra se actualiza sola, y si tenía una revisión pendiente, al confirmar avisa que los datos cambiaron y ofrece actualizar.

---

## Conciliación manual de un caso completo

Partiendo de los datos de la demo (revisión 9). Este mismo caso está automatizado en `tests/conciliacion.test.ts`, así que los números de esta tabla están comprobados.

| Paso | Acción | Revisión | Fila de Alisado (tope 4) | Fila de Reflejos (tope 6) | Comprobación |
|---|---|---|---|---|---|
| 0 | Estado inicial | 9 | E-0002, E-0005, E-0009 → **queda 1** | E-0003 → **quedan 5** | 9 registros, último código E-0009 |
| 1 | Nora (`nora@example.com`) se anota en Alisado | 10 | E-0002, E-0005, E-0009, **E-0010** → **0, Lista completa** | igual | Confirmación E-0010, lugar 4. Evento `InscripcionConfirmada` |
| 2 | E-0002 intenta pasar a Color completo (3/3) | 10 (sin cambio) | igual | igual | Rechazo `CUPO_AGOTADO`; el estado es el mismo objeto; sin versión, ajuste ni registro de comando |
| 3 | E-0002 pasa a Reflejos | 11 | **E-0005 (1.º), E-0009 (2.º), E-0010 (3.º)** → **queda 1** | E-0003, **E-0002 (2.º)** → **quedan 4** | Una sola revisión nueva. E-0002 tiene 2 versiones (alisado → reflejos), ajuste `aj-0001` y evento `ServicioCambiado` |
| 4 | Exportar copia | 11 | | | `resumen.porServicio` = color 3/0 · retoque 1/7 · reflejos 2/4 · balayage 1/4 · alisado 3/1 (activas/restantes). Total activas 10 = suma de la columna = registros activos. La huella coincide con `estado` |

**Cómo conciliar a mano con el JSON exportado:**

1. Cuenta las inscripciones cuya **última** versión tiene `estado: "activa"` y `servicioId: "alisado"`: deben ser 3 y coincidir con `resumen.porServicio[alisado].activas`.
2. `restantes = tope − activas` → 4 − 3 = 1.
3. Ordena esas tres por `ordenEntrada`: E-0005 (5), E-0009 (9), E-0010 (10). Ese es el orden de la fila.
4. Cada `ajustes[i].eventoId` aparece en `eventos`, y `versionAnterior` y `versionNueva` existen en la inscripción.

---

## Decisiones de diseño

- **Motor de comandos puro.** `ejecutar(estado, comando, ahora)` no tiene efectos secundarios, recibe la hora desde fuera (por eso el reloj es fijo en las pruebas) y, si rechaza, devuelve **la misma referencia**. Toda la lógica se prueba sin navegador.
- **Validar todo, aplicar sobre una copia, publicar después de guardar.** Así cada operación es «todo o nada» de verdad: ni el cambio de lista ni la restauración pueden quedar a medias.
- **Idempotencia por `comandoId` + huella.** El borrador lleva su `comandoId`: el doble clic o el reintento tras un fallo de guardado mandan el mismo comando y no duplican la inscripción.
- **Control optimista por revisión.** Cada escritura sube `revision`. Una revisión preparada sobre datos viejos (otra pestaña, una restauración) se rechaza con el motivo.
- **Historial inmutable.** Una inscripción guarda todas sus versiones; los cambios posteriores crean una versión nueva y un ajuste vinculado, nunca reescriben.
- **Una sola escritura por operación.** Un `setItem` del estado completo: localStorage es síncrono y por clave, así que no puede quedar un estado parcial.
- **El borrador va en una clave aparte.** No forma parte del estado confirmado, no ocupa plaza ni código y su fallo de guardado no bloquea nada.
- **Datos dañados → modo protegido.** Nunca se sobrescribe lo que no se pudo leer o migrar.
- **La página pública no lista nombres ni emails.** Las inscripciones guardadas en localStorage se muestran agregadas (lugares por servicio, resumen de ocupación y últimos movimientos). Cada persona ve solo su código y su lugar, por privacidad. El detalle nominal está en la clave de localStorage y en la copia JSON.

## Limitaciones de la demo

- No hay servidor: cada navegador tiene su propia lista. Dos personas en dos teléfonos **no** comparten la fila. La concurrencia solo se cubre entre pestañas del mismo navegador.
- La identificación para cambiar de lista es código + email, sin verificación real (no hay envío de correo).
- No hay panel de administración. La corrección autorizada y la cancelación existen en el motor; en la interfaz solo se usan desde las herramientas de prueba.
- No hay avisos automáticos cuando se libera un turno.
- Los precios son de ejemplo y no se cobra nada.
- La huella de la copia (FNV-1a de 64 bits) detecta ediciones y truncados accidentales; **no** es una firma criptográfica contra manipulación intencional.
- El volumen previsto es el de una peluquería (decenas de inscripciones). El estado completo se reescribe en cada operación.

## Entrega

- Repositorio en GitHub o proyecto en Lovable compartido con `partners@kodarvia.com`.
- URL de previsualización: https://lista-espera-peluqueria-2.vercel.app/
