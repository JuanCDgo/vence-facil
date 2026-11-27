import QRCode from 'qrcode';
import {
  formatearFechaCortaAr,
  formatMoneyAr,
  parseMoneyAr,
  type EstadoVencimiento,
  type LoteMercaderia,
} from './lotes';

export type TipoDescuento = '20' | '30' | '50' | '2x1';

export interface CalculoOferta {
  tipo: TipoDescuento;
  etiquetaPromo: string;
  precioOriginalUnitario: number;
  precioLiquidacionUnitario: number;
  /** Monto a cobrar por 1 promoción (1 unidad en % OFF, o pack de 2 unidades en 2x1). */
  precioPromoCobro: number;
  descripcionCobro: string;
  ahorroPorUnidad: number;
  recuperoTotalLote: number;
}

export interface DatosCobroQR {
  aliasOCbu: string;
  monto: number;
  concepto?: string;
}

export const OPCIONES_DESCUENTO: readonly {
  tipo: TipoDescuento;
  label: string;
}[] = [
  { tipo: '20', label: '-20%' },
  { tipo: '30', label: '-30%' },
  { tipo: '50', label: '-50%' },
  { tipo: '2x1', label: '2x1' },
];

function redondearMoneda(valor: number): number {
  return Math.round(valor * 100) / 100;
}

/**
 * Regla bromatológica estricta:
 * Solo se pueden liquidar u ofertar lotes en estado "critico" o "alerta".
 * Nunca se oferta un lote "vencido" (debe retirarse) ni uno "ok".
 */
export function puedeLiquidarLote(estado: EstadoVencimiento): boolean {
  return estado === 'critico' || estado === 'alerta';
}

export function calcularOfertaLiquidacion(
  lote: Pick<LoteMercaderia, 'cantidad' | 'precioUnitario'>,
  tipo: TipoDescuento
): CalculoOferta {
  const precioBase = parseMoneyAr(lote.precioUnitario);
  const cantidad = Number.isFinite(lote.cantidad) && lote.cantidad > 0 ? Math.floor(lote.cantidad) : 0;

  if (tipo === '2x1') {
    const precioUnitarioEfectivo = redondearMoneda(precioBase / 2);
    const pares = Math.floor(cantidad / 2);
    const sueltas = cantidad % 2;
    const recuperoTotal = redondearMoneda((pares + sueltas) * precioBase);

    return {
      tipo,
      etiquetaPromo: '2x1',
      precioOriginalUnitario: precioBase,
      precioLiquidacionUnitario: precioUnitarioEfectivo,
      precioPromoCobro: precioBase,
      descripcionCobro: `2 unidades por ${formatMoneyAr(precioBase)} (${formatMoneyAr(precioUnitarioEfectivo)} c/u)`,
      ahorroPorUnidad: redondearMoneda(precioBase - precioUnitarioEfectivo),
      recuperoTotalLote: recuperoTotal,
    };
  }

  const porcentaje = Number(tipo);
  const factor = (100 - porcentaje) / 100;
  const precioFinal = redondearMoneda(precioBase * factor);

  return {
    tipo,
    etiquetaPromo: `-${porcentaje}% OFF`,
    precioOriginalUnitario: precioBase,
    precioLiquidacionUnitario: precioFinal,
    precioPromoCobro: precioFinal,
    descripcionCobro: `1 unidad a ${formatMoneyAr(precioFinal)} (antes ${formatMoneyAr(precioBase)})`,
    ahorroPorUnidad: redondearMoneda(precioBase - precioFinal),
    recuperoTotalLote: redondearMoneda(precioFinal * cantidad),
  };
}

/**
 * Genera el mensaje de oferta listo para copiar o mandar por WhatsApp.
 * 100% libre de emojis, usando *negrita* y viñetas •.
 */
export function generarTextoOfertaWhatsApp(
  lote: Pick<LoteMercaderia, 'producto' | 'cantidad' | 'fechaVencimiento'>,
  oferta: CalculoOferta,
  nombreComercio?: string
): string {
  const comercioLimpio = nombreComercio?.trim();
  const encabezado = comercioLimpio
    ? `*OFERTA DE LIQUIDACION - ${comercioLimpio.toUpperCase()}*`
    : '*OFERTA DE LIQUIDACION*';

  const lineaPrecio =
    oferta.tipo === '2x1'
      ? `• Promocion: *2x1* - Llevas 2 unidades por *${formatMoneyAr(oferta.precioPromoCobro)}* (${formatMoneyAr(oferta.precioLiquidacionUnitario)} c/u)`
      : `• Precio oferta: *${formatMoneyAr(oferta.precioLiquidacionUnitario)}* (antes ${formatMoneyAr(oferta.precioOriginalUnitario)} | ${oferta.etiquetaPromo})`;

  const lineas = [
    encabezado,
    '',
    `*${lote.producto.trim()}*`,
    lineaPrecio,
    `• Stock disponible: ${lote.cantidad} ${lote.cantidad === 1 ? 'unidad' : 'unidades'}`,
    `• Consumo preferente hasta: ${formatearFechaCortaAr(lote.fechaVencimiento)}`,
    '• Promo valida hasta agotar stock en mostrador.',
  ];

  return lineas.join('\n');
}

export function construirUrlWhatsApp(texto: string, telefono?: string): string {
  const textoCodificado = encodeURIComponent(texto);
  const telLimpio = telefono ? telefono.replace(/\D/g, '') : '';
  if (telLimpio) {
    return `https://api.whatsapp.com/send?phone=${telLimpio}&text=${textoCodificado}`;
  }
  return `https://api.whatsapp.com/send?text=${textoCodificado}`;
}

export function construirPayloadCobroQR(datos: DatosCobroQR): string {
  const alias = datos.aliasOCbu.trim();
  const monto = parseMoneyAr(datos.monto);
  const concepto = datos.concepto?.trim();

  if (!alias) return '';

  const partes = [`ALIAS/CBU: ${alias}`, `MONTO: ${formatMoneyAr(monto)}`];
  if (concepto) {
    partes.push(`CONCEPTO: ${concepto}`);
  }
  return partes.join('\n');
}

/**
 * Genera un QR real 100% offline en el navegador usando la librería `qrcode`.
 * Nunca realiza peticiones de red externas.
 */
export async function generarQrDataUrlOffline(payload: string): Promise<string> {
  const limpio = payload.trim();
  if (!limpio) {
    throw new Error('Ingresá un Alias o CBU válido para generar el QR.');
  }

  return QRCode.toDataURL(limpio, {
    width: 240,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#111827',
      light: '#ffffff',
    },
  });
}
