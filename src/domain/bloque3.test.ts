import { describe, expect, it } from 'vitest';
import { sanitizarIdentidad } from './identidad';
import type { LoteMercaderia } from './lotes';
import { calcularOfertaLiquidacion } from './ofertas';
import {
  construirDatosPlacaOferta,
  dividirTextoEnLineas,
  nombreArchivoPlaca,
} from './placaOferta';
import { nombreArchivoRespaldo, parsearRespaldo, serializarRespaldo } from './respaldo';

describe('identidad del comercio', () => {
  it('sanitiza campos y descarta logos que no sean data:image/', () => {
    const limpia = sanitizarIdentidad({
      nombre: 'Almacén Don Pepe',
      direccion: 'Av. San Martín 1450',
      logoBase64: 'javascript:alert(1)',
      aliasOCbu: 'donpepe.mp',
    });

    expect(limpia.nombre).toBe('Almacén Don Pepe');
    expect(limpia.direccion).toBe('Av. San Martín 1450');
    expect(limpia.logoBase64).toBe('');
    expect(limpia.aliasOCbu).toBe('donpepe.mp');
  });

  it('conserva logos válidos en base64', () => {
    const limpia = sanitizarIdentidad({
      nombre: 'Kiosco Sol',
      direccion: 'Belgrano 210',
      logoBase64: 'data:image/webp;base64,UklGRh4AAABXRUJQ',
      aliasOCbu: '',
    });

    expect(limpia.logoBase64).toBe('data:image/webp;base64,UklGRh4AAABXRUJQ');
  });
});

describe('respaldo JSON (exportar / importar)', () => {
  const lotesEjemplo: LoteMercaderia[] = [
    {
      id: 'lote-1',
      producto: 'Yogur Ser 900g',
      cantidad: 6,
      precioUnitario: 2100,
      fechaVencimiento: '2026-12-02',
      creadoEn: '2026-11-27',
    },
  ];

  it('serializa y reimporta identidad completa y lotes sin pérdida de datos', () => {
    const identidad = {
      nombre: 'Dietética Natural',
      direccion: 'Mitre 840, Local 2',
      logoBase64: 'data:image/png;base64,iVBORw0KGgo=',
      aliasOCbu: 'dietetica.natural.mp',
    };

    const json = serializarRespaldo(identidad, lotesEjemplo, '2026-11-27');
    const resultado = parsearRespaldo(json);

    expect(resultado.ok).toBe(true);
    if (resultado.ok) {
      expect(resultado.data.identidad).toEqual(identidad);
      expect(resultado.data.lotes).toEqual(lotesEjemplo);
      expect(resultado.data.exportadoEn).toBe('2026-11-27');
    }
    expect(nombreArchivoRespaldo('2026-11-27')).toBe('vence-facil-respaldo-2026-11-27.json');
  });

  it('rechaza JSON corrupto o sin lista de lotes', () => {
    expect(parsearRespaldo('{ roto').ok).toBe(false);
    expect(parsearRespaldo('{"identidad":{}}').ok).toBe(false);
  });
});

describe('placa vertical 9:16 para Historias y Estados', () => {
  it('arma los datos de la placa incluyendo nombre y dirección del local', () => {
    const lote = {
      producto: 'Yogur Ser Frutilla Sachet 900g',
      cantidad: 8,
      fechaVencimiento: '2026-12-01',
    };
    const oferta = calcularOfertaLiquidacion({ cantidad: 8, precioUnitario: 2000 }, '30');
    const datos = construirDatosPlacaOferta(lote, oferta, {
      nombre: 'Almacén Don Pepe',
      direccion: 'Av. Rivadavia 3210',
      logoBase64: 'data:image/png;base64,abc',
    });

    expect(datos.nombreComercio).toBe('Almacén Don Pepe');
    expect(datos.direccionComercio).toBe('Av. Rivadavia 3210');
    expect(datos.etiquetaPromo).toBe('-30% OFF');
    expect(datos.precioPrincipal).toBe('$ 1.400');
    expect(datos.precioAnterior).toBe('Antes $ 2.000');
    expect(datos.lineaVencimiento).toContain('01/12/2026');
  });

  it('divide textos largos en líneas equilibradas y genera nombre de archivo limpio', () => {
    const lineas = dividirTextoEnLineas('Galletitas Integrales Granola Mix Dietetica 400g', 20, 3);
    expect(lineas.length).toBeGreaterThan(1);
    expect(lineas.length).toBeLessThanOrEqual(3);

    expect(nombreArchivoPlaca('Yogur Frutilla 900g', '-30% OFF')).toBe(
      'oferta-yogur-frutilla-900g-30-off.png'
    );
  });
});
