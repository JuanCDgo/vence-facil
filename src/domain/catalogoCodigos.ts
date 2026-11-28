import { obtenerHoyArgentinaISO, parseMoneyAr } from './lotes';

export interface ProductoMemorizado {
  codigo: string;
  producto: string;
  ultimoPrecio: number;
  actualizadoEn: string;
}

export type CatalogoCodigos = Record<string, ProductoMemorizado>;

export const CATALOGO_CODIGOS_STORAGE_KEY = 'vence_facil_codigos_v1';

/**
 * Normaliza un código de barras escaneado (EAN-8, EAN-13, UPC-A, Code128).
 * Devuelve '' si no cumple un formato mínimo razonable (6 a 24 caracteres alfanuméricos).
 */
export function normalizarCodigoBarras(raw: string): string {
  const limpio = raw.trim().replace(/[\s-]+/g, '').toUpperCase();
  if (!/^[A-Z0-9]{6,24}$/.test(limpio)) return '';
  return limpio;
}

export function sanitizarCatalogoCodigos(raw: unknown): CatalogoCodigos {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return {};
  }

  const hoy = obtenerHoyArgentinaISO();
  const resultado: CatalogoCodigos = {};

  for (const [clave, valor] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof valor !== 'object' || valor === null) continue;
    const item = valor as Record<string, unknown>;
    const codigo = normalizarCodigoBarras(
      typeof item.codigo === 'string' ? item.codigo : clave
    );
    const producto = typeof item.producto === 'string' ? item.producto.trim().slice(0, 80) : '';
    const ultimoPrecio =
      typeof item.ultimoPrecio === 'number' || typeof item.ultimoPrecio === 'string'
        ? parseMoneyAr(item.ultimoPrecio)
        : 0;

    if (!codigo || producto.length < 2 || ultimoPrecio <= 0) continue;

    resultado[codigo] = {
      codigo,
      producto,
      ultimoPrecio,
      actualizadoEn:
        typeof item.actualizadoEn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.actualizadoEn)
          ? item.actualizadoEn
          : hoy,
    };
  }

  return resultado;
}

export function leerCatalogoCodigos(): CatalogoCodigos {
  try {
    const raw = localStorage.getItem(CATALOGO_CODIGOS_STORAGE_KEY);
    if (!raw) return {};
    return sanitizarCatalogoCodigos(JSON.parse(raw) as unknown);
  } catch {
    return {};
  }
}

export function guardarCatalogoCodigos(catalogo: CatalogoCodigos): void {
  try {
    localStorage.setItem(CATALOGO_CODIGOS_STORAGE_KEY, JSON.stringify(catalogo));
  } catch {
    // Ignorar si el almacenamiento del navegador está bloqueado
  }
}

export function registrarProductoEnCatalogo(
  catalogo: CatalogoCodigos,
  datos: {
    codigo: string;
    producto: string;
    precioUnitario: number;
    hoyISO?: string;
  }
): CatalogoCodigos {
  const codigo = normalizarCodigoBarras(datos.codigo);
  const producto = datos.producto.trim().slice(0, 80);
  const precio = parseMoneyAr(datos.precioUnitario);

  if (!codigo || producto.length < 2 || precio <= 0) {
    return catalogo;
  }

  return {
    ...catalogo,
    [codigo]: {
      codigo,
      producto,
      ultimoPrecio: precio,
      actualizadoEn: datos.hoyISO ?? obtenerHoyArgentinaISO(),
    },
  };
}

interface OpenFoodFactsResponse {
  status?: number;
  product?: {
    product_name_es?: string;
    product_name?: string;
    brands?: string;
    quantity?: string;
  };
}

/**
 * Formatea la respuesta cruda de Open Food Facts en un nombre limpio para mostrador.
 */
export function formatearSugerenciaOpenFoodFacts(data: OpenFoodFactsResponse): string | null {
  if (data.status !== 1 || !data.product) return null;
  const nombreBase = (data.product.product_name_es || data.product.product_name || '').trim();
  if (!nombreBase) return null;

  const marcaPrincipal = (data.product.brands || '').split(',')[0]?.trim() ?? '';
  const cantidad = (data.product.quantity || '').trim();

  const partes: string[] = [];
  if (
    marcaPrincipal &&
    !nombreBase.toLowerCase().includes(marcaPrincipal.toLowerCase())
  ) {
    partes.push(marcaPrincipal);
  }
  partes.push(nombreBase);
  if (cantidad && !nombreBase.toLowerCase().includes(cantidad.toLowerCase())) {
    partes.push(cantidad);
  }

  return partes.join(' ').replace(/\s+/g, ' ').trim().slice(0, 80) || null;
}

/**
 * Consulta gratuita y opcional a Open Food Facts cuando el código es nuevo y hay conexión.
 * Si no hay internet o tarda más de 3.5s, devuelve null silenciosamente sin frenar la carga.
 */
export async function buscarSugerenciaOnline(codigoRaw: string): Promise<string | null> {
  const codigo = normalizarCodigoBarras(codigoRaw);
  if (!codigo || !/^\d{8,14}$/.test(codigo)) return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;

  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), 3500);

  try {
    const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(codigo)}.json?fields=product_name,product_name_es,brands,quantity`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const json = (await res.json()) as OpenFoodFactsResponse;
    return formatearSugerenciaOpenFoodFacts(json);
  } catch {
    return null;
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}
