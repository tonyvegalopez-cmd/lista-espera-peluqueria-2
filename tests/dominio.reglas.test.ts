import { describe, expect, it } from 'vitest';
import { lugarEnFila, plazasRestantes, resumen } from '../src/dominio/consultas';
import { ejecutar, estadoVacio } from '../src/dominio/motor';
import { normalizarEmail, validarFormulario } from '../src/dominio/validacion';
import { AHORA, CATALOGO_PRUEBA, alta, datos } from './apoyo';

describe('Validación del formulario', () => {
  it('marca cada campo inválido con su mensaje', () => {
    const { errores, limpios } = validarFormulario(
      { nombre: 'A', email: 'sin-arroba', servicioId: '', dias: [], franja: '', comentario: 'x'.repeat(301) },
      CATALOGO_PRUEBA,
    );
    expect(limpios).toBeNull();
    expect(Object.keys(errores).sort()).toEqual(['comentario', 'dias', 'email', 'franja', 'nombre', 'servicioId']);
  });

  it('acepta los límites exactos: nombre de 2 y de 60, comentario de 300', () => {
    for (const nombre of ['Al', 'N'.repeat(60)]) {
      const r = validarFormulario(datos(nombre, 'a@b.co', 'color', { comentario: 'c'.repeat(300) }), CATALOGO_PRUEBA);
      expect(r.errores).toEqual({});
    }
    expect(validarFormulario(datos('N'.repeat(61), 'a@b.co', 'color'), CATALOGO_PRUEBA).errores.nombre).toBeTruthy();
  });

  it('solo admite días de martes a sábado y franja mañana o tarde', () => {
    expect(validarFormulario(datos('Ana', 'a@b.co', 'color', { dias: ['lun'] }), CATALOGO_PRUEBA).errores.dias).toBeTruthy();
    expect(validarFormulario(datos('Ana', 'a@b.co', 'color', { franja: 'noche' }), CATALOGO_PRUEBA).errores.franja).toBeTruthy();
  });

  it('normaliza el email sin espacios y en minúsculas', () => {
    expect(normalizarEmail('  Ana.Perez @Example.COM ')).toBe('ana.perez@example.com');
  });
});

describe('Cupos, códigos y lugar en la fila', () => {
  it('las plazas restantes bajan apenas se confirma una inscripción', () => {
    let e = estadoVacio(CATALOGO_PRUEBA);
    expect(plazasRestantes(e, 'color')).toBe(2);
    e = alta(e, datos('Ana', 'ana@example.com', 'color'), 'c1');
    expect(plazasRestantes(e, 'color')).toBe(1);
  });

  it('el código E es global y el lugar en la fila es por servicio', () => {
    let e = estadoVacio(CATALOGO_PRUEBA);
    e = alta(e, datos('Ana', 'ana@example.com', 'color'), 'c1');
    e = alta(e, datos('Bea', 'bea@example.com', 'alisado'), 'c2');
    const s = ejecutar(e, { tipo: 'CONFIRMAR_INSCRIPCION', comandoId: 'c3', revisionEsperada: e.revision, versionCatalogo: 7, idTemporal: 't3', datos: datos('Cami', 'cami@example.com', 'color') }, AHORA);
    expect(s.ok).toBe(true);
    if (!s.ok) return;
    expect(s.resultado).toMatchObject({ tipo: 'INSCRIPCION_CONFIRMADA', codigo: 'E-0003', lugarEnFila: 2, plazasRestantes: 0 });
    expect(lugarEnFila(s.estado, 'ins-0002')).toBe(1);
  });

  it('una lista que llega al tope rechaza nuevas inscripciones con «Lista completa»', () => {
    let e = estadoVacio(CATALOGO_PRUEBA);
    e = alta(e, datos('Ana', 'ana@example.com', 'color'), 'c1');
    e = alta(e, datos('Bea', 'bea@example.com', 'color'), 'c2');
    const s = ejecutar(e, { tipo: 'CONFIRMAR_INSCRIPCION', comandoId: 'c3', revisionEsperada: e.revision, versionCatalogo: 7, idTemporal: 't', datos: datos('Cami', 'cami@example.com', 'color') }, AHORA);
    expect(s.ok).toBe(false);
    if (s.ok) return;
    expect(s.rechazo.codigo).toBe('CUPO_AGOTADO');
    expect(s.rechazo.campos?.servicioId).toBe('Lista completa');
    expect(s.estado.secuenciaCodigo).toBe(2); // no se consumió numeración
  });

  it('el mismo email no se anota dos veces en el mismo servicio (sin espacios y en minúsculas)', () => {
    let e = estadoVacio(CATALOGO_PRUEBA);
    e = alta(e, datos('Ana', 'ana@example.com', 'color'), 'c1');
    const s = ejecutar(e, { tipo: 'CONFIRMAR_INSCRIPCION', comandoId: 'c2', revisionEsperada: e.revision, versionCatalogo: 7, idTemporal: 't', datos: datos('Ana bis', ' ANA@Example.com ', 'color') }, AHORA);
    expect(s.ok).toBe(false);
    if (!s.ok) expect(s.rechazo.codigo).toBe('EMAIL_DUPLICADO');
    // En otro servicio sí puede.
    expect(() => alta(e, datos('Ana', 'ANA@example.com', 'alisado'), 'c3')).not.toThrow();
  });

  it('un rechazo no consume numeración: el siguiente alta recibe el código siguiente al último emitido', () => {
    let e = estadoVacio(CATALOGO_PRUEBA);
    e = alta(e, datos('Ana', 'ana@example.com', 'color'), 'c1');
    const r = ejecutar(e, { tipo: 'CONFIRMAR_INSCRIPCION', comandoId: 'c2', revisionEsperada: e.revision, versionCatalogo: 7, idTemporal: 't', datos: datos('X', 'mal', 'color') }, AHORA);
    expect(r.ok).toBe(false);
    e = alta(e, datos('Bea', 'bea@example.com', 'color'), 'c3');
    expect(e.inscripciones.map((i) => i.codigo)).toEqual(['E-0001', 'E-0002']);
  });
});

describe('Indicadores', () => {
  it('no muestra 0 % cuando no hay inscripciones en un servicio', () => {
    let e = estadoVacio(CATALOGO_PRUEBA);
    e = alta(e, datos('Ana', 'ana@example.com', 'color'), 'c1');
    const r = resumen(e);
    expect(r.porServicio.find((s) => s.servicioId === 'color')!.ocupacionPct).toBe(50);
    expect(r.porServicio.find((s) => s.servicioId === 'alisado')!.ocupacionPct).toBeNull();
    expect(resumen(estadoVacio(CATALOGO_PRUEBA)).ultimoCodigo).toBeNull();
  });

  it('el resumen concilia con los registros', () => {
    let e = estadoVacio(CATALOGO_PRUEBA);
    e = alta(e, datos('Ana', 'ana@example.com', 'color'), 'c1');
    e = alta(e, datos('Bea', 'bea@example.com', 'alisado'), 'c2');
    const r = resumen(e);
    expect(r.totalActivas).toBe(r.porServicio.reduce((a, s) => a + s.activas, 0));
    expect(r.totalInscripciones).toBe(e.inscripciones.length);
    expect(r.ultimoCodigo).toBe('E-0002');
  });
});
