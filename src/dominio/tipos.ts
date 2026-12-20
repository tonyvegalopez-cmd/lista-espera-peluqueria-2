// Tipos del dominio "lista de espera por servicio".
// Todo lo que vive aquí es puro: sin React, sin localStorage, sin Date.now().

export const DIAS = ['mar', 'mie', 'jue', 'vie', 'sab'] as const;
export type Dia = (typeof DIAS)[number];

export const FRANJAS = ['manana', 'tarde'] as const;
export type Franja = (typeof FRANJAS)[number];

export interface Servicio {
  id: string;
  nombre: string;
  descripcion: string;
  /** Duración estimada del turno, en minutos. */
  duracionMin: number;
  /** Precio de ejemplo en pesos argentinos (ARS), sin decimales. No es una tarifa real. */
  precioEjemplo: number;
  /** Plazas máximas de la lista de espera de este servicio. */
  tope: number;
}

export interface Catalogo {
  version: number;
  moneda: 'ARS';
  servicios: Servicio[];
}

/** Datos ya validados de una inscripción. */
export interface DatosInscripcion {
  nombre: string;
  email: string;
  servicioId: string;
  dias: Dia[];
  franja: Franja;
  comentario: string;
}

/** Lo que escribe la persona en el formulario (puede estar incompleto o ser inválido). */
export interface DatosFormulario {
  nombre: string;
  email: string;
  servicioId: string;
  dias: string[];
  franja: string;
  comentario: string;
}

export type EstadoInscripcion = 'activa' | 'cancelada';

export type OrigenVersion = 'alta' | 'cambio_servicio' | 'correccion' | 'cancelacion' | 'migracion';

/** Valores aplicados a una inscripción en un momento dado. Nunca se reescriben. */
export interface ValoresAplicados extends DatosInscripcion {
  emailNormalizado: string;
  ordenEntrada: number;
  estado: EstadoInscripcion;
}

export interface VersionInscripcion {
  n: number;
  en: string;
  origen: OrigenVersion;
  eventoId: string;
  valores: ValoresAplicados;
}

export interface Inscripcion {
  id: string;
  /** Código público con numeración global: E-0001, E-0002… */
  codigo: string;
  numero: number;
  confirmadaEn: string;
  /** Historial completo, de la primera versión a la vigente. La vigente es la última. */
  versiones: VersionInscripcion[];
}

export type TipoAjuste = 'cambio_servicio' | 'correccion' | 'cancelacion';

/** Ajuste vinculado: deja constancia de un cambio posterior a la confirmación. */
export interface Ajuste {
  id: string;
  inscripcionId: string;
  tipo: TipoAjuste;
  versionAnterior: number;
  versionNueva: number;
  autorizadoPor: string;
  motivo: string;
  en: string;
  eventoId: string;
}

export type TipoEvento =
  | 'InscripcionConfirmada'
  | 'ServicioCambiado'
  | 'InscripcionCorregida'
  | 'InscripcionCancelada'
  | 'EstadoMigrado'
  | 'EstadoRestaurado';

