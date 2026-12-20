import { describe, expect, it } from 'vitest';
import { crearServicioApp, MENSAJE_FALLO_GUARDADO } from '../src/app/servicioApp';
import { CATALOGO } from '../src/dominio/catalogo';
import { plazasRestantes, resumen } from '../src/dominio/consultas';
import { validarEstado } from '../src/dominio/integridad';
import { migrarV1aV2 } from '../src/persistencia/migracion';
import { almacenConFallos, almacenMemoria, CLAVES, crearRepositorio, type Almacen } from '../src/persistencia/repositorio';
import { AHORA, datos, generadorIds, relojFijo } from './apoyo';

function app(almacen: Almacen) {
  return crearServicioApp({ almacen, reloj: relojFijo(), generarId: generadorIds() });
}

const V1_VALIDO = {
  version: 1,
  inscripciones: [
    { id: 'legacy-a', codigo: 'E-0002', servicio: 'Alisado sin formol', nombre: 'Rosa Paz', email: 'Rosa@Example.com', dias: ['martes', 'sábado'], franja: 'mañana', comentario: '', fecha: '2026-10-02T12:00:00Z' },
    { id: 'legacy-b', codigo: 'E-0001', servicio: 'Color completo', nombre: 'Inés Sol', email: 'ines@example.com', dias: ['jueves'], franja: 'tarde', fecha: '2026-10-01T12:00:00Z' },
    { id: 'legacy-c', codigo: 'E-0005', servicio: 'alisado sin formol', nombre: 'Eva Luz', email: 'eva@example.com', dias: ['miercoles'], franja: 'tarde', fecha: '2026-10-01T09:00:00Z' },
  ],
};

describe('Datos sintéticos de la primera apertura', () => {
  it('carga los cinco servicios y nueve inscripciones E-0001 a E-0009 con emails de example.com', () => {
    const a = app(almacenMemoria());
    const e = a.obtenerEstado();
    expect(a.obtenerCarga().origen).toBe('semilla');
    expect(e.catalogo.servicios).toHaveLength(5);
    expect(e.inscripciones.map((i) => i.codigo)).toEqual(['E-0001', 'E-0002', 'E-0003', 'E-0004', 'E-0005', 'E-0006', 'E-0007', 'E-0008', 'E-0009']);
    expect(e.inscripciones.every((i) => i.versiones[0].valores.email.endsWith('@example.com'))).toBe(true);
    expect(validarEstado(e)).toEqual([]);
    // Reparto de la demo: color completo lleno y una plaza en alisado.
    expect(plazasRestantes(e, 'color-completo')).toBe(0);
    expect(plazasRestantes(e, 'alisado')).toBe(1);
  });

  it('el reto se puede reproducir con los datos de la demo (mover E-0002 de alisado a color)', () => {
    const a = app(almacenMemoria());
    const antes = JSON.stringify(a.obtenerEstado());
    const ins = a.obtenerEstado().inscripciones.find((i) => i.codigo === 'E-0002')!;
    const r = a.ejecutarComando({ tipo: 'CAMBIAR_SERVICIO', comandoId: 'm', revisionEsperada: a.obtenerEstado().revision, inscripcionId: ins.id, servicioDestinoId: 'color-completo', solicitadoPor: 'martina.gomez@example.com' });
    expect(r.ok).toBe(false);
    if (!r.ok && r.tipo === 'rechazo') expect(r.rechazo.codigo).toBe('CUPO_AGOTADO');
    expect(JSON.stringify(a.obtenerEstado())).toBe(antes);
  });
});

