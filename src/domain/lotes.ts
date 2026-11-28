export type EstadoVencimiento = 'vencido' | 'critico' | 'alerta' | 'ok';

export const MAX_CANTIDAD_LOTE = 1000;
export const MAX_PRECIO_UNITARIO_ARS = 1_000_000;
export const MIN_DIAS_VENCIMIENTO = -365;
export const MAX_DIAS_VENCIMIENTO = 365 * 5;

export interface LoteMercaderia {
  id: string;
  producto: string;
  cantidad: number;
  precioUnitario: number;
  fechaVencimiento: string; // YYYY-MM-DD
  creadoEn: string;
}

export interface EvaluacionLote {
  estado: EstadoVencimiento;
  diasRestantes: number;
  valorTotal: number;
  etiquetaEstado: string;
}

export interface ResumenRiesgo {
  plataEnRiesgoSemana: number; // Vencidos + Críticos (<= 7 días)
  plataEnAlertaQuincena: number; // Alerta (8 a 15 días)
  cantidadVencidos: number;
  cantidadCriticos: number;
  cantidadAlertas: number;
}

/**
 * Parser numérico único es-AR:
 * - Acepta "1.800", "1.800,50", "1800.50", "$ 2.500"
 * - Nunca devuelve NaN ni valores negativos
 */
export function parseMoneyAr(rawInput: string | number): number {
  if (typeof rawInput === 'number') {
    return Number.isFinite(rawInput) && rawInput > 0 ? Math.round(rawInput * 100) / 100 : 0;
  }

  const limpio = rawInput.trim().replace(/[^0-9.,-]/g, '');
  if (!limpio || limpio.startsWith('-')) return 0;

  let normalizado = limpio;
  if (limpio.includes(',')) {
    // Formato argentino clásico: puntos de miles y coma decimal
    normalizado = limpio.replace(/\./g, '').replace(',', '.');
  } else {
    // Si tiene puntos, distinguir entre separador de miles ("1.800") y decimal ("18.5")
    const partes = limpio.split('.');
    if (partes.length > 2) {
      normalizado = partes.join('');
    } else if (partes.length === 2 && partes[1]?.length === 3) {
      normalizado = partes.join('');
    }
  }

  const valor = Number.parseFloat(normalizado);
  if (!Number.isFinite(valor) || valor <= 0) return 0;
  return Math.round(valor * 100) / 100;
}

