import { CATALOGO } from '../dominio/catalogo';
import { buscarInscripcion, filaDeServicio, plazasRestantes } from '../dominio/consultas';
import { ejecutar } from '../dominio/motor';
import { formularioVacio } from '../dominio/validacion';
import type { Borrador, Catalogo, Comando, DatosFormulario, EstadoApp, Rechazo, Reloj, ResultadoComando } from '../dominio/tipos';
import { analizarCopia, exportarCopia, type AnalisisCopia } from '../persistencia/copia';
import { crearRepositorio, ErrorGuardado, type Almacen, type Carga } from '../persistencia/repositorio';

export type ResultadoAccion =
  | { ok: true; resultado: ResultadoComando; repetido: boolean }
  | { ok: false; tipo: 'rechazo'; rechazo: Rechazo }
  | { ok: false; tipo: 'fallo_guardado'; mensaje: string }
  | { ok: false; tipo: 'bloqueado'; mensaje: string };

export type ResultadoRestauracion =
  | { ok: true }
  | { ok: false; tipo: 'fallo_guardado' | 'bloqueado' | 'revision_desactualizada'; mensaje: string };

export interface OpcionesServicio {
  almacen: Almacen;
  reloj: Reloj;
  /** Generador de ids temporales (borradores y comandos). */
  generarId: () => string;
  catalogo?: Catalogo;
}

export const MENSAJE_FALLO_GUARDADO =
  'No se pudo guardar en este navegador (almacenamiento lleno o bloqueado). No se perdió nada: tus datos siguen en el formulario. Probá de nuevo.';

/**
 * Capa de aplicación sin React. Une el motor de reglas con el repositorio y aplica la regla de oro:
 * el estado en memoria SOLO cambia después de que el guardado terminó bien.
 */
