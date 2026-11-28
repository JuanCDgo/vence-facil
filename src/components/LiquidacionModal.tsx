import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { IdentidadComercio } from '../domain/identidad';
import {
  formatearFechaCortaAr,
  formatMoneyAr,
  parseMoneyAr,
  type LoteMercaderia,
} from '../domain/lotes';
import {
  calcularOfertaLiquidacion,
  construirPayloadCobroQR,
  construirUrlWhatsApp,
  generarQrDataUrlOffline,
  generarTextoOfertaWhatsApp,
  OPCIONES_DESCUENTO,
  type TipoDescuento,
} from '../domain/ofertas';
import {
  construirDatosPlacaOferta,
  renderizarPlacaOfertaPng,
  type PlacaRenderizada,
} from '../domain/placaOferta';

export type ModoModal = 'oferta' | 'placa' | 'qr';

interface LiquidacionModalProps {
  lote: LoteMercaderia | null;
  modoInicial: ModoModal;
  abierto: boolean;
  identidad: IdentidadComercio;
  onActualizarAlias: (alias: string) => void;
  onAbrirConfig: () => void;
  onClose: () => void;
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
  identidad,
  onActualizarAlias,
  onAbrirConfig,
  onClose,
}: LiquidacionModalProps): React.JSX.Element {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();

  const [modo, setModo] = useState<ModoModal>(modoInicial);
  const [descuento, setDescuento] = useState<TipoDescuento>('30');
  const [montoQrInput, setMontoQrInput] = useState<string>('');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const [placa, setPlaca] = useState<PlacaRenderizada | null>(null);
  const [placaError, setPlacaError] = useState<string | null>(null);
  const [estadoCompartir, setEstadoCompartir] = useState<string | null>(null);
  const [copiadoTexto, setCopiadoTexto] = useState(false);
  const [copiadoAlias, setCopiadoAlias] = useState(false);

  const oferta = useMemo(() => {
    if (!lote) return null;
    return calcularOfertaLiquidacion(lote, descuento);
  }, [lote, descuento]);

  const textoWhatsApp = useMemo(() => {
    if (!lote || !oferta) return '';
    return generarTextoOfertaWhatsApp(lote, oferta, identidad.nombre);
  }, [lote, oferta, identidad.nombre]);

  const urlWhatsApp = useMemo(() => {
    return textoWhatsApp ? construirUrlWhatsApp(textoWhatsApp) : '#';
  }, [textoWhatsApp]);

  const datosPlaca = useMemo(() => {
    if (!lote || !oferta) return null;
    return construirDatosPlacaOferta(lote, oferta, identidad);
  }, [lote, oferta, identidad]);

  // Sincronizar modo y descuento cuando se abre el modal
  useEffect(() => {
    if (!abierto) return;
    setModo(lote ? modoInicial : 'qr');
    setDescuento('30');
    setCopiadoTexto(false);
    setCopiadoAlias(false);
    setEstadoCompartir(null);
  }, [abierto, lote, modoInicial]);

  // Actualizar monto sugerido cuando cambia el lote u oferta
  useEffect(() => {
    if (oferta) {
      setMontoQrInput(String(oferta.precioPromoCobro));
    } else if (!lote) {
      setMontoQrInput('');
    }
  }, [oferta, lote]);

  // Control nativo de <dialog> con showModal()
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (abierto) {
      if (!dialog.open) dialog.showModal();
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

    // Fallback de light-dismiss para navegadores sin `closedBy` nativo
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
      aliasOCbu: identidad.aliasOCbu,
      monto: montoNumericoQr,
      concepto: conceptoQr,
    });
  }, [identidad.aliasOCbu, montoNumericoQr, conceptoQr]);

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

  // Generar Placa 9:16 (1080x1920) 100% offline en Canvas
  useEffect(() => {
    if (!abierto || modo !== 'placa' || !datosPlaca) return;
    let cancelado = false;
    setPlacaError(null);
    setEstadoCompartir(null);

    renderizarPlacaOfertaPng(datosPlaca)
      .then((res) => {
        if (!cancelado) setPlaca(res);
      })
      .catch(() => {
        if (!cancelado) {
          setPlaca(null);
          setPlacaError('No se pudo generar la placa PNG en este navegador.');
        }
      });

    return () => {
      cancelado = true;
    };
  }, [abierto, modo, datosPlaca]);

  async function handleCopiarTexto(): Promise<void> {
    const ok = await copiarAlPortapapeles(textoWhatsApp);
    if (ok) {
      setCopiadoTexto(true);
      window.setTimeout(() => setCopiadoTexto(false), 2000);
    }
  }

  async function handleCopiarAlias(): Promise<void> {
    const limpio = identidad.aliasOCbu.trim();
    if (!limpio) return;
    const ok = await copiarAlPortapapeles(limpio);
    if (ok) {
      setCopiadoAlias(true);
      window.setTimeout(() => setCopiadoAlias(false), 2000);
    }
  }

  function handleDescargarPlaca(): void {
    if (!placa) return;
    const url = URL.createObjectURL(placa.blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = placa.filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setEstadoCompartir('Placa PNG 1080x1920 descargada. Lista para subir a Historias o Estados.');
  }

  async function handleCompartirPlaca(): Promise<void> {
    if (!placa) return;
    const archivo = new File([placa.blob], placa.filename, { type: 'image/png' });

    if (
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [archivo] })
    ) {
      try {
        await navigator.share({
          files: [archivo],
          title: lote ? `Oferta ${lote.producto}` : 'Oferta de liquidación',
          text: textoWhatsApp,
        });
        setEstadoCompartir('Compartido correctamente.');
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        handleDescargarPlaca();
      }
      return;
    }

    handleDescargarPlaca();
  }

  function handleCerrar(): void {
    dialogRef.current?.close();
  }

  const eyebrowTexto =
    modo === 'oferta'
      ? 'Liquidación rápida'
      : modo === 'placa'
        ? 'Placa 9:16 — Instagram Stories y Estados WA'
        : 'Cobro en mostrador (100% offline)';

  const tituloTexto =
    modo === 'qr'
      ? 'Cobrar con QR / Alias'
      : lote
        ? lote.producto
        : 'Liquidación';

  return (
    <dialog
      ref={dialogRef}
      className="modal-dialog"
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="modal-header">
        <div>
          <span className="eyebrow">{eyebrowTexto}</span>
          <h1 id={titleId} className="modal-title">
            {tituloTexto}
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
                {oferta.tipo === '2x1'
                  ? 'Precio promo (2 unidades)'
                  : 'Precio liquidación unitario'}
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

          <button
            type="button"
            className="btn-poster-cta"
            onClick={() => setModo('placa')}
          >
            Armar Placa Historia / Estado (9:16)
          </button>

          <div className="field-group">
            <label htmlFor="wa-preview-text">Texto para grupos o difusión (sin emojis)</label>
            <textarea
              id="wa-preview-text"
              className="wa-preview"
              readOnly
              rows={6}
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
      ) : modo === 'placa' && lote && oferta ? (
        <div className="modal-body">
          {!identidad.logoBase64 || !identidad.direccion.trim() ? (
            <div className="poster-tip-banner">
              <span>
                Tip: cargá el logo y la dirección de tu local para que salgan visibles en la placa.
              </span>
              <button
                type="button"
                className="chip-btn"
                onClick={() => {
                  handleCerrar();
                  onAbrirConfig();
                }}
              >
                Configurar Mi Local
              </button>
            </div>
          ) : null}

          <div className="poster-preview-stage">
            {placa ? (
              <img
                src={placa.dataUrl}
                alt={`Placa vertical 9:16 de oferta para ${lote.producto}`}
                className="poster-preview-img"
              />
            ) : (
              <p className="qr-empty-hint">{placaError ?? 'Generando placa 1080x1920...'}</p>
            )}
          </div>

          {estadoCompartir ? <p className="backup-success">{estadoCompartir}</p> : null}

          <div className="modal-actions-grid">
            <button
              type="button"
              className="btn-primary"
              onClick={handleCompartirPlaca}
              disabled={!placa}
            >
              Compartir en Historia / Estado
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={handleDescargarPlaca}
              disabled={!placa}
            >
              Descargar PNG (1080x1920)
            </button>
            <button type="button" className="btn-secondary" onClick={() => setModo('oferta')}>
              Volver a la oferta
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
                value={identidad.aliasOCbu}
                onChange={(e) => onActualizarAlias(e.target.value)}
              />
              <button
                type="button"
                className="btn-secondary"
                onClick={handleCopiarAlias}
                disabled={!identidad.aliasOCbu.trim()}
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
            {identidad.aliasOCbu.trim() ? (
              qrDataUrl ? (
                <>
                  <img
                    src={qrDataUrl}
                    alt={`Código QR de cobro para ${identidad.aliasOCbu.trim()}`}
                    className="qr-image"
                    width={220}
                    height={220}
                  />
                  <div className="qr-caption">
                    <strong>{formatMoneyAr(montoNumericoQr)}</strong>
                    <span>Alias/CBU: {identidad.aliasOCbu.trim()}</span>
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
                Ingresá tu Alias o CBU arriba para generar el QR real al instante (funciona sin
                internet).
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
