import { CATALOGO } from '../dominio/catalogo';
import { huella } from '../dominio/huella';
import { validarEstado } from '../dominio/integridad';
import { clonar } from '../dominio/motor';
import type { Borrador, Catalogo, EstadoApp } from '../dominio/tipos';
import { migrarV1aV2 } from './migracion';
import { crearEstadoSemilla } from './semilla';

/**
 * Claves de localStorage. Todas llevan prefijo propio para no tocar otras aplicaciones del mismo dominio.
 *  - estado:    inscripciones, ajustes, eventos y registro de comandos (esquema v2).
 *  - borrador:  lo que la persona está escribiendo (no ocupa plaza).
 *  - v1:        clave del formato anterior; solo se LEE para migrar y nunca se borra automáticamente.
 */
export const CLAVES = {
  estado: 'kodarvia.peluqueria-lista-espera.v2',
  borrador: 'kodarvia.peluqueria-lista-espera.borrador',
  v1: 'peluqueria-lista-espera',
} as const;

export interface Almacen {
  getItem(clave: string): string | null;
  setItem(clave: string, valor: string): void;
  removeItem(clave: string): void;
}

export class ErrorGuardado extends Error {
  constructor(public causa: unknown) {
    super('No se pudo guardar en el almacenamiento del navegador.');
    this.name = 'ErrorGuardado';
  }
}

export type OrigenCarga = 'existente' | 'semilla' | 'migrado_v1' | 'catalogo_actualizado' | 'danado' | 'sin_almacen';

export interface Carga {
  estado: EstadoApp;
  origen: OrigenCarga;
  avisos: string[];
  /** Si es true, la app no escribe para no pisar datos que no pudo leer o migrar. */
  bloqueado: boolean;
}

export interface Repositorio {
  cargar(): Carga;
  /** Escribe el estado completo en UNA sola llamada a setItem. Lanza ErrorGuardado si falla. */
  guardar(estado: EstadoApp): void;
  leerBorrador(): Borrador | null;
  /** Devuelve false si no se pudo guardar el borrador (no es bloqueante: sigue en memoria). */
  guardarBorrador(b: Borrador): boolean;
  borrarBorrador(): void;
  /** Borra SOLO las claves de esta app (estado y borrador; la v1 no se toca) y vuelve a sembrar. */
  reiniciar(): EstadoApp;
}

