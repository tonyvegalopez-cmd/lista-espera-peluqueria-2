import { createContext, useContext, useEffect, useSyncExternalStore } from 'react';
import { crearServicioApp, generarIdAleatorio, relojSistema, type ServicioApp } from '../app/servicioApp';
import { almacenConFallos, almacenMemoria, almacenNavegador, CLAVES } from '../persistencia/repositorio';

/** Instancia única de la app en el navegador. El envoltorio permite simular fallos de guardado en la demo. */
export function crearInstanciaNavegador() {
  const nativo = almacenNavegador();
  const almacen = almacenConFallos(nativo ?? almacenMemoria());
  const servicio = crearServicioApp({ almacen, reloj: relojSistema, generarId: generarIdAleatorio });
  return { servicio, almacen, sinLocalStorage: nativo === null };
}

export type Instancia = ReturnType<typeof crearInstanciaNavegador>;

export const ContextoApp = createContext<Instancia | null>(null);

export function useInstancia(): Instancia {
  const i = useContext(ContextoApp);
  if (!i) throw new Error('Falta <ContextoApp.Provider>');
  return i;
}

/** Suscribe el componente a los cambios de estado y borrador. */
export function useServicio(): ServicioApp {
  const { servicio } = useInstancia();
  useSyncExternalStore(
    (f) => servicio.suscribir(f),
    () => servicio.obtenerEstado(),
  );
  useSyncExternalStore(
    (f) => servicio.suscribir(f),
    () => servicio.obtenerBorrador(),
  );
  return servicio;
}

/** Si otra pestaña guarda, se vuelven a leer los datos (los borradores pendientes se revalidan al confirmar). */
export function useSincronizarPestanas() {
  const { servicio } = useInstancia();
  useEffect(() => {
    const f = (e: StorageEvent) => {
      if (e.key === CLAVES.estado || e.key === null) servicio.recargarDesdeAlmacen();
    };
    window.addEventListener('storage', f);
    return () => window.removeEventListener('storage', f);
  }, [servicio]);
}
