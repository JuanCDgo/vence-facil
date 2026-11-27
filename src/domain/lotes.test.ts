import { describe, expect, it } from 'vitest';
import {
  calcularResumenRiesgo,
  evaluarLote,
  formatMoneyAr,
  ordenarLotesPorUrgencia,
  parseMoneyAr,
  sumarDiasISO,
  type LoteMercaderia,
} from './lotes';

describe('parseMoneyAr & formatMoneyAr (formato argentino ARS)', () => {
  it('parsea miles con punto y decimales con coma sin dar NaN', () => {
    expect(parseMoneyAr('1.800')).toBe(1800);
    expect(parseMoneyAr('12.500,50')).toBe(12500.5);
    expect(parseMoneyAr('$ 3.400')).toBe(3400);
    expect(parseMoneyAr('abc')).toBe(0);
    expect(parseMoneyAr('-500')).toBe(0);
    expect(parseMoneyAr('')).toBe(0);
  });

  it('formatea montos en pesos argentinos con punto de miles', () => {
    expect(formatMoneyAr(18900)).toBe('$ 18.900');
    expect(formatMoneyAr(1250.5)).toBe('$ 1.250,50');
  });
});

describe('semáforo de vencimientos y plata en riesgo', () => {
  const hoy = '2026-11-27';

  it('suma días en formato ISO sin desfasaje de zona horaria', () => {
    expect(sumarDiasISO(hoy, 3)).toBe('2026-11-30');
    expect(sumarDiasISO(hoy, 7)).toBe('2026-12-04');
    expect(sumarDiasISO(hoy, -1)).toBe('2026-11-26');
  });

  it('clasifica correctamente vencido, crítico (<=7d), alerta (<=15d) y ok', () => {
    expect(
      evaluarLote({ cantidad: 5, precioUnitario: 1000, fechaVencimiento: '2026-11-26' }, hoy).estado
    ).toBe('vencido');

    expect(
      evaluarLote({ cantidad: 5, precioUnitario: 1000, fechaVencimiento: '2026-11-27' }, hoy).estado
    ).toBe('critico');

    expect(
      evaluarLote({ cantidad: 5, precioUnitario: 1000, fechaVencimiento: '2026-12-04' }, hoy).estado
    ).toBe('critico');

    expect(
      evaluarLote({ cantidad: 5, precioUnitario: 1000, fechaVencimiento: '2026-12-09' }, hoy).estado
    ).toBe('alerta');

    expect(
      evaluarLote({ cantidad: 5, precioUnitario: 1000, fechaVencimiento: '2026-12-25' }, hoy).estado
    ).toBe('ok');
  });

  it('calcula la plata en riesgo de la semana y ordena por urgencia', () => {
    const lotes: LoteMercaderia[] = [
      {
        id: '1',
        producto: 'Leche',
        cantidad: 10,
        precioUnitario: 1500,
        fechaVencimiento: '2026-12-25', // OK ($15.000)
        creadoEn: hoy,
      },
      {
        id: '2',
        producto: 'Yogur',
        cantidad: 6,
        precioUnitario: 2000,
        fechaVencimiento: '2026-11-30', // Crítico ($12.000)
        creadoEn: hoy,
      },
      {
        id: '3',
        producto: 'Pan',
        cantidad: 2,
        precioUnitario: 3000,
        fechaVencimiento: '2026-11-25', // Vencido ($6.000)
        creadoEn: hoy,
      },
    ];

    const resumen = calcularResumenRiesgo(lotes, hoy);
    expect(resumen.plataEnRiesgoSemana).toBe(18000);
    expect(resumen.cantidadVencidos).toBe(1);
    expect(resumen.cantidadCriticos).toBe(1);

    const ordenados = ordenarLotesPorUrgencia(lotes);
    expect(ordenados.map((l) => l.id)).toEqual(['3', '2', '1']);
  });
});