export function crearRepositorio(almacen: Almacen, catalogo: Catalogo = CATALOGO, ahora: () => string = () => new Date().toISOString()): Repositorio {
  function guardar(estado: EstadoApp) {
    let texto: string;
    try {
      texto = JSON.stringify(estado);
    } catch (e) {
      throw new ErrorGuardado(e);
    }
    try {
      almacen.setItem(CLAVES.estado, texto);
    } catch (e) {
      throw new ErrorGuardado(e);
    }
  }

  function leer(clave: string): string | null {
    try {
      return almacen.getItem(clave);
    } catch {
      return null;
    }
  }

  function sembrar(avisos: string[], origen: OrigenCarga): Carga {
    const estado = crearEstadoSemilla(catalogo);
    try {
      guardar(estado);
      return { estado, origen, avisos, bloqueado: false };
    } catch {
      return {
        estado,
        origen: 'sin_almacen',
        avisos: [...avisos, 'El navegador no permite guardar: la demo funciona, pero los cambios se pierden al recargar.'],
        bloqueado: false,
      };
    }
  }

  return {
    cargar(): Carga {
      const texto = leer(CLAVES.estado);
      if (texto !== null) {
        let datos: unknown;
        try {
          datos = JSON.parse(texto);
        } catch {
          datos = null;
        }
        const problemas = datos ? validarEstado(datos) : ['El contenido no es JSON válido.'];
        if (problemas.length) {
          return {
            estado: crearEstadoSemilla(catalogo),
            origen: 'danado',
            avisos: [
              `Los datos guardados en «${CLAVES.estado}» están dañados y NO se sobrescribieron. ` +
                'Restaurá una copia o reiniciá la demo desde el pie de página.',
              ...problemas.slice(0, 5),
            ],
            bloqueado: true,
          };
        }
        const estado = datos as EstadoApp;
        if (huella(estado.catalogo) === huella(catalogo)) return { estado, origen: 'existente', avisos: [], bloqueado: false };

        // El catálogo del código cambió (servicios, precios o topes): se aplica si los datos siguen siendo coherentes.
        const candidato = clonar(estado);
        candidato.catalogo = clonar(catalogo);
        candidato.revision += 1;
        const conflictos = validarEstado(candidato);
        if (conflictos.length) {
          return {
            estado,
            origen: 'existente',
            avisos: ['El catálogo nuevo no es compatible con las inscripciones guardadas; se mantiene el anterior.', ...conflictos.slice(0, 5)],
            bloqueado: false,
          };
        }
        try {
          guardar(candidato);
        } catch {
          /* se usa en memoria igual */
        }
        return { estado: candidato, origen: 'catalogo_actualizado', avisos: [`Catálogo actualizado a la versión ${catalogo.version}.`], bloqueado: false };
      }

      const textoV1 = leer(CLAVES.v1);
      if (textoV1 !== null) {
        let datosV1: unknown = null;
        try {
          datosV1 = JSON.parse(textoV1);
        } catch {
          /* queda null */
        }
        const m = migrarV1aV2(datosV1, catalogo, ahora());
        if (!m.ok) {
          return {
            estado: crearEstadoSemilla(catalogo),
            origen: 'danado',
            avisos: [`Hay datos del formato anterior («${CLAVES.v1}») que no se pudieron migrar. No se tocaron.`, ...m.errores.slice(0, 5)],
            bloqueado: true,
          };
        }
        try {
          guardar(m.estado);
          return { estado: m.estado, origen: 'migrado_v1', avisos: [`Se migraron ${m.estado.inscripciones.length} inscripciones del formato v1.`], bloqueado: false };
        } catch {
          return { estado: m.estado, origen: 'migrado_v1', avisos: ['Se migró el formato v1 pero no se pudo guardar.'], bloqueado: false };
        }
      }

      return sembrar([], 'semilla');
    },

    guardar,

    leerBorrador() {
      const t = leer(CLAVES.borrador);
      if (!t) return null;
      try {
        const b = JSON.parse(t) as Borrador;
        return b && typeof b.idTemporal === 'string' && b.datos ? b : null;
      } catch {
        return null;
      }
    },

    guardarBorrador(b) {
      try {
        almacen.setItem(CLAVES.borrador, JSON.stringify(b));
        return true;
      } catch {
        return false;
      }
    },

    borrarBorrador() {
      try {
        almacen.removeItem(CLAVES.borrador);
      } catch {
        /* sin efecto */
      }
    },

    reiniciar() {
      try {
        almacen.removeItem(CLAVES.estado);
        almacen.removeItem(CLAVES.borrador);
      } catch {
        /* sin efecto */
      }
      return sembrar([], 'semilla').estado;
    },
  };
}

/** Almacén en memoria (pruebas, o navegador sin localStorage). */
export function almacenMemoria(inicial: Record<string, string> = {}): Almacen & { datos: Map<string, string> } {
  const datos = new Map(Object.entries(inicial));
  return {
    datos,
    getItem: (k) => (datos.has(k) ? datos.get(k)! : null),
    setItem: (k, v) => void datos.set(k, String(v)),
    removeItem: (k) => void datos.delete(k),
  };
}

/** Devuelve window.localStorage si existe y deja escribir; si no, null. */
export function almacenNavegador(): Almacen | null {
  try {
    const ls = window.localStorage;
    const prueba = 'kodarvia.peluqueria-lista-espera.__prueba';
    ls.setItem(prueba, '1');
    ls.removeItem(prueba);
    return ls;
  } catch {
    return null;
  }
}

/**
 * Envoltorio para la demo: permite simular un fallo REAL de escritura (lanza la misma excepción
 * que lanza el navegador cuando se llena la cuota) sin tocar el código de la app.
 */
export function almacenConFallos(base: Almacen): Almacen & { fallar: boolean } {
  const env = {
    fallar: false,
    getItem: (k: string) => base.getItem(k),
    setItem: (k: string, v: string) => {
      if (env.fallar) {
        const e = new Error('QuotaExceededError: la cuota de almacenamiento está llena (simulado).');
        e.name = 'QuotaExceededError';
        throw e;
      }
      base.setItem(k, v);
    },
    removeItem: (k: string) => base.removeItem(k),
  };
  return env;
}