export function formatMoneyAr(amount: number): string {
  const seguro = Number.isFinite(amount) ? amount : 0;
  const tieneDecimales = Math.round(seguro * 100) % 100 !== 0;
  return `$ ${seguro.toLocaleString('es-AR', {
    minimumFractionDigits: tieneDecimales ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}

export function obtenerHoyArgentinaISO(now: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(now);
}

function isoADiasEpoch(fechaISO: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fechaISO.trim());
  if (!match) return null;
  const anio = Number(match[1]);
  const mes = Number(match[2]);
  const dia = Number(match[3]);
  const utcMs = Date.UTC(anio, mes - 1, dia);
  return Math.floor(utcMs / 86_400_000);
}

export function sumarDiasISO(baseISO: string, diasASumar: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(baseISO.trim());
  if (!match) return baseISO;
  const fecha = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  fecha.setUTCDate(fecha.getUTCDate() + diasASumar);
  return fecha.toISOString().slice(0, 10);
}

export function formatearFechaCortaAr(fechaISO: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fechaISO.trim());
  if (!match) return fechaISO;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export type ResultadoValidacionLote =
  | {
      ok: true;
      data: {
        producto: string;
        cantidad: number;
        precioUnitario: number;
        fechaVencimiento: string;
      };
    }
  | { ok: false; error: string };

export type ResultadoValidacionEdicion =
  | { ok: true; data: { cantidad: number; precioUnitario: number } }
  | { ok: false; error: string };

function esFechaISOReal(fechaISO: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fechaISO.trim());
  if (!match) return false;
  const anio = Number(match[1]);
  const mes = Number(match[2]);
  const dia = Number(match[3]);
  const dt = new Date(Date.UTC(anio, mes - 1, dia));
  return (
    dt.getUTCFullYear() === anio &&
    dt.getUTCMonth() === mes - 1 &&
    dt.getUTCDate() === dia
  );
}

export function validarEdicionLote(
  cantidadRaw: string | number,
  precioRaw: string | number
): ResultadoValidacionEdicion {
  const cantidad =
    typeof cantidadRaw === 'number'
      ? Math.floor(cantidadRaw)
      : Number.parseInt(String(cantidadRaw).trim(), 10);

  if (!Number.isFinite(cantidad) || cantidad < 1) {
    return { ok: false, error: 'La cantidad debe ser al menos 1 unidad.' };
  }
  if (cantidad > MAX_CANTIDAD_LOTE) {
    return {
      ok: false,
      error: `La cantidad máxima por lote es ${MAX_CANTIDAD_LOTE.toLocaleString('es-AR')} unidades.`,
    };
  }

  const precioUnitario = parseMoneyAr(precioRaw);
  if (precioUnitario <= 0) {
    return { ok: false, error: 'Ingresá un precio unitario válido en ARS $.' };
  }
  if (precioUnitario > MAX_PRECIO_UNITARIO_ARS) {
    return {
      ok: false,
      error: `El precio unitario máximo permitido es ${formatMoneyAr(MAX_PRECIO_UNITARIO_ARS)}.`,
    };
  }

  return { ok: true, data: { cantidad, precioUnitario } };
}

export function validarDatosLote(
  input: {
    producto: string;
    cantidad: string | number;
    precioUnitario: string | number;
    fechaVencimiento: string;
  },
  hoyISO: string = obtenerHoyArgentinaISO()
): ResultadoValidacionLote {
  const nombre = input.producto.trim();
  if (nombre.length < 2) {
    return { ok: false, error: 'Ingresá el nombre del producto (mínimo 2 caracteres).' };
  }
  if (nombre.length > 80) {
    return { ok: false, error: 'El nombre del producto puede tener hasta 80 caracteres.' };
  }
  if (!/\p{L}/u.test(nombre)) {
    return {
      ok: false,
      error: 'El nombre del producto debe incluir letras (no puede ser solo números).',
    };
  }

  const edicion = validarEdicionLote(input.cantidad, input.precioUnitario);
  if (!edicion.ok) return edicion;

  const fecha = input.fechaVencimiento.trim();
  if (!esFechaISOReal(fecha)) {
    return { ok: false, error: 'Elegí una fecha de vencimiento válida.' };
  }

  const fechaMin = sumarDiasISO(hoyISO, MIN_DIAS_VENCIMIENTO);
  const fechaMax = sumarDiasISO(hoyISO, MAX_DIAS_VENCIMIENTO);
  if (fecha < fechaMin || fecha > fechaMax) {
    return {
      ok: false,
      error: `La fecha debe estar entre ${formatearFechaCortaAr(fechaMin)} y ${formatearFechaCortaAr(fechaMax)}.`,
    };
  }

  return {
    ok: true,
    data: {
      producto: nombre,
      cantidad: edicion.data.cantidad,
      precioUnitario: edicion.data.precioUnitario,
      fechaVencimiento: fecha,
    },
  };
}

export function evaluarLote(
  lote: Pick<LoteMercaderia, 'cantidad' | 'precioUnitario' | 'fechaVencimiento'>,
  hoyISO: string = obtenerHoyArgentinaISO()
): EvaluacionLote {
  const diasHoy = isoADiasEpoch(hoyISO) ?? 0;
  const diasVence = isoADiasEpoch(lote.fechaVencimiento) ?? diasHoy;
  const diasRestantes = diasVence - diasHoy;
  const cantidadSegura = Number.isFinite(lote.cantidad) && lote.cantidad > 0 ? lote.cantidad : 0;
  const precioSeguro = parseMoneyAr(lote.precioUnitario);
  const valorTotal = Math.round(cantidadSegura * precioSeguro * 100) / 100;

  if (diasRestantes < 0) {
    const haceDias = Math.abs(diasRestantes);
    return {
      estado: 'vencido',
      diasRestantes,
      valorTotal,
      etiquetaEstado: haceDias === 1 ? 'Venció ayer' : `Vencido hace ${haceDias} días`,
    };
  }

  if (diasRestantes <= 7) {
    let etiqueta = `Vence en ${diasRestantes} días`;
    if (diasRestantes === 0) etiqueta = 'Vence HOY';
    else if (diasRestantes === 1) etiqueta = 'Vence MAÑANA';
    return {
      estado: 'critico',
      diasRestantes,
      valorTotal,
      etiquetaEstado: etiqueta,
    };
  }

  if (diasRestantes <= 15) {
    return {
      estado: 'alerta',
      diasRestantes,
      valorTotal,
      etiquetaEstado: `Vence en ${diasRestantes} días`,
    };
  }

  return {
    estado: 'ok',
    diasRestantes,
    valorTotal,
    etiquetaEstado: `Faltan ${diasRestantes} días`,
  };
}

export function ordenarLotesPorUrgencia(lotes: readonly LoteMercaderia[]): LoteMercaderia[] {
  return [...lotes].sort((a, b) => {
    if (a.fechaVencimiento !== b.fechaVencimiento) {
      return a.fechaVencimiento.localeCompare(b.fechaVencimiento);
    }
    return b.cantidad * b.precioUnitario - a.cantidad * a.precioUnitario;
  });
}

export function calcularResumenRiesgo(
  lotes: readonly LoteMercaderia[],
  hoyISO: string = obtenerHoyArgentinaISO()
): ResumenRiesgo {
  let plataEnRiesgoSemana = 0;
  let plataEnAlertaQuincena = 0;
  let cantidadVencidos = 0;
  let cantidadCriticos = 0;
  let cantidadAlertas = 0;

  for (const lote of lotes) {
    if (lote.cantidad <= 0) continue;
    const ev = evaluarLote(lote, hoyISO);
    if (ev.estado === 'vencido') {
      cantidadVencidos += 1;
      plataEnRiesgoSemana += ev.valorTotal;
    } else if (ev.estado === 'critico') {
      cantidadCriticos += 1;
      plataEnRiesgoSemana += ev.valorTotal;
    } else if (ev.estado === 'alerta') {
      cantidadAlertas += 1;
      plataEnAlertaQuincena += ev.valorTotal;
    }
  }

  return {
    plataEnRiesgoSemana: Math.round(plataEnRiesgoSemana * 100) / 100,
    plataEnAlertaQuincena: Math.round(plataEnAlertaQuincena * 100) / 100,
    cantidadVencidos,
    cantidadCriticos,
    cantidadAlertas,
  };
}

export function crearLotesDeEjemplo(hoyISO: string = obtenerHoyArgentinaISO()): LoteMercaderia[] {
  return [
    {
      id: 'demo-1',
      producto: 'Yogur Ser Frutilla Sachet 900g',
      cantidad: 9,
      precioUnitario: 2100,
      fechaVencimiento: sumarDiasISO(hoyISO, 3),
      creadoEn: hoyISO,
    },
    {
      id: 'demo-2',
      producto: 'Alfajor Triple Terrabusi x6',
      cantidad: 14,
      precioUnitario: 1250,
      fechaVencimiento: sumarDiasISO(hoyISO, 6),
      creadoEn: hoyISO,
    },
    {
      id: 'demo-3',
      producto: 'Pan Lactal Fargo Grande',
      cantidad: 5,
      precioUnitario: 3400,
      fechaVencimiento: sumarDiasISO(hoyISO, -1),
      creadoEn: hoyISO,
    },
    {
      id: 'demo-4',
      producto: 'Galletitas Granola Mix Dietética 400g',
      cantidad: 8,
      precioUnitario: 2900,
      fechaVencimiento: sumarDiasISO(hoyISO, 12),
      creadoEn: hoyISO,
    },
    {
      id: 'demo-5',
      producto: 'Leche Larga Vida La Serenísima 1L',
      cantidad: 24,
      precioUnitario: 1650,
      fechaVencimiento: sumarDiasISO(hoyISO, 35),
      creadoEn: hoyISO,
    },
  ];
}
