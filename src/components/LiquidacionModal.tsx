import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { formatearFechaCortaAr, formatMoneyAr, parseMoneyAr, type LoteMercaderia } from '../domain/lotes';
import {
  calcularOfertaLiquidacion,
  construirPayloadCobroQR,
  construirUrlWhatsApp,
  generarQrDataUrlOffline,
  generarTextoOfertaWhatsApp,
  OPCIONES_DESCUENTO,
  type TipoDescuento,
} from '../domain/ofertas';

const ALIAS_STORAGE_KEY = 'vence_facil_alias_v1';

export type ModoModal = 'oferta' | 'qr';

interface LiquidacionModalProps {
  lote: LoteMercaderia | null;
  modoInicial: ModoModal;
  abierto: boolean;
  onClose: () => void;
}

function leerAliasGuardado(): string {
  try {
    return localStorage.getItem(ALIAS_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

async function copiarAlPortapapeles(texto: string): Promise<boolean> {
  if (!texto) return false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(texto);
      return true;
    }
  } catch {
    // Usar fallback clásico
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = texto;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function LiquidacionModal({
  lote,
  modoInicial,
  abierto,
  onClose,
}: LiquidacionModalProps): React.JSX.Element {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();

  const [modo, setModo] = useState<ModoModal>(modoInicial);
  const [descuento, setDescuento] = useState<TipoDescuento>('30');
  const [aliasOCbu, setAliasOCbu] = useState<string>(() => leerAliasGuardado());
  const [montoQrInput, setMontoQrInput] = useState<string>('');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const [copiadoTexto, setCopiadoTexto] = useState(false);
  const [copiadoAlias, setCopiadoAlias] = useState(false);

  const oferta = useMemo(() => {
    if (!lote) return null;
    return calcularOfertaLiquidacion(lote, descuento);
  }, [lote, descuento]);

  const textoWhatsApp = useMemo(() => {
    if (!lote || !oferta) return '';
    return generarTextoOfertaWhatsApp(lote, oferta);
  }, [lote, oferta]);

  const urlWhatsApp = useMemo(() => {
    return textoWhatsApp ? construirUrlWhatsApp(textoWhatsApp) : '#';
  }, [textoWhatsApp]);

  // Sincronizar modo y descuento cuando se abre el modal
  useEffect(() => {
    if (!abierto) return;
    setModo(lote ? modoInicial : 'qr');
    setDescuento('30');
    setCopiadoTexto(false);
    setCopiadoAlias(false);
  }, [abierto, lote, modoInicial]);

  // Actualizar monto sugerido cuando cambia el lote u oferta
  useEffect(() => {
    if (oferta) {
      setMontoQrInput(String(oferta.precioPromoCobro));
    } else if (!lote) {
      setMontoQrInput('');
    }
  }, [oferta, lote]);

  // Persistir Alias/CBU en localStorage
  useEffect(() => {
    try {
      localStorage.setItem(ALIAS_STORAGE_KEY, aliasOCbu);
    } catch {
      // Ignorar si localStorage no está disponible
    }
  }, [aliasOCbu]);

  // Control nativo de <dialog> con showModal() y fallback de light-dismiss para navegadores sin closedby
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (abierto) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [abierto]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = (): void => {
      dialog.returnValue = '';
      onClose();
    };
    dialog.addEventListener('close', handleClose);

    // Fallback de light-dismiss solo si el navegador no soporta `closedBy` nativo
    let cleanupFallback: (() => void) | undefined;
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e: PointerEvent): boolean => {
        const rect = dialog.getBoundingClientRect();
        return (
          e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom
        );
      };
      const onPointerDown = (e: PointerEvent): void => {
        pressedOutside = isOutside(e);
      };
      const onPointerUp = (e: PointerEvent): void => {
        if (pressedOutside && isOutside(e)) {
          dialog.close();
        }
        pressedOutside = false;
      };
      dialog.addEventListener('pointerdown', onPointerDown);
      dialog.addEventListener('pointerup', onPointerUp);
      cleanupFallback = () => {
        dialog.removeEventListener('pointerdown', onPointerDown);
        dialog.removeEventListener('pointerup', onPointerUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      cleanupFallback?.();
    };
  }, [onClose]);

  const montoNumericoQr = parseMoneyAr(montoQrInput);
  const conceptoQr =
    lote && oferta ? `${lote.producto} (${oferta.etiquetaPromo})` : 'Cobro de mostrador';

  const payloadQr = useMemo(() => {
    return construirPayloadCobroQR({
      aliasOCbu,
      monto: montoNumericoQr,
      concepto: conceptoQr,
    });
  }, [aliasOCbu, montoNumericoQr, conceptoQr]);

  // Generar QR 100% offline con librería qrcode
  useEffect(() => {
    if (!abierto || modo !== 'qr') return;
    if (!payloadQr) {
      setQrDataUrl(null);
      setQrError(null);
      return;
    }

    let cancelado = false;
    generarQrDataUrlOffline(payloadQr)
      .then((url) => {
        if (!cancelado) {
          setQrDataUrl(url);
          setQrError(null);
        }
      })
      .catch(() => {
        if (!cancelado) {
          setQrDataUrl(null);
          setQrError('No se pudo renderizar el QR en este dispositivo. Usá el botón Copiar Alias.');
        }
      });

    return () => {
      cancelado = true;
    };
  }, [abierto, modo, payloadQr]);

  async function handleCopiarTexto(): Promise<void> {
    const ok = await copiarAlPortapapeles(textoWhatsApp);
    if (ok) {
      setCopiadoTexto(true);
      window.setTimeout(() => setCopiadoTexto(false), 2000);
    }
  }

  async function handleCopiarAlias(): Promise<void> {
    const limpio = aliasOCbu.trim();
    if (!limpio) return;
    const ok = await copiarAlPortapapeles(limpio);
    if (ok) {
      setCopiadoAlias(true);
      window.setTimeout(() => setCopiadoAlias(false), 2000);
    }
  }

  function handleCerrar(): void {
    dialogRef.current?.close();
  }

  return (
    <dialog
      ref={dialogRef}
      className="modal-dialog"
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="modal-header">
        <div>
          <span className="eyebrow">
            {modo === 'oferta' ? 'Liquidación rápida' : 'Cobro en mostrador (100% offline)'}
          </span>
          <h1 id={titleId} className="modal-title">
            {modo === 'oferta' && lote ? lote.producto : 'Cobrar con QR / Alias'}
          </h1>
        </div>
        <button
          type="button"
          className="btn-close-modal"
          onClick={handleCerrar}
          aria-label="Cerrar ventana"
        >
          Cerrar
        </button>
      </div>

      {modo === 'oferta' && lote && oferta ? (
        <div className="modal-body">
          <div className="offer-context-bar">
            <span>
              Vence: <b>{formatearFechaCortaAr(lote.fechaVencimiento)}</b>
            </span>
            <span>•</span>
            <span>
              Stock: <b>{lote.cantidad} unid.</b>
            </span>
            <span>•</span>
            <span>
              Normal: <b>{formatMoneyAr(lote.precioUnitario)}</b>
            </span>
          </div>

          <div className="field-group">
            <span className="modal-label">Elegí el descuento de liquidación</span>
            <div className="discount-grid" role="group" aria-label="Opciones de descuento">
              {OPCIONES_DESCUENTO.map((op) => (
                <button
                  key={op.tipo}
                  type="button"
                  autoFocus={op.tipo === descuento}
                  className={descuento === op.tipo ? 'discount-btn active' : 'discount-btn'}
                  onClick={() => setDescuento(op.tipo)}
                >
                  {op.label}
                </button>
              ))}
            </div>
          </div>

          <div className="offer-price-box">
            <div className="offer-price-main">
              <span className="offer-price-label">
                {oferta.tipo === '2x1' ? 'Precio promo (2 unidades)' : 'Precio liquidación unitario'}
              </span>
              <strong className="offer-price-amount">
                {formatMoneyAr(oferta.precioPromoCobro)}
              </strong>
              <span className="offer-price-detail">{oferta.descripcionCobro}</span>
            </div>
            <div className="offer-price-stats">
              <span>
                Ahorro cliente: <b>{formatMoneyAr(oferta.ahorroPorUnidad)} c/u</b>
              </span>
              <span>
                Recupero total lote: <b>{formatMoneyAr(oferta.recuperoTotalLote)}</b>
              </span>
            </div>
          </div>

          <div className="field-group">
            <label htmlFor="wa-preview-text">Texto listo para WhatsApp (sin emojis)</label>
            <textarea
              id="wa-preview-text"
              className="wa-preview"
              readOnly
              rows={7}
              value={textoWhatsApp}
            />
          </div>

          <div className="modal-actions-grid">
            <button type="button" className="btn-secondary" onClick={handleCopiarTexto}>
              {copiadoTexto ? 'Texto copiado' : 'Copiar texto'}
            </button>
            <a
              href={urlWhatsApp}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-whatsapp"
            >
              Enviar por WhatsApp
            </a>
            <button type="button" className="btn-primary" onClick={() => setModo('qr')}>
              Cobrar con QR ({formatMoneyAr(oferta.precioPromoCobro)})
            </button>
          </div>
        </div>
      ) : (
        <div className="modal-body">
          <div className="field-group">
            <label htmlFor="qr-alias-input">Alias o CBU / CVU del comercio</label>
            <div className="alias-row">
              <input
                id="qr-alias-input"
                type="text"
                autoFocus
                placeholder="Ej: almacen.donpepe.mp"
                value={aliasOCbu}
                onChange={(e) => setAliasOCbu(e.target.value)}
              />
              <button
                type="button"
                className="btn-secondary"
                onClick={handleCopiarAlias}
                disabled={!aliasOCbu.trim()}
              >
                {copiadoAlias ? 'Alias copiado' : 'Copiar Alias'}
              </button>
            </div>
          </div>

          <div className="field-group">
            <label htmlFor="qr-monto-input">Monto a cobrar (ARS $)</label>
            <input
              id="qr-monto-input"
              type="text"
              inputMode="decimal"
              placeholder="Ej: 1.470"
              value={montoQrInput}
              onChange={(e) => setMontoQrInput(e.target.value)}
            />
          </div>

          <div className="qr-stage">
            {aliasOCbu.trim() ? (
              qrDataUrl ? (
                <>
                  <img
                    src={qrDataUrl}
                    alt={`Código QR de cobro para ${aliasOCbu.trim()}`}
                    className="qr-image"
                    width={220}
                    height={220}
                  />
                  <div className="qr-caption">
                    <strong>{formatMoneyAr(montoNumericoQr)}</strong>
                    <span>Alias/CBU: {aliasOCbu.trim()}</span>
                    <span className="qr-concept">{conceptoQr}</span>
                  </div>
                </>
              ) : (
                <div className="qr-fallback-box">
                  <p>{qrError ?? 'Generando QR offline...'}</p>
                  <pre className="qr-fallback-payload">{payloadQr}</pre>
                </div>
              )
            ) : (
              <p className="qr-empty-hint">
                Ingresá tu Alias o CBU arriba para generar el QR real al instante (funciona sin internet).
              </p>
            )}
          </div>

          <div className="modal-footer-row">
            {lote ? (
              <button type="button" className="btn-secondary" onClick={() => setModo('oferta')}>
                Volver a la oferta
              </button>
            ) : (
              <span />
            )}
            <button type="button" className="btn-primary" onClick={handleCerrar}>
              Listo
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
