import { describe, expect, it } from 'vitest';
import { crearServicioApp } from '../src/app/servicioApp';
import { buscarPorCodigo, filaDeServicio, lugarEnFila, plazasRestantes, resumen } from '../src/dominio/consultas';
import { almacenMemoria } from '../src/persistencia/repositorio';
import { datos, generadorIds, relojFijo } from './apoyo';

/**
 * Reproduce, número por número, la «Conciliación manual de un caso completo» del README.
 * Si cambian los datos sintéticos, esta prueba avisa que el README quedó desactualizado.
 */
describe('Conciliación manual del README', () => {
  it('alta de Nora en alisado y cambio de Martina (E-0002) a reflejos', () => {
    const a = crearServicioApp({ almacen: almacenMemoria(), reloj: relojFijo(), generarId: generadorIds() });
    const e0 = a.obtenerEstado();
    // Paso 0: estado de la demo
    expect(e0.revision).toBe(9);
    expect(filaDeServicio(e0, 'alisado').map((i) => i.codigo)).toEqual(['E-0002', 'E-0005', 'E-0009']);
    expect(plazasRestantes(e0, 'alisado')).toBe(1);
    expect(plazasRestantes(e0, 'reflejos')).toBe(5);

    // Paso 1: Nora se anota en alisado
    a.editarBorrador(datos('Nora Vidal', 'nora@example.com', 'alisado', { dias: ['vie'], franja: 'tarde' }));
    a.prepararRevision();
    const r1 = a.confirmarBorrador();
    expect(r1.ok && r1.resultado).toMatchObject({ codigo: 'E-0010', lugarEnFila: 4, plazasRestantes: 0 });
    const e1 = a.obtenerEstado();
    expect(e1.revision).toBe(10);

    // Paso 2: intento del reto (alisado → color completo) rechazado, nada cambia
    const martina = buscarPorCodigo(e1, 'E-0002')!;
    const r2 = a.ejecutarComando({ tipo: 'CAMBIAR_SERVICIO', comandoId: 'readme-2', revisionEsperada: 10, inscripcionId: martina.id, servicioDestinoId: 'color-completo', solicitadoPor: 'martina.gomez@example.com' });
    expect(r2.ok).toBe(false);
    expect(a.obtenerEstado()).toBe(e1);

    // Paso 3: Martina pasa a reflejos
    const r3 = a.ejecutarComando({ tipo: 'CAMBIAR_SERVICIO', comandoId: 'readme-3', revisionEsperada: 10, inscripcionId: martina.id, servicioDestinoId: 'reflejos', solicitadoPor: 'martina.gomez@example.com' });
    expect(r3.ok && r3.resultado).toMatchObject({ codigo: 'E-0002', lugarEnFila: 2, plazasRestantesOrigen: 1, plazasRestantesDestino: 4, ajusteId: 'aj-0001' });
    const e3 = a.obtenerEstado();
    expect(e3.revision).toBe(11);
    expect(filaDeServicio(e3, 'alisado').map((i) => i.codigo)).toEqual(['E-0005', 'E-0009', 'E-0010']);
    expect(lugarEnFila(e3, buscarPorCodigo(e3, 'E-0010')!.id)).toBe(3);
    expect(filaDeServicio(e3, 'reflejos').map((i) => i.codigo)).toEqual(['E-0003', 'E-0002']);

    // Paso 4: la copia exportada concilia
    const r = resumen(e3);
    expect(r.totalInscripciones).toBe(10);
    expect(r.totalActivas).toBe(10);
    expect(r.porServicio.map((s) => [s.servicioId, s.activas, s.restantes])).toEqual([
      ['color-completo', 3, 0],
      ['retoque-raiz', 1, 7],
      ['reflejos', 2, 4],
      ['balayage', 1, 4],
      ['alisado', 3, 1],
    ]);
    expect(e3.eventos.map((ev) => ev.tipo).slice(-2)).toEqual(['InscripcionConfirmada', 'ServicioCambiado']);
    expect(buscarPorCodigo(e3, 'E-0002')!.versiones.map((v) => v.valores.servicioId)).toEqual(['alisado', 'reflejos']);
    expect(JSON.parse(a.exportar()).resumen).toEqual(r);
  });
});