describe('Persistencia en localStorage', () => {
  it('después de recargar, las inscripciones y los lugares restantes siguen iguales', () => {
    const almacen = almacenMemoria();
    const a1 = app(almacen);
    a1.editarBorrador(datos('Nora Vidal', 'nora@example.com', 'reflejos', { dias: ['vie'] }));
    a1.prepararRevision();
    const r = a1.confirmarBorrador();
    expect(r.ok).toBe(true);
    const a2 = app(almacen); // "recarga"
    expect(a2.obtenerCarga().origen).toBe('existente');
    expect(a2.obtenerEstado()).toEqual(a1.obtenerEstado());
    expect(resumen(a2.obtenerEstado())).toEqual(resumen(a1.obtenerEstado()));
  });

  it('el borrador tiene id temporal, versión de catálogo y fecha, y no ocupa plaza ni consume numeración', () => {
    const a = app(almacenMemoria());
    const antes = a.obtenerEstado();
    const b = a.editarBorrador(datos('Nora', 'nora@example.com', 'reflejos'));
    expect(b.idTemporal).toMatch(/^tmp-/);
    expect(b.versionCatalogo).toBe(CATALOGO.version);
    expect(b.actualizadoEn).toBe(AHORA);
    expect(a.obtenerEstado()).toBe(antes);
    expect(a.obtenerEstado().secuenciaCodigo).toBe(9);
    expect(plazasRestantes(a.obtenerEstado(), 'reflejos')).toBe(plazasRestantes(antes, 'reflejos'));
  });

  it('confirmar dos veces el mismo borrador guarda una sola vez', () => {
    const almacen = almacenMemoria();
    const a = app(almacen);
    a.editarBorrador(datos('Nora', 'nora@example.com', 'reflejos'));
    const b = a.prepararRevision();
    const r1 = a.ejecutarComando({ tipo: 'CONFIRMAR_INSCRIPCION', comandoId: b.comandoId, revisionEsperada: b.revisionBase, versionCatalogo: b.versionCatalogo, idTemporal: b.idTemporal, datos: b.datos });
    const r2 = a.ejecutarComando({ tipo: 'CONFIRMAR_INSCRIPCION', comandoId: b.comandoId, revisionEsperada: b.revisionBase, versionCatalogo: b.versionCatalogo, idTemporal: b.idTemporal, datos: b.datos });
    expect(r1.ok && r2.ok).toBe(true);
    if (r1.ok && r2.ok) {
      expect(r2.repetido).toBe(true);
      expect(r2.resultado).toEqual(r1.resultado);
    }
    expect(a.obtenerEstado().inscripciones).toHaveLength(10);
  });

  it('un fallo real del adaptador de guardado conserva el estado confirmado y el borrador', () => {
    const base = almacenMemoria();
    const almacen = almacenConFallos(base);
    const a = app(almacen);
    a.editarBorrador(datos('Nora', 'nora@example.com', 'reflejos'));
    a.prepararRevision();
    const estadoAntes = a.obtenerEstado();
    const guardadoAntes = base.datos.get(CLAVES.estado);

    almacen.fallar = true; // setItem lanza QuotaExceededError, como el navegador
    const r = a.confirmarBorrador();

    expect(r).toEqual({ ok: false, tipo: 'fallo_guardado', mensaje: MENSAJE_FALLO_GUARDADO });
    expect(a.obtenerEstado()).toBe(estadoAntes); // memoria intacta
    expect(base.datos.get(CLAVES.estado)).toBe(guardadoAntes); // almacenamiento intacto
    expect(a.obtenerBorrador()?.datos.nombre).toBe('Nora'); // lo escrito no se pierde

    almacen.fallar = false; // se resuelve el problema y se reintenta con el MISMO comando
    const r2 = a.confirmarBorrador();
    expect(r2.ok).toBe(true);
    if (r2.ok) expect(r2.resultado).toMatchObject({ codigo: 'E-0010' });
    expect(a.obtenerBorrador()).toBeNull();
  });

  it('si localStorage tiene basura en la clave de la app, no la sobrescribe y entra en modo protegido', () => {
    const almacen = almacenMemoria({ [CLAVES.estado]: '{"esto": "no es un estado"' });
    const a = app(almacen);
    expect(a.obtenerCarga().origen).toBe('danado');
    expect(a.estaBloqueado()).toBe(true);
    a.editarBorrador(datos('Nora', 'nora@example.com', 'reflejos'));
    a.prepararRevision();
    const r = a.confirmarBorrador();
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.tipo).toBe('bloqueado');
    expect(almacen.datos.get(CLAVES.estado)).toBe('{"esto": "no es un estado"');
  });

  it('reiniciar la demo borra solo las claves de esta app', () => {
    const almacen = almacenMemoria({ 'otra-app.token': 'xyz', 'carrito': '[1,2]' });
    const a = app(almacen);
    a.vaciarLista('alisado');
    a.reiniciarDemo();
    expect(almacen.datos.get('otra-app.token')).toBe('xyz');
    expect(almacen.datos.get('carrito')).toBe('[1,2]');
    expect(plazasRestantes(a.obtenerEstado(), 'alisado')).toBe(1);
  });

  it('vaciar y llenar una lista (herramientas de prueba) dejan historial y respetan el tope', () => {
    const a = app(almacenMemoria());
    expect(a.vaciarLista('color-completo')).toBe(3);
    expect(plazasRestantes(a.obtenerEstado(), 'color-completo')).toBe(3);
    expect(a.llenarLista('reflejos')).toBe(5);
    expect(plazasRestantes(a.obtenerEstado(), 'reflejos')).toBe(0);
    expect(validarEstado(a.obtenerEstado())).toEqual([]);
  });
});

