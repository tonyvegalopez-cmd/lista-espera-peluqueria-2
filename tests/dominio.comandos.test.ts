import { describe, expect, it } from 'vitest';
import { buscarPorCodigo, ocupadas, vigente } from '../src/dominio/consultas';
import { ejecutar, estadoVacio } from '../src/dominio/motor';
import type { CmdConfirmarInscripcion } from '../src/dominio/tipos';
import { AHORA, CATALOGO_PRUEBA, alta, datos, fixtureColorLlenoAlisadoUnaPlaza } from './apoyo';

function cmdAlta(revision: number, d = datos('Ana', 'ana@example.com', 'alisado')): CmdConfirmarInscripcion {
  return { tipo: 'CONFIRMAR_INSCRIPCION', comandoId: 'cmd-1', revisionEsperada: revision, versionCatalogo: 7, idTemporal: 'tmp-1', datos: d };
}

describe('Comandos repetidos (idempotencia)', () => {
  it('el mismo id con los mismos datos produce un solo efecto y devuelve el mismo resultado', () => {
    const e0 = estadoVacio(CATALOGO_PRUEBA);
    const cmd = cmdAlta(e0.revision);
    const s1 = ejecutar(e0, cmd, AHORA);
    if (!s1.ok) throw new Error('debía aceptar');
    // Segundo envío (doble clic, reintento de red, etc.). Su revisión esperada ya quedó vieja y aun así no falla.
    const s2 = ejecutar(s1.estado, cmd, '2026-12-09T15:00:05.000Z');
    const s3 = ejecutar(s2.estado, cmd, '2026-12-09T15:00:09.000Z');
    expect(s2.ok && s3.ok).toBe(true);
    if (!s2.ok || !s3.ok) return;
    expect(s2.repetido).toBe(true);
    expect(s2.resultado).toEqual(s1.resultado);
    expect(s3.resultado).toEqual(s1.resultado);
    expect(s2.estado).toBe(s1.estado); // sin escritura
    expect(s3.estado.inscripciones).toHaveLength(1);
    expect(s3.estado.revision).toBe(1);
  });

  it('el mismo id con datos distintos se rechaza sin escrituras', () => {
    const e0 = estadoVacio(CATALOGO_PRUEBA);
    const s1 = ejecutar(e0, cmdAlta(0), AHORA);
    if (!s1.ok) throw new Error('debía aceptar');
    const foto = JSON.stringify(s1.estado);
    const s2 = ejecutar(s1.estado, { ...cmdAlta(0), datos: datos('Ana', 'otra@example.com', 'alisado') }, AHORA);
    expect(s2.ok).toBe(false);
    if (!s2.ok) expect(s2.rechazo.codigo).toBe('COMANDO_REUTILIZADO');
    expect(s2.estado).toBe(s1.estado);
    expect(JSON.stringify(s2.estado)).toBe(foto);
  });
});

describe('Revisiones desactualizadas y requisitos inválidos', () => {
  it('una revisión desactualizada conserva íntegro el estado y explica la condición', () => {
    const e = fixtureColorLlenoAlisadoUnaPlaza(); // revisión 3
    const foto = JSON.stringify(e);
    const s = ejecutar(e, { ...cmdAlta(2), comandoId: 'tarde' }, AHORA);
    expect(s.ok).toBe(false);
    if (s.ok) return;
    expect(s.rechazo.codigo).toBe('REVISION_DESACTUALIZADA');
    expect(s.rechazo.mensaje).toMatch(/revisión 2, actual 3/);
    expect(JSON.stringify(s.estado)).toBe(foto);
  });

  it('un catálogo desactualizado (precios o topes cambiaron) se rechaza', () => {
    const e = estadoVacio(CATALOGO_PRUEBA);
    const s = ejecutar(e, { ...cmdAlta(0), versionCatalogo: 6 }, AHORA);
    expect(s.ok).toBe(false);
    if (!s.ok) expect(s.rechazo.codigo).toBe('CATALOGO_DESACTUALIZADO');
    expect(s.estado).toBe(e);
  });

  it('datos inválidos devuelven el error de cada campo y no escriben', () => {
    const e = estadoVacio(CATALOGO_PRUEBA);
    const s = ejecutar(e, cmdAlta(0, datos('', 'x', 'alisado', { dias: [] })), AHORA);
    expect(s.ok).toBe(false);
    if (s.ok) return;
    expect(s.rechazo.codigo).toBe('DATOS_INVALIDOS');
    expect(Object.keys(s.rechazo.campos ?? {}).sort()).toEqual(['dias', 'email', 'nombre']);
    expect(s.estado).toBe(e);
  });
});

