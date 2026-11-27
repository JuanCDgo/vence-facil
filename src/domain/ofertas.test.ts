import { describe, expect, it } from 'vitest';
import {
  calcularOfertaLiquidacion,
  construirPayloadCobroQR,
  construirUrlWhatsApp,
  generarQrDataUrlOffline,
  generarTextoOfertaWhatsApp,
  puedeLiquidarLote,
} from './ofertas';

const EMOJI_REGEX = /\p{Extended_Pictographic}/u;

describe('regla bromatológica de liquidación', () => {
  it('permite ofertar solo lotes en estado critico o alerta, nunca vencido ni ok', () => {
    expect(puedeLiquidarLote('critico')).toBe(true);
    expect(puedeLiquidarLote('alerta')).toBe(true);
    expect(puedeLiquidarLote('vencido')).toBe(false);
    expect(puedeLiquidarLote('ok')).toBe(false);
  });
});

describe('cálculo de liquidación en ARS $', () => {
  const loteBase = { cantidad: 5, precioUnitario: 2000 };

  it('calcula descuentos porcentuales (-20%, -30%, -50%) con precisión', () => {
    const off20 = calcularOfertaLiquidacion(loteBase, '20');
    expect(off20.precioLiquidacionUnitario).toBe(1600);
    expect(off20.precioPromoCobro).toBe(1600);
    expect(off20.ahorroPorUnidad).toBe(400);
    expect(off20.recuperoTotalLote).toBe(8000);

    const off30 = calcularOfertaLiquidacion(loteBase, '30');
    expect(off30.precioLiquidacionUnitario).toBe(1400);
    expect(off30.recuperoTotalLote).toBe(7000);

    const off50 = calcularOfertaLiquidacion(loteBase, '50');
    expect(off50.precioLiquidacionUnitario).toBe(1000);
    expect(off50.recuperoTotalLote).toBe(5000);
  });

  it('calcula promo 2x1 correctamente para stock impar y par', () => {
    const promoImpar = calcularOfertaLiquidacion({ cantidad: 5, precioUnitario: 2000 }, '2x1');
    expect(promoImpar.precioPromoCobro).toBe(2000);
    expect(promoImpar.precioLiquidacionUnitario).toBe(1000);
    // 2 pares ($4.000) + 1 unidad suelta ($2.000) = $6.000
    expect(promoImpar.recuperoTotalLote).toBe(6000);

    const promoPar = calcularOfertaLiquidacion({ cantidad: 6, precioUnitario: 1500 }, '2x1');
    expect(promoPar.precioPromoCobro).toBe(1500);
    expect(promoPar.precioLiquidacionUnitario).toBe(750);
    expect(promoPar.recuperoTotalLote).toBe(4500);
  });
});

describe('generador de texto de oferta para WhatsApp (sin emojis)', () => {
  const lote = {
    producto: 'Yogur Ser Frutilla Sachet 900g',
    cantidad: 9,
    fechaVencimiento: '2026-11-30',
  };

  it('arma texto con *negrita*, viñetas • y 0 emojis para descuento porcentual y 2x1', () => {
    const oferta30 = calcularOfertaLiquidacion({ cantidad: 9, precioUnitario: 2100 }, '30');
    const texto30 = generarTextoOfertaWhatsApp(lote, oferta30, 'Almacen Don Pepe');

    expect(EMOJI_REGEX.test(texto30)).toBe(false);
    expect(texto30).toContain('*OFERTA DE LIQUIDACION - ALMACEN DON PEPE*');
    expect(texto30).toContain('*Yogur Ser Frutilla Sachet 900g*');
    expect(texto30).toContain('• Precio oferta: *$ 1.470*');
    expect(texto30).toContain('30/11/2026');

    const oferta2x1 = calcularOfertaLiquidacion({ cantidad: 9, precioUnitario: 2100 }, '2x1');
    const texto2x1 = generarTextoOfertaWhatsApp(lote, oferta2x1);

    expect(EMOJI_REGEX.test(texto2x1)).toBe(false);
    expect(texto2x1).toContain('• Promocion: *2x1*');
    expect(texto2x1).toContain('$ 2.100');
    expect(texto2x1).toContain('$ 1.050 c/u');
  });

  it('construye la URL oficial de api.whatsapp.com con encodeURIComponent', () => {
    const texto = '*OFERTA*\n• Item 1: $ 1.500';
    const url = construirUrlWhatsApp(texto);

    expect(url.startsWith('https://api.whatsapp.com/send?text=')).toBe(true);
    const decoded = decodeURIComponent(url.replace('https://api.whatsapp.com/send?text=', ''));
    expect(decoded).toBe(texto);
  });
});

describe('QR dinámico 100% offline con librería qrcode', () => {
  it('construye payload con alias/CBU y monto en ARS $', () => {
    const payload = construirPayloadCobroQR({
      aliasOCbu: 'mi.almacen.mp',
      monto: 1470,
      concepto: 'Yogur Ser (-30% OFF)',
    });

    expect(payload).toContain('ALIAS/CBU: mi.almacen.mp');
    expect(payload).toContain('MONTO: $ 1.470');
    expect(payload).toContain('CONCEPTO: Yogur Ser (-30% OFF)');
  });

  it('genera un data URL PNG real de forma offline sin llamadas externas', async () => {
    const payload = construirPayloadCobroQR({
      aliasOCbu: 'vence.facil.mp',
      monto: 2100,
    });
    const dataUrl = await generarQrDataUrlOffline(payload);

    expect(dataUrl.startsWith('data:image/png;base64,')).toBe(true);
    expect(dataUrl.length).toBeGreaterThan(200);
  });

  it('rechaza payloads vacíos con un error claro', async () => {
    await expect(generarQrDataUrlOffline('   ')).rejects.toThrow();
  });
});