describe('Migración v1 → v2', () => {
  it('una migración válida preserva ids y códigos y deduce el orden de la fila por fecha', () => {
    const m = migrarV1aV2(V1_VALIDO, CATALOGO, AHORA);
    expect(m.ok).toBe(true);
    if (!m.ok) return;
    const e = m.estado;
    expect(e.schemaVersion).toBe(2);
    expect(e.inscripciones.map((i) => [i.id, i.codigo])).toEqual([
      ['legacy-b', 'E-0001'],
      ['legacy-a', 'E-0002'],
      ['legacy-c', 'E-0005'],
    ]);
    expect(e.secuenciaCodigo).toBe(5); // el próximo código será E-0006: no se reutilizan números
    const a = e.inscripciones.find((i) => i.id === 'legacy-a')!.versiones[0].valores;
    expect(a).toMatchObject({ servicioId: 'alisado', dias: ['mar', 'sab'], franja: 'manana', emailNormalizado: 'rosa@example.com' });
    // Eva entró antes (09:00) que Rosa (12:00 del día siguiente) en alisado.
    const ordenAlisado = e.inscripciones.filter((i) => i.versiones[0].valores.servicioId === 'alisado').sort((x, y) => x.versiones[0].valores.ordenEntrada - y.versiones[0].valores.ordenEntrada).map((i) => i.id);
    expect(ordenAlisado).toEqual(['legacy-c', 'legacy-a']);
    expect(e.eventos[0].tipo).toBe('EstadoMigrado');
    expect(validarEstado(e)).toEqual([]);
  });

  it('el repositorio migra la clave v1 al abrir, escribe v2 y deja la v1 sin tocar', () => {
    const textoV1 = JSON.stringify(V1_VALIDO);
    const almacen = almacenMemoria({ [CLAVES.v1]: textoV1 });
    const a = app(almacen);
    expect(a.obtenerCarga().origen).toBe('migrado_v1');
    expect(almacen.datos.get(CLAVES.v1)).toBe(textoV1);
    expect(JSON.parse(almacen.datos.get(CLAVES.estado)!).inscripciones).toHaveLength(3);
  });

  it('una v1 con un solo registro inválido no migra nada (ni parcialmente)', () => {
    const roto = { ...V1_VALIDO, inscripciones: [...V1_VALIDO.inscripciones, { id: 'legacy-d', codigo: 'E-0006', servicio: 'Permanente', nombre: 'Zoe', email: 'zoe@example.com', dias: ['martes'], franja: 'tarde', fecha: '2026-10-03T12:00:00Z' }] };
    const m = migrarV1aV2(roto, CATALOGO, AHORA);
    expect(m.ok).toBe(false);
    if (!m.ok) expect(m.errores.join(' ')).toContain('«Permanente» no existe');
    const almacen = almacenMemoria({ [CLAVES.v1]: JSON.stringify(roto) });
    const a = app(almacen);
    expect(a.estaBloqueado()).toBe(true);
    expect(almacen.datos.has(CLAVES.estado)).toBe(false);
  });

  it('una v1 que excede el tope de una lista o duplica un email en un servicio se rechaza', () => {
    const dup = { version: 1, inscripciones: [V1_VALIDO.inscripciones[0], { ...V1_VALIDO.inscripciones[0], id: 'otro', codigo: 'E-0009', email: ' rosa@EXAMPLE.com' }] };
    expect(migrarV1aV2(dup, CATALOGO, AHORA).ok).toBe(false);
  });
});

describe('Catálogo', () => {
  it('si cambia el catálogo del código y es compatible, se aplica al abrir', () => {
    const almacen = almacenMemoria();
    app(almacen);
    const nuevo = { ...CATALOGO, version: CATALOGO.version + 1, servicios: CATALOGO.servicios.map((s) => (s.id === 'reflejos' ? { ...s, precioEjemplo: 50000 } : s)) };
    const repo = crearRepositorio(almacen, nuevo, () => AHORA);
    const c = repo.cargar();
    expect(c.origen).toBe('catalogo_actualizado');
    expect(c.estado.catalogo.version).toBe(CATALOGO.version + 1);
  });

  it('si el catálogo nuevo baja un tope por debajo de las inscripciones activas, se mantiene el anterior y avisa', () => {
    const almacen = almacenMemoria();
    app(almacen);
    const nuevo = { ...CATALOGO, version: CATALOGO.version + 1, servicios: CATALOGO.servicios.map((s) => (s.id === 'color-completo' ? { ...s, tope: 1 } : s)) };
    const c = crearRepositorio(almacen, nuevo, () => AHORA).cargar();
    expect(c.estado.catalogo.version).toBe(CATALOGO.version);
    expect(c.avisos[0]).toContain('no es compatible');
  });
});
