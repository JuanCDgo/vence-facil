import { formatearFechaCortaAr, formatMoneyAr, type LoteMercaderia } from './lotes';
import type { IdentidadComercio } from './identidad';
import type { CalculoOferta } from './ofertas';

/**
 * Datos desacoplados para generar una placa vertical 9:16 (1080x1920)
 * lista para Instagram Stories, Reels o Estados de WhatsApp.
 * Diseñado para ser reutilizable en VenceFácil y CatálogoFácil.
 */
export interface DatosPlacaOferta {
  nombreComercio: string;
  direccionComercio: string;
  logoBase64: string;
  etiquetaPromo: string;
  tituloProducto: string;
  precioPrincipal: string;
  precioAnterior?: string;
  subtituloPromo: string;
  lineaStock: string;
  lineaVencimiento: string;
}

export interface PlacaRenderizada {
  dataUrl: string;
  blob: Blob;
  filename: string;
}

export const PLACA_ANCHO = 1080;
export const PLACA_ALTO = 1920;

export function construirDatosPlacaOferta(
  lote: Pick<LoteMercaderia, 'producto' | 'cantidad' | 'fechaVencimiento'>,
  oferta: CalculoOferta,
  identidad: Pick<IdentidadComercio, 'nombre' | 'direccion' | 'logoBase64'>
): DatosPlacaOferta {
  const nombreComercio = identidad.nombre.trim() || 'OFERTA EN MOSTRADOR';
  const direccionComercio = identidad.direccion.trim();

  const precioPrincipal = formatMoneyAr(oferta.precioPromoCobro);
  const precioAnterior =
    oferta.tipo === '2x1'
      ? `Precio regular: ${formatMoneyAr(oferta.precioOriginalUnitario)} c/u`
      : `Antes ${formatMoneyAr(oferta.precioOriginalUnitario)}`;

  const subtituloPromo =
    oferta.tipo === '2x1'
      ? `Llevas 2 unidades por ${precioPrincipal} (${formatMoneyAr(oferta.precioLiquidacionUnitario)} c/u)`
      : `Ahorras ${formatMoneyAr(oferta.ahorroPorUnidad)} por unidad`;

  return {
    nombreComercio,
    direccionComercio,
    logoBase64: identidad.logoBase64,
    etiquetaPromo: oferta.etiquetaPromo,
    tituloProducto: lote.producto.trim(),
    precioPrincipal,
    precioAnterior,
    subtituloPromo,
    lineaStock: `Stock limitado: ${lote.cantidad} ${lote.cantidad === 1 ? 'unidad' : 'unidades'}`,
    lineaVencimiento: `Consumo preferente hasta ${formatearFechaCortaAr(lote.fechaVencimiento)}`,
  };
}

