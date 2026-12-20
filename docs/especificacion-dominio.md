# Especificación de dominio · Lista de espera por servicio

Versión del esquema: **v2** · Catálogo: **v1** · Código: `src/dominio/`

## 1. Entidades

| Entidad | Qué es | Campos clave | Dónde vive |
|---|---|---|---|
| **Servicio** | Un servicio del salón con lista de espera propia | `id`, `nombre`, `duracionMin`, `precioEjemplo` (ARS), `tope` | `catalogo.ts` (fuente de verdad) y copia en el estado |
| **Catálogo** | Conjunto versionado de servicios | `version`, `moneda`, `servicios[]` | `EstadoApp.catalogo` |
| **Borrador** | Lo que la persona escribe antes de confirmar | `idTemporal`, `versionCatalogo`, `actualizadoEn`, `comandoId`, `revisionBase`, `datos` | Clave aparte de localStorage. **No ocupa plaza ni consume código** |
| **Inscripción** | Una persona anotada en la lista de un servicio | `id`, `codigo` (E-0001), `numero`, `confirmadaEn`, `versiones[]` | `EstadoApp.inscripciones` |
| **Versión de inscripción** | Valores aplicados en un momento dado (inmutable) | `n`, `en`, `origen`, `eventoId`, `valores` (datos + `emailNormalizado`, `ordenEntrada`, `estado`) | Dentro de la inscripción |
| **Ajuste** | Constancia de un cambio posterior a la confirmación | `inscripcionId`, `tipo`, `versionAnterior` → `versionNueva`, `autorizadoPor`, `motivo`, `eventoId` | `EstadoApp.ajustes` |
| **Evento** | Registro de lo que ocurrió (historial global) | `id`, `revision`, `en`, `tipo`, `comandoId`, `inscripcionId`, `detalle` | `EstadoApp.eventos` (solo se agregan) |
| **Comando** | Intención de cambio que el motor acepta o rechaza entera | `comandoId`, `revisionEsperada` + datos del tipo | No se persiste; se registra el resultado |
| **Registro de comando** | Resultado de un comando aplicado (para la idempotencia) | `huella`, `tipo`, `revision`, `resultado` | `EstadoApp.comandos[comandoId]` |

## 2. Relaciones

```
Catálogo 1 ── n Servicio
Servicio 1 ── n Inscripción (activa)        vía versión vigente.servicioId
Inscripción 1 ── n Versión                   la última es la vigente
Inscripción 1 ── n Ajuste                    cada ajuste une versión anterior y nueva
Ajuste 1 ── 1 Evento                         ajuste.eventoId
Versión 1 ── 1 Evento                        versión.eventoId
Comando 1 ── 0..1 Registro de comando        solo si se aplicó
Borrador ── (al confirmar) ──> 1 Inscripción  el idTemporal queda en el detalle del evento
```

## 3. Estados

### Inscripción

| Estado | Ocupa plaza | Cómo se llega | Qué deja |
|---|---|---|---|
| *(borrador)* | No | La persona escribe en el formulario | Nada en el estado; solo la clave de borrador |
| **activa** | Sí | `CONFIRMAR_INSCRIPCION` aceptado | Inscripción, versión 1 (`alta`) y evento `InscripcionConfirmada` |
| **activa** (otra lista) | Sí, en el destino | `CAMBIAR_SERVICIO` aceptado | Versión nueva (`cambio_servicio`), ajuste y evento `ServicioCambiado` |
| **activa** (corregida) | Sí | `CORREGIR_INSCRIPCION` con autorización | Versión nueva (`correccion`), ajuste y evento `InscripcionCorregida` |
| **cancelada** | No | `CANCELAR_INSCRIPCION` con autorización | Versión nueva (`cancelacion`), ajuste y evento `InscripcionCancelada` |

Una cancelada no vuelve a activa: si la persona quiere volver, se anota de nuevo (código nuevo y al final de la fila).

### Operación (cualquier comando)

| Paso | Condición | Si falla |
|---|---|---|
| 1. Idempotencia | `comandoId` ya aplicado con la **misma** huella | Devuelve el resultado guardado, sin escribir |
| | `comandoId` ya aplicado con **otra** huella | `COMANDO_REUTILIZADO`, sin escribir |
| 2. Revisión | `revisionEsperada == revision` | `REVISION_DESACTUALIZADA`, sin escribir |
| 3. Reglas del tipo | Ver sección 5 | Código específico + mensaje + errores por campo |
| 4. Aplicación | Se aplica sobre una **copia** del estado; `revision + 1` | — |
| 5. Guardado | Un único `setItem` del estado completo | `fallo_guardado`: la memoria **no** cambia y el borrador sigue |

## 4. Unidades y formatos

| Magnitud | Unidad / formato |
|---|---|
| Duración | Minutos (entero). En pantalla: «2 h 30 min» |
| Precio de ejemplo | Pesos argentinos (ARS), entero, sin decimales. En pantalla: «$ 38.000». No es tarifa real |
| Fechas | ISO 8601 en UTC (`2026-12-09T15:00:00.000Z`). En pantalla: hora local del navegador, formato es-AR |
| Código | `E-` + número global con 4 dígitos mínimo (`E-0001`… `E-10000`) |
| Lugar en la fila | Entero desde 1, por servicio |
| Ocupación | % entero = round(activas / tope × 100). Sin inscripciones → «Sin inscripciones» (nunca «0 %») |
| Días | `mar`, `mie`, `jue`, `vie`, `sab` (martes a sábado) |
| Franja | `manana`, `tarde` |

