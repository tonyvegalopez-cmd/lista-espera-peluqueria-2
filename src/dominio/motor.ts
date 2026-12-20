import { CATALOGO } from './catalogo';
import {
  buscarInscripcion,
  buscarServicio,
  emailYaAnotado,
  filaDeServicio,
  formatearCodigo,
  listaCompleta,
  lugarEnFila,
  ocupadas,
  plazasRestantes,
  vigente,
} from './consultas';
import { huella } from './huella';
import { normalizarEmail, validarFormulario } from './validacion';
import type {
  Ajuste,
  CmdCambiarServicio,
  CmdCancelarInscripcion,
  CmdConfirmarInscripcion,
  CmdCorregirInscripcion,
  CodigoRechazo,
  Comando,
  DatosFormulario,
  EstadoApp,
  Evento,
  Rechazo,
  ResultadoComando,
  TipoAjuste,
  TipoEvento,
  ValoresAplicados,
} from './tipos';

export type Salida =
  | { ok: true; estado: EstadoApp; resultado: ResultadoComando; repetido: boolean }
  | { ok: false; estado: EstadoApp; rechazo: Rechazo };

/** Plan de aplicación: solo se ejecuta sobre una copia, después de pasar TODAS las validaciones. */
type Plan = (copia: EstadoApp, ctx: Contexto) => ResultadoComando;

interface Contexto {
  ahora: string;
  comandoId: string;
}

export function estadoVacio(catalogo = CATALOGO): EstadoApp {
  return {
    schemaVersion: 2,
    revision: 0,
    catalogo: clonar(catalogo),
    secuenciaCodigo: 0,
    secuenciaEntrada: 0,
    secuenciaEvento: 0,
    inscripciones: [],
    ajustes: [],
    eventos: [],
    comandos: {},
  };
}

/**
 * Punto de entrada único del motor de reglas.
 *
 * Garantías:
 *  - Nunca modifica `estado`. Si rechaza, devuelve exactamente la misma referencia.
 *  - Todo o nada: el comando se valida entero antes de tocar una copia.
 *  - Idempotencia: el mismo `comandoId` con los mismos datos devuelve el mismo resultado sin
 *    un segundo efecto; con datos distintos se rechaza sin escrituras.
 *  - Control optimista: si `revisionEsperada` no coincide con la revisión actual, se rechaza.
 */
export function ejecutar(estado: EstadoApp, cmd: Comando, ahora: string): Salida {
  const { comandoId, ...sinId } = cmd;
  const huellaCmd = huella(sinId);

  const previo = estado.comandos[comandoId];
  if (previo) {
    if (previo.huella === huellaCmd && previo.tipo === cmd.tipo) {
      return { ok: true, estado, resultado: previo.resultado, repetido: true };
    }
    return rechazar(
      estado,
      'COMANDO_REUTILIZADO',
      `El id de operación ${comandoId} ya se usó con otros datos. No se aplicó ningún cambio.`,
    );
  }

  if (cmd.revisionEsperada !== estado.revision) {
    return rechazar(
      estado,
      'REVISION_DESACTUALIZADA',
      `Los datos cambiaron mientras preparabas la operación (revisión ${cmd.revisionEsperada}, actual ${estado.revision}). Revisá y volvé a confirmar.`,
    );
  }

  let plan: Plan | Rechazo;
  switch (cmd.tipo) {
    case 'CONFIRMAR_INSCRIPCION':
      plan = planConfirmar(estado, cmd);
      break;
    case 'CAMBIAR_SERVICIO':
      plan = planCambiarServicio(estado, cmd);
      break;
    case 'CORREGIR_INSCRIPCION':
      plan = planCorregir(estado, cmd);
      break;
    case 'CANCELAR_INSCRIPCION':
      plan = planCancelar(estado, cmd);
      break;
    default: {
      const nunca: never = cmd;
      throw new Error('Comando desconocido: ' + JSON.stringify(nunca));
    }
  }

  if (typeof plan !== 'function') return { ok: false, estado, rechazo: plan };

  const copia = clonar(estado);
  copia.revision = estado.revision + 1;
  const resultado = plan(copia, { ahora, comandoId });
  copia.comandos[comandoId] = { tipo: cmd.tipo, huella: huellaCmd, revision: copia.revision, en: ahora, resultado };
  return { ok: true, estado: copia, resultado, repetido: false };
}