export function crearServicioApp(op: OpcionesServicio) {
  const catalogo = op.catalogo ?? CATALOGO;
  const repo = crearRepositorio(op.almacen, catalogo, () => op.reloj.ahora());
  let carga: Carga = repo.cargar();
  let estado: EstadoApp = carga.estado;
  let bloqueado = carga.bloqueado;
  let borrador: Borrador | null = repo.leerBorrador();
  const oyentes = new Set<() => void>();

  const avisar = () => oyentes.forEach((f) => f());

  function nuevoBorrador(datos: DatosFormulario): Borrador {
    return {
      idTemporal: 'tmp-' + op.generarId(),
      versionCatalogo: estado.catalogo.version,
      actualizadoEn: op.reloj.ahora(),
      comandoId: 'cmd-' + op.generarId(),
      revisionBase: estado.revision,
      datos,
    };
  }

  function ejecutarComando(cmd: Comando): ResultadoAccion {
    if (bloqueado) {
      return { ok: false, tipo: 'bloqueado', mensaje: 'La app está en modo protegido porque no pudo leer los datos guardados. Restaurá una copia o reiniciá la demo.' };
    }
    const salida = ejecutar(estado, cmd, op.reloj.ahora());
    if (!salida.ok) return { ok: false, tipo: 'rechazo', rechazo: salida.rechazo };
    if (salida.repetido) return { ok: true, resultado: salida.resultado, repetido: true };
    try {
      repo.guardar(salida.estado);
    } catch (e) {
      if (e instanceof ErrorGuardado) return { ok: false, tipo: 'fallo_guardado', mensaje: MENSAJE_FALLO_GUARDADO };
      throw e;
    }
    estado = salida.estado; // recién ahora se confirma en memoria
    avisar();
    return { ok: true, resultado: salida.resultado, repetido: false };
  }

  return {
    obtenerEstado: () => estado,
    obtenerBorrador: () => borrador,
    obtenerCarga: () => carga,
    estaBloqueado: () => bloqueado,

    suscribir(f: () => void) {
      oyentes.add(f);
      return () => oyentes.delete(f);
    },

    /** Guarda lo escrito. Crea el borrador si no existe. Nunca ocupa plaza ni numeración. */
    editarBorrador(datos: DatosFormulario): Borrador {
      borrador = borrador ? { ...borrador, datos, actualizadoEn: op.reloj.ahora() } : nuevoBorrador(datos);
      repo.guardarBorrador(borrador);
      avisar();
      return borrador;
    },

    /** Al pasar a «Revisión»: fija la revisión y la versión de catálogo contra las que se confirmará. */
    prepararRevision(): Borrador {
      const base = borrador ?? nuevoBorrador(formularioVacio());
      const cambioBase = base.revisionBase !== estado.revision || base.versionCatalogo !== estado.catalogo.version;
      borrador = {
        ...base,
        revisionBase: estado.revision,
        versionCatalogo: estado.catalogo.version,
        // Si cambió la base, el comando también es otro (con el id viejo se rechazaría por reutilizado).
        comandoId: cambioBase ? 'cmd-' + op.generarId() : base.comandoId,
        actualizadoEn: op.reloj.ahora(),
      };
      repo.guardarBorrador(borrador);
      avisar();
      return borrador;
    },

    /** Confirma el borrador. Repetir el clic manda el mismo comando: un solo efecto. */
    confirmarBorrador(): ResultadoAccion {
      if (!borrador) {
        return { ok: false, tipo: 'rechazo', rechazo: { codigo: 'DATOS_INVALIDOS', mensaje: 'No hay nada para confirmar.' } };
      }
      const r = ejecutarComando({
        tipo: 'CONFIRMAR_INSCRIPCION',
        comandoId: borrador.comandoId,
        revisionEsperada: borrador.revisionBase,
        versionCatalogo: borrador.versionCatalogo,
        idTemporal: borrador.idTemporal,
        datos: borrador.datos,
      });
      if (r.ok) {
        borrador = null;
        repo.borrarBorrador();
        avisar();
      }
      return r;
    },

    descartarBorrador() {
      borrador = null;
      repo.borrarBorrador();
      avisar();
    },

    ejecutarComando,

    /** Otra pestaña escribió: se vuelve a leer (el borrador local no se toca). */
    recargarDesdeAlmacen() {
      carga = repo.cargar();
      estado = carga.estado;
      bloqueado = carga.bloqueado;
      avisar();
    },

    exportar(): string {
      return exportarCopia(estado, op.reloj.ahora());
    },

    analizarRestauracion(texto: string): AnalisisCopia {
      return analizarCopia(texto, estado, op.reloj.ahora());
    },

    confirmarRestauracion(analisis: Extract<AnalisisCopia, { ok: true }>): ResultadoRestauracion {
      if (analisis.revisionBase !== estado.revision) {
        return { ok: false, tipo: 'revision_desactualizada', mensaje: 'Los datos cambiaron desde que validaste la copia. Validala de nuevo.' };
      }
      try {
        repo.guardar(analisis.estadoPropuesto);
      } catch {
        return { ok: false, tipo: 'fallo_guardado', mensaje: 'No se pudo guardar la copia restaurada. Los datos actuales siguen intactos.' };
      }
      estado = analisis.estadoPropuesto;
      bloqueado = false;
      carga = { estado, origen: 'existente', avisos: [], bloqueado: false };
      avisar();
      return { ok: true };
    },

    reiniciarDemo() {
      estado = repo.reiniciar();
      bloqueado = false;
      borrador = null;
      carga = { estado, origen: 'semilla', avisos: [], bloqueado: false };
      avisar();
    },

    // --- Herramientas de prueba (README: «Probar el caso de lista completa») ---

    /** Cancela, con ajuste autorizado, todas las inscripciones activas de un servicio. */
    vaciarLista(servicioId: string): number {
      let n = 0;
      for (const ins of filaDeServicio(estado, servicioId)) {
        const r = ejecutarComando({
          tipo: 'CANCELAR_INSCRIPCION',
          comandoId: 'cmd-' + op.generarId(),
          revisionEsperada: estado.revision,
          inscripcionId: ins.id,
          autorizadoPor: 'herramienta de demo',
          motivo: 'Vaciar lista para pruebas',
        });
        if (r.ok) n++;
        else break;
      }
      return n;
    },

    /** Agrega inscripciones sintéticas (@example.com) hasta completar la lista. */
    llenarLista(servicioId: string): number {
      let n = 0;
      while (plazasRestantes(estado, servicioId) > 0) {
        const id = op.generarId();
        const r = ejecutarComando({
          tipo: 'CONFIRMAR_INSCRIPCION',
          comandoId: 'cmd-' + id,
          revisionEsperada: estado.revision,
          versionCatalogo: estado.catalogo.version,
          idTemporal: 'tmp-' + id,
          datos: {
            nombre: 'Persona de prueba ' + id.slice(0, 4),
            email: `prueba-${id.slice(0, 8)}@example.com`,
            servicioId,
            dias: ['mar'],
            franja: 'manana',
            comentario: 'Generada por la herramienta de demo',
          },
        });
        if (r.ok) n++;
        else break;
      }
      return n;
    },

    buscarInscripcion: (id: string) => buscarInscripcion(estado, id),
  };
}

export type ServicioApp = ReturnType<typeof crearServicioApp>;

export const relojSistema: Reloj = { ahora: () => new Date().toISOString() };

export function generarIdAleatorio(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}