export function nombreArchivoPlaca(producto: string, etiquetaPromo: string): string {
  const slug = `${producto}-${etiquetaPromo}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);

  return `oferta-${slug || 'vence-facil'}.png`;
}

/**
 * Divide un texto largo en múltiples líneas respetando un límite máximo de caracteres por línea.
 */
export function dividirTextoEnLineas(
  texto: string,
  maxCaracteresPorLinea: number,
  maxLineas = 3
): string[] {
  const palabras = texto.trim().split(/\s+/).filter(Boolean);
  if (palabras.length === 0) return [];

  const lineas: string[] = [];
  let actual = '';

  for (const palabra of palabras) {
    const candidata = actual ? `${actual} ${palabra}` : palabra;
    if (candidata.length <= maxCaracteresPorLinea) {
      actual = candidata;
    } else {
      if (actual) {
        lineas.push(actual);
        if (lineas.length === maxLineas) {
          const ultima = lineas[maxLineas - 1] ?? '';
          lineas[maxLineas - 1] = ultima.length > 3 ? `${ultima.slice(0, -1)}...` : `${ultima}...`;
          return lineas;
        }
      }
      actual = palabra.slice(0, maxCaracteresPorLinea);
    }
  }

  if (actual && lineas.length < maxLineas) {
    lineas.push(actual);
  }
  return lineas;
}

function dibujarRectRedondeado(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radio = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radio, y);
  ctx.arcTo(x + w, y, x + w, y + h, radio);
  ctx.arcTo(x + w, y + h, x, y + h, radio);
  ctx.arcTo(x, y + h, x, y, radio);
  ctx.arcTo(x, y, x + w, y, radio);
  ctx.closePath();
}

async function cargarImagen(src: string): Promise<HTMLImageElement | null> {
  if (!src) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Dibuja la placa 1080x1920 en HTML5 Canvas 100% offline y devuelve PNG (Blob + DataURL).
 */
export async function renderizarPlacaOfertaPng(datos: DatosPlacaOferta): Promise<PlacaRenderizada> {
  const canvas = document.createElement('canvas');
  canvas.width = PLACA_ANCHO;
  canvas.height = PLACA_ALTO;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el lienzo para generar la placa.');
  }

  // 1. Fondo degradado oscuro de alto contraste (sistema visual Stitch)
  const grad = ctx.createLinearGradient(0, 0, PLACA_ANCHO, PLACA_ALTO);
  grad.addColorStop(0, '#0B0F14');
  grad.addColorStop(0.55, '#121820');
  grad.addColorStop(1, '#091A14');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, PLACA_ANCHO, PLACA_ALTO);

  // Franja superior de acento
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 0, PLACA_ANCHO, 22);

  // 2. Bloque superior: Logo limpio (sin fondo blanco artificial) + Nombre del local
  let cursorY = 110;
  const logoImg = await cargarImagen(datos.logoBase64);
  if (logoImg) {
    const maxW = 280;
    const maxH = 230;
    const ratio = Math.min(maxW / (logoImg.width || 1), maxH / (logoImg.height || 1));
    const drawW = Math.round(logoImg.width * ratio);
    const drawH = Math.round(logoImg.height * ratio);
    const drawX = Math.round((PLACA_ANCHO - drawW) / 2);

    ctx.save();
    dibujarRectRedondeado(ctx, drawX, cursorY, drawW, drawH, 28);
    ctx.clip();
    ctx.drawImage(logoImg, drawX, cursorY, drawW, drawH);
    ctx.restore();
    cursorY += drawH + 52;
  } else {
    cursorY += 70;
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f4f4f5';
  ctx.font = '800 56px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  const lineasNombre = dividirTextoEnLineas(datos.nombreComercio.toUpperCase(), 24, 2);
  for (const linea of lineasNombre) {
    ctx.fillText(linea, PLACA_ANCHO / 2, cursorY);
    cursorY += 68;
  }

  // 3. Tarjeta central de liquidación
  const cardX = 76;
  const cardY = Math.max(cursorY + 34, 480);
  const cardW = PLACA_ANCHO - cardX * 2;
  const cardH = 970;

  dibujarRectRedondeado(ctx, cardX, cardY, cardW, cardH, 40);
  ctx.fillStyle = '#1a1d24';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#2f3440';
  ctx.stroke();

  // Badge del descuento
  const badgeW = 420;
  const badgeH = 104;
  const badgeX = (PLACA_ANCHO - badgeW) / 2;
  const badgeY = cardY - badgeH / 2;
  dibujarRectRedondeado(ctx, badgeX, badgeY, badgeW, badgeH, 52);
  ctx.fillStyle = '#f59e0b';
  ctx.fill();

  ctx.fillStyle = '#18181b';
  ctx.font = '900 54px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText(datos.etiquetaPromo, PLACA_ANCHO / 2, badgeY + badgeH / 2 + 2);

  // Etiqueta superior dentro de tarjeta
  ctx.fillStyle = '#a1a1aa';
  ctx.font = '700 32px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText('LIQUIDACION DEL DIA', PLACA_ANCHO / 2, cardY + 120);

  // Título del producto
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 66px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  const lineasProducto = dividirTextoEnLineas(datos.tituloProducto, 22, 3);
  let prodY = cardY + 225;
  for (const linea of lineasProducto) {
    ctx.fillText(linea, PLACA_ANCHO / 2, prodY);
    prodY += 80;
  }

  // Precio anterior tachado
  const precioBaseY = Math.max(prodY + 55, cardY + 490);
  if (datos.precioAnterior) {
    ctx.fillStyle = '#9ca3af';
    ctx.font = '600 42px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    ctx.fillText(datos.precioAnterior, PLACA_ANCHO / 2, precioBaseY);
    if (!datos.precioAnterior.startsWith('Precio regular:')) {
      const anchoTexto = ctx.measureText(datos.precioAnterior).width;
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(PLACA_ANCHO / 2 - anchoTexto / 2 - 12, precioBaseY);
      ctx.lineTo(PLACA_ANCHO / 2 + anchoTexto / 2 + 12, precioBaseY);
      ctx.stroke();
    }
  }

  // Precio de liquidación gigante
  const precioDestacadoY = precioBaseY + 130;
  ctx.fillStyle = '#34d399';
  ctx.font = '900 132px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText(datos.precioPrincipal, PLACA_ANCHO / 2, precioDestacadoY);

  // Subtítulo de la promo
  ctx.fillStyle = '#e4e4e7';
  ctx.font = '600 36px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  const lineasSub = dividirTextoEnLineas(datos.subtituloPromo, 36, 2);
  let subY = precioDestacadoY + 108;
  for (const linea of lineasSub) {
    ctx.fillText(linea, PLACA_ANCHO / 2, subY);
    subY += 48;
  }

  // Separador interno
  ctx.strokeStyle = '#2f3440';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cardX + 70, cardY + cardH - 165);
  ctx.lineTo(cardX + cardW - 70, cardY + cardH - 165);
  ctx.stroke();

  // Stock y fecha límite
  ctx.fillStyle = '#fde68a';
  ctx.font = '700 34px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText(datos.lineaStock, PLACA_ANCHO / 2, cardY + cardH - 108);

  ctx.fillStyle = '#a1a1aa';
  ctx.font = '600 30px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText(datos.lineaVencimiento, PLACA_ANCHO / 2, cardY + cardH - 54);

  // 4. Pie con Dirección del local y llamado a la acción
  const footerY = cardY + cardH + 64;
  dibujarRectRedondeado(ctx, cardX, footerY, cardW, 250, 30);
  ctx.fillStyle = 'rgba(16, 185, 129, 0.14)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(16, 185, 129, 0.45)';
  ctx.stroke();

  ctx.fillStyle = '#6ee7b7';
  ctx.font = '800 36px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText('HASTA AGOTAR STOCK EN MOSTRADOR', PLACA_ANCHO / 2, footerY + 72);

  if (datos.direccionComercio) {
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 40px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    const lineasDir = dividirTextoEnLineas(datos.direccionComercio, 34, 2);
    let dirY = footerY + 148;
    for (const linea of lineasDir) {
      ctx.fillText(linea, PLACA_ANCHO / 2, dirY);
      dirY += 50;
    }
  } else {
    ctx.fillStyle = '#d4d4d8';
    ctx.font = '600 34px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    ctx.fillText('Te esperamos hoy en el local', PLACA_ANCHO / 2, footerY + 156);
  }

  const dataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((resultado) => {
      if (resultado) resolve(resultado);
      else reject(new Error('No se pudo exportar la placa PNG.'));
    }, 'image/png');
  });

  return {
    dataUrl,
    blob,
    filename: nombreArchivoPlaca(datos.tituloProducto, datos.etiquetaPromo),
  };
}