// ---------------------------------------------------------------------------
// Alta

function planConfirmar(estado: EstadoApp, cmd: CmdConfirmarInscripcion): Plan | Rechazo {
  if (cmd.versionCatalogo !== estado.catalogo.version) {
    return rechazo(
      'CATALOGO_DESACTUALIZADO',
      `El catálogo de servicios cambió (versión ${cmd.versionCatalogo} → ${estado.catalogo.version}). Revisá servicio y precio antes de confirmar.`,
    );
  }

  const { errores, limpios } = validarFormulario(cmd.datos, estado.catalogo);
  if (!limpios) {
    return rechazo('DATOS_INVALIDOS', 'Hay campos para corregir: ' + Object.keys(errores).join(', ') + '.', errores);
  }

  const servicio = buscarServicio(estado, limpios.servicioId)!;
  if (listaCompleta(estado, servicio.id)) {
    return rechazo(
      'CUPO_AGOTADO',
      `La lista de ${servicio.nombre} está completa (${servicio.tope} de ${servicio.tope}).`,
      { servicioId: 'Lista completa' },
    );
  }

  if (emailYaAnotado(estado, servicio.id, limpios.email)) {
    return rechazo(
      'EMAIL_DUPLICADO',
      `Ese email ya está anotado en la lista de ${servicio.nombre}.`,
      { email: `Este email ya está en la lista de ${servicio.nombre}.` },
    );
  }

  return (copia, ctx) => {
    copia.secuenciaCodigo += 1;
    copia.secuenciaEntrada += 1;
    const numero = copia.secuenciaCodigo;
    const codigo = formatearCodigo(numero);
    const id = idLibre(copia, 'ins-' + String(numero).padStart(4, '0'));
    const ev = registrarEvento(copia, ctx, 'InscripcionConfirmada', id, {
      codigo,
      servicioId: servicio.id,
      idTemporal: cmd.idTemporal,
    });
    copia.inscripciones.push({
      id,
      codigo,
      numero,
      confirmadaEn: ctx.ahora,
      versiones: [
        {
          n: 1,
          en: ctx.ahora,
          origen: 'alta',
          eventoId: ev.id,
          valores: {
            ...limpios,
            emailNormalizado: limpios.email,
            ordenEntrada: copia.secuenciaEntrada,
            estado: 'activa',
          },
        },
      ],
    });
    return {
      tipo: 'INSCRIPCION_CONFIRMADA',
      inscripcionId: id,
      codigo,
      servicioId: servicio.id,
      lugarEnFila: lugarEnFila(copia, id),
      plazasRestantes: plazasRestantes(copia, servicio.id),
    };
  };
}

// ---------------------------------------------------------------------------
// Reto: cupo por servicio y cambio de lista