## 5. Reglas de cálculo y validación

1. **Plazas restantes** = `tope − inscripciones activas del servicio`, mínimo 0.
2. **Lista completa** ⇔ plazas restantes = 0. Se deshabilita en la grilla y en el formulario.
3. **Lugar en la fila** = posición (desde 1) entre las activas del servicio, ordenadas por `ordenEntrada`. `ordenEntrada` sale de un contador global que solo sube: alta y cambio de lista toman el siguiente valor, así que quien cambia de lista entra **al final** de la nueva. Al irse alguien, los de atrás avanzan.
4. **Código E** = siguiente valor de `secuenciaCodigo`, global para todos los servicios. Se asigna **solo** al confirmar. Un rechazo o un borrador no consumen número. Los números no se reutilizan, ni siquiera después de una cancelación.
5. **Email único por servicio**: se compara `email` sin espacios (en ningún lugar) y en minúsculas, contra las inscripciones **activas** del mismo servicio. En otro servicio sí puede repetirse.
6. **Campos**: nombre 2 a 60 caracteres (se recortan espacios); email con formato `algo@dominio.ext`; servicio existente en el catálogo; al menos un día entre martes y sábado; franja mañana o tarde; comentario opcional hasta 300 caracteres.
7. **Catálogo**: si `versionCatalogo` del borrador difiere de la del estado, se rechaza (`CATALOGO_DESACTUALIZADO`), porque pudo cambiar el precio o el tope.

## 6. Cupo por servicio y cambio de lista

**Regla.** Una inscripción activa ocupa exactamente una plaza del servicio elegido. Cambiarla de lista es **una sola operación** (`CAMBIAR_SERVICIO`) que:

1. Verifica que la inscripción existe, está activa y que quien pide el cambio es su titular (email).
2. **Revalida el cupo de origen**: la inscripción tiene que estar en esa fila y la fila no puede superar su tope (si no, `CUPO_ORIGEN_INCONSISTENTE`).
3. **Revalida el cupo de destino**: el servicio existe, no es el mismo, tiene al menos una plaza libre (`CUPO_AGOTADO`) y el email no está ya en esa lista (`EMAIL_DUPLICADO`).
4. Solo si **todo** lo anterior se cumple, en una única copia del estado: reserva la plaza nueva (versión nueva con el servicio de destino y `ordenEntrada` nuevo), libera la anterior (la versión vigente ya no apunta al origen), registra ajuste y evento y sube la revisión **una vez**.

**Por qué se confirma o se rechaza completa.** Si se aplicara por partes (primero liberar y después reservar), un fallo entre los dos pasos dejaría a la persona fuera de las dos listas, o con dos plazas si se hace al revés, y los contadores de la grilla dejarían de cuadrar con los registros. El motor valida todo sobre el estado original y aplica los cambios sobre una copia que solo se publica si el guardado termina bien. El resultado es que ningún estado intermedio llega a verse ni a guardarse. Un rechazo devuelve **la misma referencia** del estado anterior: la inscripción sigue en su lista y en su lugar, y los dos contadores quedan iguales.

**Caso de aceptación** (`tests/dominio.cupo.test.ts`, y con los datos de la demo en `tests/persistencia.test.ts`): con Color completo lleno y una plaza en Alisado, mover una inscripción de Alisado a Color se rechaza con `CUPO_AGOTADO`. Ambos contadores y la inscripción quedan intactos, y no se crean versión, ajuste ni registro de comando.

## 7. Persistencia, migración y restauración

- **Claves**: `kodarvia.peluqueria-lista-espera.v2` (estado), `kodarvia.peluqueria-lista-espera.borrador` (borrador) y `peluqueria-lista-espera` (formato v1, solo lectura).
- **Escritura atómica**: el estado completo se serializa y se escribe con **un** `setItem`. Si lanza una excepción (cuota llena, modo privado), la memoria no cambia.
- **Datos dañados**: si la clave v2 no pasa `validarEstado`, no se sobrescribe; la app entra en modo protegido hasta que se restaure una copia o se reinicie la demo.
- **Migración v1 → v2** (todo o nada): el servicio se mapea por nombre, los días y la franja se pasan a códigos, `ordenEntrada` se deduce por fecha, se conservan `id` y `codigo` y `secuenciaCodigo` toma el número más alto. Si un solo registro es inválido, no se migra nada y la v1 queda intacta.
- **Copia JSON**: `{ formato, schemaVersion, exportadaEn, huella, resumen, estado }`. Al restaurar se valida el formato, la integridad, la huella (detecta ediciones o truncados), la conciliación del resumen con los registros y que el catálogo sea el mismo. Primero se muestra el resultado y la restauración solo ocurre al confirmar. Es una escritura más: sube la revisión y agrega el evento `EstadoRestaurado`.
