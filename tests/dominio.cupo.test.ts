import { describe, expect, it } from 'vitest';
import { buscarPorCodigo, lugarEnFila, ocupadas, plazasRestantes, vigente } from '../src/dominio/consultas';
import { ejecutar } from '../src/dominio/motor';
import { AHORA, alta, datos, fixtureColorLlenoAlisadoUnaPlaza } from './apoyo';

describe('Reto «Cupo por servicio y cambio de lista»', () => {
  it('caso de aceptación: con color completo y una plaza en alisado, mover de alisado a color falla y deja todo intacto', () => {
    const antes = fixtureColorLlenoAlisadoUnaPlaza();
    const instantanea = JSON.stringify(antes);
    const ins = buscarPorCodigo(antes, 'E-0003')!;

    expect(plazasRestantes(antes, 'color')).toBe(0);
    expect(plazasRestantes(antes, 'alisado')).toBe(1);

    const salida = ejecutar(
      antes,
      { tipo: 'CAMBIAR_SERVICIO', comandoId: 'mover-1', revisionEsperada: antes.revision, inscripcionId: ins.id, servicioDestinoId: 'color', solicitadoPor: 'cami@example.com' },
      AHORA,
    );

    expect(salida.ok).toBe(false);
    if (salida.ok) return;
    expect(salida.rechazo.codigo).toBe('CUPO_AGOTADO');
    expect(salida.rechazo.mensaje).toContain('Color completo está completa');
    expect(salida.rechazo.mensaje).toContain('sigue en Alisado sin formol, lugar 1');
    // Mismo objeto y mismo contenido: no hubo ninguna escritura.
    expect(salida.estado).toBe(antes);
    expect(JSON.stringify(salida.estado)).toBe(instantanea);
    // Ambos contadores intactos.
    expect(ocupadas(salida.estado, 'color')).toBe(2);
    expect(ocupadas(salida.estado, 'alisado')).toBe(1);
    expect(plazasRestantes(salida.estado, 'alisado')).toBe(1);
    // La inscripción, intacta: mismo servicio, mismo lugar, sin versión nueva ni ajuste.
    const despues = buscarPorCodigo(salida.estado, 'E-0003')!;
    expect(vigente(despues).servicioId).toBe('alisado');
    expect(despues.versiones).toHaveLength(1);
    expect(lugarEnFila(salida.estado, ins.id)).toBe(1);
    expect(salida.estado.ajustes).toHaveLength(0);
    // El comando rechazado no queda registrado: no consume idempotencia.
    expect(salida.estado.comandos['mover-1']).toBeUndefined();
  });

  it('cuando el destino tiene lugar, reserva la plaza nueva y libera la anterior en una sola operación', () => {
    const antes = fixtureColorLlenoAlisadoUnaPlaza();
    const ana = buscarPorCodigo(antes, 'E-0001')!;
    const salida = ejecutar(
      antes,
      { tipo: 'CAMBIAR_SERVICIO', comandoId: 'mover-2', revisionEsperada: antes.revision, inscripcionId: ana.id, servicioDestinoId: 'alisado', solicitadoPor: '  ANA@example.com ' },
      AHORA,
    );
    expect(salida.ok).toBe(true);
    if (!salida.ok) return;
    const e = salida.estado;
    expect(salida.resultado).toMatchObject({
      tipo: 'SERVICIO_CAMBIADO',
      codigo: 'E-0001',
      servicioOrigenId: 'color',
      servicioDestinoId: 'alisado',
      lugarEnFila: 2, // entra al final de la nueva lista
      plazasRestantesOrigen: 1,
      plazasRestantesDestino: 0,
    });
    // Una sola revisión nueva: las dos plazas cambian juntas.
    expect(e.revision).toBe(antes.revision + 1);
    expect(ocupadas(e, 'color')).toBe(1);
    expect(ocupadas(e, 'alisado')).toBe(2);
    // Quien estaba detrás en color avanza un lugar.
    expect(lugarEnFila(e, buscarPorCodigo(e, 'E-0002')!.id)).toBe(1);
    // El código no cambia; el historial conserva la versión anterior y hay un ajuste vinculado.
    const movida = buscarPorCodigo(e, 'E-0001')!;
    expect(movida.versiones.map((v) => v.valores.servicioId)).toEqual(['color', 'alisado']);
    expect(e.ajustes).toEqual([expect.objectContaining({ inscripcionId: ana.id, tipo: 'cambio_servicio', versionAnterior: 1, versionNueva: 2 })]);
    // El estado original no se tocó.
    expect(ocupadas(antes, 'color')).toBe(2);
  });

  it('rechaza el cambio si quien lo pide no es la persona inscrita', () => {
    const antes = fixtureColorLlenoAlisadoUnaPlaza();
    const ana = buscarPorCodigo(antes, 'E-0001')!;
    const s = ejecutar(antes, { tipo: 'CAMBIAR_SERVICIO', comandoId: 'x', revisionEsperada: antes.revision, inscripcionId: ana.id, servicioDestinoId: 'alisado', solicitadoPor: 'otra@example.com' }, AHORA);
    expect(s.ok).toBe(false);
    if (!s.ok) expect(s.rechazo.codigo).toBe('NO_AUTORIZADO');
    expect(s.estado).toBe(antes);
  });

  it('rechaza el cambio si el email ya está en la lista de destino', () => {
    let e = fixtureColorLlenoAlisadoUnaPlaza();
    // Ana ya está en color; la anotamos también en alisado (permitido: otro servicio).
    e = alta(e, datos('Ana Pérez', 'ana@example.com', 'alisado'), 'f4');
    expect(plazasRestantes(e, 'alisado')).toBe(0);
    // Liberamos una plaza de alisado cancelando a Cami para que el único motivo de rechazo sea el email.
    const cami = buscarPorCodigo(e, 'E-0003')!;
    const c = ejecutar(e, { tipo: 'CANCELAR_INSCRIPCION', comandoId: 'can', revisionEsperada: e.revision, inscripcionId: cami.id, autorizadoPor: 'Encargada', motivo: 'Pidió la baja' }, AHORA);
    if (!c.ok) throw new Error(c.rechazo.mensaje);
    e = c.estado;
    const ana = buscarPorCodigo(e, 'E-0001')!;
    const s = ejecutar(e, { tipo: 'CAMBIAR_SERVICIO', comandoId: 'y', revisionEsperada: e.revision, inscripcionId: ana.id, servicioDestinoId: 'alisado', solicitadoPor: 'ana@example.com' }, AHORA);
    expect(s.ok).toBe(false);
    if (!s.ok) expect(s.rechazo.codigo).toBe('EMAIL_DUPLICADO');
    expect(s.estado).toBe(e);
  });

  it('rechaza mover al mismo servicio y a un servicio inexistente', () => {
    const e = fixtureColorLlenoAlisadoUnaPlaza();
    const cami = buscarPorCodigo(e, 'E-0003')!;
    const base = { tipo: 'CAMBIAR_SERVICIO' as const, revisionEsperada: e.revision, inscripcionId: cami.id, solicitadoPor: 'cami@example.com' };
    const a = ejecutar(e, { ...base, comandoId: 'a', servicioDestinoId: 'alisado' }, AHORA);
    const b = ejecutar(e, { ...base, comandoId: 'b', servicioDestinoId: 'manicuria' }, AHORA);
    expect(a.ok || b.ok).toBe(false);
    if (!a.ok) expect(a.rechazo.codigo).toBe('MISMO_SERVICIO');
    if (!b.ok) expect(b.rechazo.codigo).toBe('SERVICIO_INEXISTENTE');
  });
});