function planCambiarServicio(estado: EstadoApp, cmd: CmdCambiarServicio): Plan | Rechazo {
  const ins = buscarInscripcion(estado, cmd.inscripcionId);
  if (!ins) return rechazo('INSCRIPCION_INEXISTENTE', 'No existe esa inscripción.');
  const v = vigente(ins);
  if (v.estado !== 'activa') return rechazo('INSCRIPCION_NO_ACTIVA', `La inscripción ${ins.codigo} no está activa.`);

  if (normalizarEmail(cmd.solicitadoPor ?? '') !== v.emailNormalizado) {
    return rechazo('NO_AUTORIZADO', `El email no coincide con el de la inscripción ${ins.codigo}.`, {
      email: 'No coincide con el email de la inscripción.',
    });
  }

  const origen = buscarServicio(estado, v.servicioId);
  const destino = buscarServicio(estado, cmd.servicioDestinoId);
  if (!destino) {
    return rechazo('SERVICIO_INEXISTENTE', 'El servicio elegido no tiene lista de espera.', {
      servicioId: 'Servicio inexistente.',
    });
  }
  if (destino.id === v.servicioId) {
    return rechazo('MISMO_SERVICIO', `La inscripción ${ins.codigo} ya está en ${destino.nombre}.`, {
      servicioId: 'Es el mismo servicio.',
    });
  }

  // Revalidación del cupo de ORIGEN: la plaza que se libera tiene que existir y la lista ser coherente.
  const filaOrigen = origen ? filaDeServicio(estado, origen.id) : [];
  if (!origen || !filaOrigen.some((i) => i.id === ins.id) || filaOrigen.length > origen.tope) {
    return rechazo(
      'CUPO_ORIGEN_INCONSISTENTE',
      `La lista de origen no es coherente (${filaOrigen.length} activas, tope ${origen?.tope ?? '—'}). No se movió nada.`,
    );
  }

  // Revalidación del cupo de DESTINO.
  if (listaCompleta(estado, destino.id)) {
    return rechazo(
      'CUPO_AGOTADO',
      `La lista de ${destino.nombre} está completa (${ocupadas(estado, destino.id)} de ${destino.tope}). ` +
        `La inscripción ${ins.codigo} sigue en ${origen.nombre}, lugar ${lugarEnFila(estado, ins.id)}.`,
      { servicioId: 'Lista completa' },
    );
  }
  if (emailYaAnotado(estado, destino.id, v.emailNormalizado, ins.id)) {
    return rechazo('EMAIL_DUPLICADO', `Ese email ya está anotado en la lista de ${destino.nombre}.`, {
      servicioId: 'Ya estás en esa lista.',
    });
  }

  // Las dos validaciones pasaron: reservar destino y liberar origen en una sola operación.
  return (copia, ctx) => {
    copia.secuenciaEntrada += 1;
    const nuevos: ValoresAplicados = { ...v, servicioId: destino.id, ordenEntrada: copia.secuenciaEntrada };
    const { ajuste } = nuevaVersion(copia, ctx, ins.id, 'cambio_servicio', nuevos, normalizarEmail(cmd.solicitadoPor), 'Cambio de lista pedido por la persona', 'ServicioCambiado', {
      servicioOrigenId: origen.id,
      servicioDestinoId: destino.id,
    });
    return {
      tipo: 'SERVICIO_CAMBIADO',
      inscripcionId: ins.id,
      codigo: ins.codigo,
      servicioOrigenId: origen.id,
      servicioDestinoId: destino.id,
      lugarEnFila: lugarEnFila(copia, ins.id),
      plazasRestantesOrigen: plazasRestantes(copia, origen.id),
      plazasRestantesDestino: plazasRestantes(copia, destino.id),
      ajusteId: ajuste.id,
    };
  };
}

// ---------------------------------------------------------------------------
// Corrección autorizada (crea ajuste, no reescribe antecedentes)

function planCorregir(estado: EstadoApp, cmd: CmdCorregirInscripcion): Plan | Rechazo {
  const ins = buscarInscripcion(estado, cmd.inscripcionId);
  if (!ins) return rechazo('INSCRIPCION_INEXISTENTE', 'No existe esa inscripción.');
  const v = vigente(ins);
  if (v.estado !== 'activa') return rechazo('INSCRIPCION_NO_ACTIVA', `La inscripción ${ins.codigo} no está activa.`);
  const autorizacion = validarAutorizacion(cmd.autorizadoPor, cmd.motivo);
  if (autorizacion) return autorizacion;

  const propuesta: DatosFormulario = {
    nombre: cmd.cambios.nombre ?? v.nombre,
    email: cmd.cambios.email ?? v.email,
    servicioId: v.servicioId, // el servicio solo cambia con CAMBIAR_SERVICIO
    dias: cmd.cambios.dias ?? v.dias,
    franja: cmd.cambios.franja ?? v.franja,
    comentario: cmd.cambios.comentario ?? v.comentario,
  };
  const { errores, limpios } = validarFormulario(propuesta, estado.catalogo);
  if (!limpios) {
    return rechazo('DATOS_INVALIDOS', 'Hay campos para corregir: ' + Object.keys(errores).join(', ') + '.', errores);
  }
  if (limpios.email !== v.emailNormalizado && emailYaAnotado(estado, v.servicioId, limpios.email, ins.id)) {
    return rechazo('EMAIL_DUPLICADO', 'Ese email ya está anotado en esta lista.', { email: 'Ya está en esta lista.' });
  }
  const nuevos: ValoresAplicados = { ...v, ...limpios, emailNormalizado: limpios.email };
  if (huella(nuevos) === huella(v)) return rechazo('SIN_CAMBIOS', 'La corrección no cambia ningún dato.');

  return (copia, ctx) => {
    const { ajuste, version } = nuevaVersion(copia, ctx, ins.id, 'correccion', nuevos, cmd.autorizadoPor.trim(), cmd.motivo.trim(), 'InscripcionCorregida', {});
    return { tipo: 'INSCRIPCION_CORREGIDA', inscripcionId: ins.id, codigo: ins.codigo, ajusteId: ajuste.id, version };
  };
}

