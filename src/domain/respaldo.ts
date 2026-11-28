import {
  sanitizarCatalogoCodigos,
  type CatalogoCodigos,
} from './catalogoCodigos';
import { obtenerHoyArgentinaISO, parseMoneyAr, type LoteMercaderia } from './lotes';
import { sanitizarIdentidad, type IdentidadComercio } from './identidad';

export interface RespaldoVenceFacil {
  version: 1;
  app: 'vence-facil';
  exportadoEn: string;
  identidad: IdentidadComercio;
  lotes: LoteMercaderia[];
  catalogoCodigos: CatalogoCodigos;
}

export type ResultadoImportacion =
  | { ok: true; data: RespaldoVenceFacil }
  | { ok: false; error: string };

export function serializarRespaldo(
  identidad: IdentidadComercio,
  lotes: readonly LoteMercaderia[],
  exportadoEn: string = obtenerHoyArgentinaISO(),
  catalogoCodigos: CatalogoCodigos = {}
): string {
  const payload: RespaldoVenceFacil = {
    version: 1,
    app: 'vence-facil',
    exportadoEn,
    identidad: sanitizarIdentidad(identidad),
    lotes: [...lotes],
    catalogoCodigos: sanitizarCatalogoCodigos(catalogoCodigos),
  };
  return JSON.stringify(payload, null, 2);
}

export function nombreArchivoRespaldo(fechaISO: string = obtenerHoyArgentinaISO()): string {
  const limpia = /^\d{4}-\d{2}-\d{2}$/.test(fechaISO) ? fechaISO : 'backup';
  return `vence-facil-respaldo-${limpia}.json`;
}

export function parsearRespaldo(rawJson: string): ResultadoImportacion {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson) as unknown;
  } catch {
    return { ok: false, error: 'El archivo no es un JSON válido.' };
  }

  if (typeof parsed !== 'object' || parsed === null) {
    return { ok: false, error: 'El respaldo tiene un formato inválido.' };
  }

  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(obj.lotes)) {
    return { ok: false, error: 'El archivo no contiene una lista de lotes válida.' };
  }

  const hoy = obtenerHoyArgentinaISO();
  const lotesValidos: LoteMercaderia[] = [];

  for (let i = 0; i < obj.lotes.length; i += 1) {
    const item = obj.lotes[i];
    if (typeof item !== 'object' || item === null) continue;
    const l = item as Record<string, unknown>;

    const producto = typeof l.producto === 'string' ? l.producto.trim() : '';
    const fecha = typeof l.fechaVencimiento === 'string' ? l.fechaVencimiento.trim() : '';
    const cantidadRaw = typeof l.cantidad === 'number' ? Math.floor(l.cantidad) : 0;
    const precio =
      typeof l.precioUnitario === 'number' || typeof l.precioUnitario === 'string'
        ? parseMoneyAr(l.precioUnitario)
        : 0;

    if (!producto || !/^\d{4}-\d{2}-\d{2}$/.test(fecha) || cantidadRaw <= 0 || precio <= 0) {
      continue;
    }

    lotesValidos.push({
      id: typeof l.id === 'string' && l.id.trim() ? l.id.trim() : `imp-${Date.now()}-${i}`,
      producto,
      cantidad: cantidadRaw,
      precioUnitario: precio,
      fechaVencimiento: fecha,
      creadoEn:
        typeof l.creadoEn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(l.creadoEn)
          ? l.creadoEn
          : hoy,
    });
  }

  const identidad = sanitizarIdentidad(obj.identidad);
  const catalogoCodigos = sanitizarCatalogoCodigos(obj.catalogoCodigos);
  const exportadoEn =
    typeof obj.exportadoEn === 'string' && obj.exportadoEn.trim() ? obj.exportadoEn.trim() : hoy;

  return {
    ok: true,
    data: {
      version: 1,
      app: 'vence-facil',
      exportadoEn,
      identidad,
      lotes: lotesValidos,
      catalogoCodigos,
    },
  };
}