describe('Historial y ajustes', () => {
  it('una corrección autorizada crea un ajuste vinculado y no reescribe la versión anterior', () => {
    const e = fixtureColorLlenoAlisadoUnaPlaza();
    const cami = buscarPorCodigo(e, 'E-0003')!;
    const original = JSON.stringify(cami.versiones[0]);
    const s = ejecutar(
      e,
      { tipo: 'CORREGIR_INSCRIPCION', comandoId: 'cor', revisionEsperada: e.revision, inscripcionId: cami.id, cambios: { nombre: 'Camila Ruiz', franja: 'tarde' }, autorizadoPor: 'Encargada del salón', motivo: 'La clienta pidió corregir su nombre' },
      AHORA,
    );
    expect(s.ok).toBe(true);
    if (!s.ok) return;
    const ins = buscarPorCodigo(s.estado, 'E-0003')!;
    expect(ins.versiones).toHaveLength(2);
    expect(JSON.stringify(ins.versiones[0])).toBe(original); // antecedente intacto
    expect(vigente(ins)).toMatchObject({ nombre: 'Camila Ruiz', franja: 'tarde', ordenEntrada: 3 });
    const aj = s.estado.ajustes[0];
    expect(aj).toMatchObject({ inscripcionId: cami.id, tipo: 'correccion', versionAnterior: 1, versionNueva: 2, autorizadoPor: 'Encargada del salón' });
    expect(s.estado.eventos.find((ev) => ev.id === aj.eventoId)?.tipo).toBe('InscripcionCorregida');
  });

  it('sin autorización o sin motivo la corrección se rechaza', () => {
    const e = fixtureColorLlenoAlisadoUnaPlaza();
    const id = buscarPorCodigo(e, 'E-0003')!.id;
    const base = { tipo: 'CORREGIR_INSCRIPCION' as const, revisionEsperada: e.revision, inscripcionId: id, cambios: { nombre: 'Otra' } };
    const a = ejecutar(e, { ...base, comandoId: 'a', autorizadoPor: '', motivo: 'algo' }, AHORA);
    const b = ejecutar(e, { ...base, comandoId: 'b', autorizadoPor: 'Encargada', motivo: '' }, AHORA);
    expect(a.ok).toBe(false);
    expect(b.ok).toBe(false);
    if (!a.ok) expect(a.rechazo.codigo).toBe('NO_AUTORIZADO');
  });

  it('cancelar libera la plaza y conserva el registro con su historial', () => {
    let e = estadoVacio(CATALOGO_PRUEBA);
    e = alta(e, datos('Ana', 'ana@example.com', 'color'), 'c1');
    const s = ejecutar(e, { tipo: 'CANCELAR_INSCRIPCION', comandoId: 'x', revisionEsperada: e.revision, inscripcionId: 'ins-0001', autorizadoPor: 'Encargada', motivo: 'Baja pedida' }, AHORA);
    if (!s.ok) throw new Error(s.rechazo.mensaje);
    expect(ocupadas(s.estado, 'color')).toBe(0);
    expect(s.estado.inscripciones).toHaveLength(1);
    expect(s.estado.inscripciones[0].versiones.map((v) => v.valores.estado)).toEqual(['activa', 'cancelada']);
  });
});
