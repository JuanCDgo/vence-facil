import { describe, expect, it } from 'vitest';
import {
  formatearSugerenciaOpenFoodFacts,
  normalizarCodigoBarras,
  registrarProductoEnCatalogo,
  sanitizarCatalogoCodigos,
} from './catalogoCodigos';
import { parsearRespaldo, serializarRespaldo } from './respaldo';

describe('memoria local de códigos de barras', () => {
  it('normaliza códigos EAN-8 / EAN-13 y descarta basura', () => {
    expect(normalizarCodigoBarras(' 7790742-331502 ')).toBe('7790742331502');
    expect(normalizarCodigoBarras('123')).toBe('');
    expect(normalizarCodigoBarras('hola mundo!')).toBe('');
  });

  it('memoriza código -> nombre + último precio y actualiza si vuelve a cargarse', () => {
    const paso1 = registrarProductoEnCatalogo(
      {},
      {
        codigo: '7790742331502',
        producto: 'Leche La Serenísima 1L',
        precioUnitario: 1650,
        hoyISO: '2026-11-27',
      }
    );

    expect(paso1['7790742331502']?.producto).toBe('Leche La Serenísima 1L');
    expect(paso1['7790742331502']?.ultimoPrecio).toBe(1650);

    const paso2 = registrarProductoEnCatalogo(paso1, {
      codigo: '7790742331502',
      producto: 'Leche La Serenísima Entera 1L',
      precioUnitario: 1800,
      hoyISO: '2026-11-28',
    });

    expect(paso2['7790742331502']?.ultimoPrecio).toBe(1800);
    expect(paso2['7790742331502']?.actualizadoEn).toBe('2026-11-28');
  });

  it('formatea sugerencia de Open Food Facts sin duplicar marca ni cantidad', () => {
    const sugerido = formatearSugerenciaOpenFoodFacts({
      status: 1,
      product: {
        product_name_es: 'Yogur Bebible Frutilla',
        brands: 'Ser, Danone',
        quantity: '900 g',
      },
    });
    expect(sugerido).toBe('Ser Yogur Bebible Frutilla 900 g');

    expect(formatearSugerenciaOpenFoodFacts({ status: 0 })).toBeNull();
  });

  it('incluye y restaura catalogoCodigos en el respaldo JSON manteniendo compatibilidad', () => {
    const catalogo = sanitizarCatalogoCodigos({
      '7791234567890': {
        codigo: '7791234567890',
        producto: 'Alfajor Triple Terrabusi',
        ultimoPrecio: 1250,
        actualizadoEn: '2026-11-27',
      },
    });

    const json = serializarRespaldo(
      { nombre: 'Kiosco Sol', direccion: 'Mitre 100', logoBase64: '', aliasOCbu: '' },
      [],
      '2026-11-27',
      catalogo
    );
    const parsed = parsearRespaldo(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.catalogoCodigos['7791234567890']?.producto).toBe(
        'Alfajor Triple Terrabusi'
      );
    }
  });
});