export interface Evento {
  id: string;
  revision: number;
  en: string;
  tipo: TipoEvento;
  comandoId: string | null;
  inscripcionId: string | null;
  detalle: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Comandos

interface ComandoBase {
  comandoId: string;
  /** Revisión del estado sobre la que se preparó el comando (control optimista). */
  revisionEsperada: number;
}

export interface CmdConfirmarInscripcion extends ComandoBase {
  tipo: 'CONFIRMAR_INSCRIPCION';
  versionCatalogo: number;
  idTemporal: string;
  datos: DatosFormulario;
}

export interface CmdCambiarServicio extends ComandoBase {
  tipo: 'CAMBIAR_SERVICIO';
  inscripcionId: string;
  servicioDestinoId: string;
  /** Email de quien pide el cambio: debe coincidir con el de la inscripción. */
  solicitadoPor: string;
}

export interface CmdCorregirInscripcion extends ComandoBase {
  tipo: 'CORREGIR_INSCRIPCION';
  inscripcionId: string;
  cambios: Partial<Pick<DatosFormulario, 'nombre' | 'email' | 'dias' | 'franja' | 'comentario'>>;
  autorizadoPor: string;
  motivo: string;
}

export interface CmdCancelarInscripcion extends ComandoBase {
  tipo: 'CANCELAR_INSCRIPCION';
  inscripcionId: string;
  autorizadoPor: string;
  motivo: string;
}

export type Comando =
  | CmdConfirmarInscripcion
  | CmdCambiarServicio
  | CmdCorregirInscripcion
  | CmdCancelarInscripcion;

// ---------------------------------------------------------------------------
// Resultados y rechazos

export type ResultadoComando =
  | {
      tipo: 'INSCRIPCION_CONFIRMADA';
      inscripcionId: string;
      codigo: string;
      servicioId: string;
      lugarEnFila: number;
      plazasRestantes: number;
    }
  | {
      tipo: 'SERVICIO_CAMBIADO';
      inscripcionId: string;
      codigo: string;
      servicioOrigenId: string;
      servicioDestinoId: string;
      lugarEnFila: number;
      plazasRestantesOrigen: number;
      plazasRestantesDestino: number;
      ajusteId: string;
    }
  | { tipo: 'INSCRIPCION_CORREGIDA'; inscripcionId: string; codigo: string; ajusteId: string; version: number }
  | { tipo: 'INSCRIPCION_CANCELADA'; inscripcionId: string; codigo: string; ajusteId: string };

export type CodigoRechazo =
  | 'DATOS_INVALIDOS'
  | 'CUPO_AGOTADO'
  | 'CUPO_ORIGEN_INCONSISTENTE'
  | 'EMAIL_DUPLICADO'
  | 'SERVICIO_INEXISTENTE'
  | 'MISMO_SERVICIO'
  | 'INSCRIPCION_INEXISTENTE'
  | 'INSCRIPCION_NO_ACTIVA'
  | 'NO_AUTORIZADO'
  | 'REVISION_DESACTUALIZADA'
  | 'CATALOGO_DESACTUALIZADO'
  | 'COMANDO_REUTILIZADO'
  | 'SIN_CAMBIOS';

export interface Rechazo {
  codigo: CodigoRechazo;
  /** Condición que falló, en lenguaje llano, lista para mostrar. */
  mensaje: string;
  /** Errores por campo, cuando aplica. */
  campos?: Record<string, string>;
}

export interface RegistroComando {
  tipo: Comando['tipo'];
  huella: string;
  revision: number;
  en: string;
  resultado: ResultadoComando;
}

// ---------------------------------------------------------------------------
// Estado persistido (esquema v2)

export interface EstadoApp {
  schemaVersion: 2;
  /** Sube en 1 con cada escritura confirmada. */
  revision: number;
  catalogo: Catalogo;
  /** Último número de código E emitido (numeración global, nunca se reutiliza). */
  secuenciaCodigo: number;
  /** Contador de entradas a listas: define el orden en la fila. */
  secuenciaEntrada: number;
  secuenciaEvento: number;
  inscripciones: Inscripcion[];
  ajustes: Ajuste[];
  eventos: Evento[];
  /** Registro de comandos aplicados, para la idempotencia. */
  comandos: Record<string, RegistroComando>;
}

/** Borrador del formulario: no ocupa plaza ni consume numeración definitiva. */
export interface Borrador {
  idTemporal: string;
  versionCatalogo: number;
  actualizadoEn: string;
  /** Id del comando que se enviará al confirmar: repetir el clic no duplica. */
  comandoId: string;
  /** Revisión del estado vista al pasar a la pantalla de revisión. */
  revisionBase: number;
  datos: DatosFormulario;
}

export interface Reloj {
  ahora(): string;
}