function planCancelar(estado: EstadoApp, cmd: CmdCancelarInscripcion): Plan | Rechazo {
  const ins = buscarInscripcion(estado, cmd.inscripcionId);
  if (!ins) return rechazo('INSCRIPCION_INEXISTENTE', 'No existe esa inscripción.');
  const v = vigente(ins);
  if (v.estado !== 'activa') return rechazo('INSCRIPCION_NO_ACTIVA', `La inscripción ${ins.codigo} ya estaba cancelada.`);
  const autorizacion = validarAutorizacion(cmd.autorizadoPor, cmd.motivo);
  if (autorizacion) return autorizacion;

  return (copia, ctx) => {
    const { ajuste } = nuevaVersion(copia, ctx, ins.id, 'cancelacion', { ...v, estado: 'cancelada' }, cmd.autorizadoPor.trim(), cmd.motivo.trim(), 'InscripcionCancelada', { servicioId: v.servicioId });
    return { tipo: 'INSCRIPCION_CANCELADA', inscripcionId: ins.id, codigo: ins.codigo, ajusteId: ajuste.id };
  };
}

// ---------------------------------------------------------------------------
// Utilidades internas

function validarAutorizacion(autorizadoPor: string, motivo: string): Rechazo | null {
  if (!autorizadoPor || autorizadoPor.trim().length < 2) {
    return rechazo('NO_AUTORIZADO', 'Falta indicar quién autoriza el cambio.', { autorizadoPor: 'Obligatorio.' });
  }
  if (!motivo || motivo.trim().length < 3) {
    return rechazo('DATOS_INVALIDOS', 'Falta el motivo del cambio.', { motivo: 'Obligatorio.' });
  }
  return null;
}

function nuevaVersion(
  copia: EstadoApp,
  ctx: Contexto,
  inscripcionId: string,
  tipo: TipoAjuste,
  valores: ValoresAplicados,
  autorizadoPor: string,
  motivo: string,
  tipoEvento: TipoEvento,
  detalle: Record<string, unknown>,
): { ajuste: Ajuste; version: number } {
  const ins = copia.inscripciones.find((i) => i.id === inscripcionId)!;
  const anterior = ins.versiones[ins.versiones.length - 1].n;
  const n = anterior + 1;
  const ajusteId = 'aj-' + String(copia.ajustes.length + 1).padStart(4, '0');
  const ev = registrarEvento(copia, ctx, tipoEvento, inscripcionId, { ...detalle, ajusteId, version: n });
  ins.versiones.push({ n, en: ctx.ahora, origen: tipo, eventoId: ev.id, valores });
  const ajuste: Ajuste = {
    id: ajusteId,
    inscripcionId,
    tipo,
    versionAnterior: anterior,
    versionNueva: n,
    autorizadoPor,
    motivo,
    en: ctx.ahora,
    eventoId: ev.id,
  };
  copia.ajustes.push(ajuste);
  return { ajuste, version: n };
}

function registrarEvento(
  copia: EstadoApp,
  ctx: Contexto,
  tipo: TipoEvento,
  inscripcionId: string | null,
  detalle: Record<string, unknown>,
): Evento {
  copia.secuenciaEvento += 1;
  const ev: Evento = {
    id: 'ev-' + String(copia.secuenciaEvento).padStart(6, '0'),
    revision: copia.revision,
    en: ctx.ahora,
    tipo,
    comandoId: ctx.comandoId,
    inscripcionId,
    detalle,
  };
  copia.eventos.push(ev);
  return ev;
}

function idLibre(estado: EstadoApp, base: string): string {
  let id = base;
  let n = 1;
  while (estado.inscripciones.some((i) => i.id === id)) id = `${base}-${++n}`;
  return id;
}

function rechazo(codigo: CodigoRechazo, mensaje: string, campos?: Record<string, string>): Rechazo {
  return campos ? { codigo, mensaje, campos } : { codigo, mensaje };
}

function rechazar(estado: EstadoApp, codigo: CodigoRechazo, mensaje: string): Salida {
  return { ok: false, estado, rechazo: rechazo(codigo, mensaje) };
}

export function clonar<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}
