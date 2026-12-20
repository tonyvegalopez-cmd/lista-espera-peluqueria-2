import { describe, expect, it } from 'vitest';
import { crearServicioApp } from '../src/app/servicioApp';
import { resumen } from '../src/dominio/consultas';
import { huella } from '../src/dominio/huella';
import { analizarCopia, crearCopia } from '../src/persistencia/copia';
import { almacenConFallos, almacenMemoria, CLAVES, type Almacen } from '../src/persistencia/repositorio';
import { AHORA, datos, generadorIds, relojFijo } from './apoyo';

function app(almacen: Almacen = almacenMemoria()) {
  return crearServicioApp({ almacen, reloj: relojFijo(), generarId: generadorIds() });
}

describe('Exportar copia JSON', () => {
  it('la copia concilia con sus registros: huella y resumen recalculados coinciden', () => {
    const a = app();
    const copia = JSON.parse(a.exportar());
    expect(copia.formato).toBe('kodarvia.lista-espera.copia');
    expect(copia.huella).toBe(huella(copia.estado));
    expect(copia.resumen).toEqual(resumen(copia.estado));
    expect(copia.resumen.totalActivas).toBe(9);
  });
});

describe('Restaurar copia (validar antes de confirmar)', () => {
  it('ida y vuelta: exportar, cambiar datos, restaurar → vuelven las inscripciones de la copia', () => {
    const a = app();
    const texto = a.exportar();
    a.editarBorrador(datos('Nora', 'nora@example.com', 'reflejos'));
    a.prepararRevision();
    a.confirmarBorrador();
    expect(a.obtenerEstado().inscripciones).toHaveLength(10);
    const revAntes = a.obtenerEstado().revision;

    const an = a.analizarRestauracion(texto);
    expect(an.ok).toBe(true);
    if (!an.ok) return;
    // Validar no escribe nada.
    expect(a.obtenerEstado().inscripciones).toHaveLength(10);
    const r = a.confirmarRestauracion(an);
    expect(r.ok).toBe(true);
    const e = a.obtenerEstado();
    expect(e.inscripciones).toHaveLength(9);
    expect(e.revision).toBeGreaterThan(revAntes); // invalida borradores y pestañas viejas
    expect(e.eventos.at(-1)?.tipo).toBe('EstadoRestaurado');
  });

  it.each([
    ['texto que no es JSON', () => '{roto'],
    ['JSON de otra app', () => JSON.stringify({ hola: 'mundo' })],
    ['copia editada a mano (la huella no coincide)', (t: string) => t.replace('Lucía Fernández', 'Lucía Hackeada')],
    ['copia truncada', (t: string) => t.slice(0, Math.floor(t.length / 2))],
  ])('rechaza %s y no restaura nada', (_n, mutar) => {
    const a = app();
    const foto = JSON.stringify(a.obtenerEstado());
    const an = a.analizarRestauracion(mutar(a.exportar()));
    expect(an.ok).toBe(false);
    if (!an.ok) expect(an.errores.length).toBeGreaterThan(0);
    expect(JSON.stringify(a.obtenerEstado())).toBe(foto);
  });

  it('rechaza una copia con huella recalculada pero con una lista por encima del tope (sin restauración parcial)', () => {
    const a = app();
    const copia = crearCopia(a.obtenerEstado(), AHORA);
    // Se fuerza una 4.ª inscripción activa en color completo (tope 3) moviendo a alguien de alisado.
    const ins = copia.estado.inscripciones.find((i) => i.codigo === 'E-0002')!;
    ins.versiones[0].valores.servicioId = 'color-completo';
    copia.huella = huella(copia.estado);
    copia.resumen = resumen(copia.estado);
    const an = analizarCopia(JSON.stringify(copia), a.obtenerEstado(), AHORA);
    expect(an.ok).toBe(false);
    if (!an.ok) expect(an.errores.join(' ')).toMatch(/color-completo tiene 4 inscripciones activas y su tope es 3/);
  });

  it('rechaza una copia cuyo resumen no concilia con sus registros', () => {
    const a = app();
    const copia = crearCopia(a.obtenerEstado(), AHORA);
    copia.resumen.totalActivas = 99;
    const an = analizarCopia(JSON.stringify(copia), a.obtenerEstado(), AHORA);
    expect(an.ok).toBe(false);
    if (!an.ok) expect(an.errores[0]).toContain('no concilia');
  });

  it('acepta un estado v1 y lo migra antes de restaurar', () => {
    const a = app();
    const v1 = { version: 1, inscripciones: [{ id: 'x1', codigo: 'E-0001', servicio: 'Balayage', nombre: 'Mía', email: 'mia@example.com', dias: ['viernes'], franja: 'tarde', fecha: '2026-09-01T10:00:00Z' }] };
    const an = a.analizarRestauracion(JSON.stringify(v1));
    expect(an.ok).toBe(true);
    if (an.ok) expect(an.origen).toBe('estado_v1');
  });

  it('si los datos cambiaron entre validar y confirmar, la restauración se rechaza', () => {
    const a = app();
    const an = a.analizarRestauracion(a.exportar());
    if (!an.ok) throw new Error('debía validar');
    a.editarBorrador(datos('Nora', 'nora@example.com', 'reflejos'));
    a.prepararRevision();
    a.confirmarBorrador();
    const r = a.confirmarRestauracion(an);
    expect(r).toMatchObject({ ok: false, tipo: 'revision_desactualizada' });
    expect(a.obtenerEstado().inscripciones).toHaveLength(10);
  });

  it('si falla el guardado al restaurar, el estado actual queda intacto', () => {
    const base = almacenMemoria();
    const almacen = almacenConFallos(base);
    const a = app(almacen);
    const antes = base.datos.get(CLAVES.estado);
    const an = a.analizarRestauracion(a.exportar());
    if (!an.ok) throw new Error('debía validar');
    almacen.fallar = true;
    const r = a.confirmarRestauracion(an);
    expect(r).toMatchObject({ ok: false, tipo: 'fallo_guardado' });
    expect(base.datos.get(CLAVES.estado)).toBe(antes);
  });
});
