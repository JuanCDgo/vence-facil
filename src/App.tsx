import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ConfigRespaldoModal } from './components/ConfigRespaldoModal';
import { LiquidacionModal, type ModoModal } from './components/LiquidacionModal';
import { ScannerModal } from './components/ScannerModal';
import {
  buscarSugerenciaOnline,
  guardarCatalogoCodigos,
  leerCatalogoCodigos,
  registrarProductoEnCatalogo,
  type CatalogoCodigos,
} from './domain/catalogoCodigos';
import {
  guardarIdentidad,
  leerIdentidadGuardada,
  type IdentidadComercio,
} from './domain/identidad';
import {
  calcularResumenRiesgo,
  crearLotesDeEjemplo,
  evaluarLote,
  formatearFechaCortaAr,
  formatMoneyAr,
  MAX_CANTIDAD_LOTE,
  MAX_DIAS_VENCIMIENTO,
  MIN_DIAS_VENCIMIENTO,
  obtenerHoyArgentinaISO,
  ordenarLotesPorUrgencia,
  sumarDiasISO,
  validarDatosLote,
  validarEdicionLote,
  type EstadoVencimiento,
  type LoteMercaderia,
} from './domain/lotes';
import { puedeLiquidarLote } from './domain/ofertas';
import type { RespaldoVenceFacil } from './domain/respaldo';

const STORAGE_KEY = 'vence_facil_lotes_v1';

type FiltroUrgencia = 'todos' | 'urgentes' | 'alerta';

function leerLotesGuardados(): LoteMercaderia[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return crearLotesDeEjemplo();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return crearLotesDeEjemplo();
    return parsed.filter(
      (item): item is LoteMercaderia =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as LoteMercaderia).id === 'string' &&
        typeof (item as LoteMercaderia).producto === 'string' &&
        typeof (item as LoteMercaderia).cantidad === 'number' &&
        typeof (item as LoteMercaderia).precioUnitario === 'number' &&
        typeof (item as LoteMercaderia).fechaVencimiento === 'string'
    );
  } catch {
    return crearLotesDeEjemplo();
  }
}

export function App(): React.JSX.Element {
  const hoyISO = useMemo(() => obtenerHoyArgentinaISO(), []);
  const [lotes, setLotes] = useState<LoteMercaderia[]>(() => leerLotesGuardados());
  const [identidad, setIdentidad] = useState<IdentidadComercio>(() => leerIdentidadGuardada());
  const [catalogoCodigos, setCatalogoCodigos] = useState<CatalogoCodigos>(() =>
    leerCatalogoCodigos()
  );

  // Campos de Alta Rápida (10 segundos)
  const [producto, setProducto] = useState('');
  const [cantidadInput, setCantidadInput] = useState('1');
  const [precioInput, setPrecioInput] = useState('');
  const [fechaVencimiento, setFechaVencimiento] = useState(() => sumarDiasISO(hoyISO, 7));
  const [errorForm, setErrorForm] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<FiltroUrgencia>('todos');
  const [codigoActivo, setCodigoActivo] = useState<string | null>(null);
  const [avisoCodigo, setAvisoCodigo] = useState<string | null>(null);
  const productoRef = useRef('');
  productoRef.current = producto;

  // Edición inline de precio / stock
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [editCantidad, setEditCantidad] = useState('');
  const [editPrecio, setEditPrecio] = useState('');
  const [errorEdicion, setErrorEdicion] = useState<string | null>(null);

  const fechaMinISO = useMemo(() => sumarDiasISO(hoyISO, MIN_DIAS_VENCIMIENTO), [hoyISO]);
  const fechaMaxISO = useMemo(() => sumarDiasISO(hoyISO, MAX_DIAS_VENCIMIENTO), [hoyISO]);

  // Modales
  const [modalAbierto, setModalAbierto] = useState(false);
  const [modoModal, setModoModal] = useState<ModoModal>('oferta');
  const [loteEnOferta, setLoteEnOferta] = useState<LoteMercaderia | null>(null);
  const [configAbierto, setConfigAbierto] = useState(false);
  const [scannerAbierto, setScannerAbierto] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(lotes));
    } catch {
      // Ignorar si el almacenamiento del navegador está bloqueado
    }
  }, [lotes]);

  useEffect(() => {
    guardarIdentidad(identidad);
  }, [identidad]);

  useEffect(() => {
    guardarCatalogoCodigos(catalogoCodigos);
  }, [catalogoCodigos]);

  const resumen = useMemo(() => calcularResumenRiesgo(lotes, hoyISO), [lotes, hoyISO]);
  const lotesOrdenados = useMemo(() => ordenarLotesPorUrgencia(lotes), [lotes]);

  const lotesVisibles = useMemo(() => {
    return lotesOrdenados.filter((lote) => {
      const { estado } = evaluarLote(lote, hoyISO);
      if (filtro === 'urgentes') return estado === 'vencido' || estado === 'critico';
      if (filtro === 'alerta') return estado === 'alerta';
      return true;
    });
  }, [lotesOrdenados, filtro, hoyISO]);

  function aplicarAtajoDias(dias: number): void {
    setFechaVencimiento(sumarDiasISO(hoyISO, dias));
  }

  function handleAgregarLote(e: React.FormEvent<HTMLFormElement>): void {
    e.preventDefault();
    const validacion = validarDatosLote(
      {
        producto,
        cantidad: cantidadInput,
        precioUnitario: precioInput,
        fechaVencimiento,
      },
      hoyISO
    );

    if (!validacion.ok) {
      setErrorForm(validacion.error);
      return;
    }

    const nuevoLote: LoteMercaderia = {
      id: `lote-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      producto: validacion.data.producto,
      cantidad: validacion.data.cantidad,
      precioUnitario: validacion.data.precioUnitario,
      fechaVencimiento: validacion.data.fechaVencimiento,
      creadoEn: hoyISO,
    };

    setLotes((prev) => [nuevoLote, ...prev]);
    if (codigoActivo) {
      setCatalogoCodigos((prev) =>
        registrarProductoEnCatalogo(prev, {
          codigo: codigoActivo,
          producto: validacion.data.producto,
          precioUnitario: validacion.data.precioUnitario,
          hoyISO,
        })
      );
    }
    setProducto('');
    setCantidadInput('1');
    setPrecioInput('');
    setCodigoActivo(null);
    setAvisoCodigo(null);
    setErrorForm(null);
  }

  function handleEliminarLote(id: string): void {
    setLotes((prev) => prev.filter((item) => item.id !== id));
    if (editandoId === id) {
      setEditandoId(null);
      setErrorEdicion(null);
    }
  }

  function handleAjustarStock(id: string, delta: number): void {
    setLotes((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const nuevaCantidad = Math.min(MAX_CANTIDAD_LOTE, Math.max(1, item.cantidad + delta));
        return { ...item, cantidad: nuevaCantidad };
      })
    );
  }

  function handleIniciarEdicion(lote: LoteMercaderia): void {
    setEditandoId(lote.id);
    setEditCantidad(String(lote.cantidad));
    setEditPrecio(String(lote.precioUnitario));
    setErrorEdicion(null);
  }

  function handleGuardarEdicion(id: string): void {
    const validacion = validarEdicionLote(editCantidad, editPrecio);
    if (!validacion.ok) {
      setErrorEdicion(validacion.error);
      return;
    }

    setLotes((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              cantidad: validacion.data.cantidad,
              precioUnitario: validacion.data.precioUnitario,
            }
          : item
      )
    );
    setEditandoId(null);
    setErrorEdicion(null);
  }

  function handleCargarEjemplos(): void {
    setLotes(crearLotesDeEjemplo(hoyISO));
  }

  function handleAbrirOferta(lote: LoteMercaderia): void {
    setLoteEnOferta(lote);
    setModoModal('oferta');
    setModalAbierto(true);
  }

  function handleAbrirQrDirecto(): void {
    setLoteEnOferta(null);
    setModoModal('qr');
    setModalAbierto(true);
  }

  function handleCerrarModal(): void {
    setModalAbierto(false);
  }

  function handleActualizarAlias(alias: string): void {
    setIdentidad((prev) => ({ ...prev, aliasOCbu: alias }));
  }

  function handleImportarRespaldo(respaldo: RespaldoVenceFacil): void {
    setIdentidad(respaldo.identidad);
    setLotes(respaldo.lotes);
    setCatalogoCodigos(respaldo.catalogoCodigos);
    setEditandoId(null);
  }

  const handleCodigoDetectado = useCallback(
    (codigo: string): void => {
      setCodigoActivo(codigo);
      setErrorForm(null);

      const memorizado = catalogoCodigos[codigo];
      if (memorizado) {
        setProducto(memorizado.producto);
        setPrecioInput(String(memorizado.ultimoPrecio));
        setAvisoCodigo(`Reconocido de tu local (cód. ${codigo}). Elegí fecha y guardá.`);
        return;
      }

      setAvisoCodigo(`Código ${codigo} nuevo. Buscando sugerencia... (al guardar queda memorizado)`);
      void buscarSugerenciaOnline(codigo).then((sugerencia) => {
        if (sugerencia && !productoRef.current.trim()) {
          setProducto(sugerencia);
          setAvisoCodigo(
            `Sugerencia encontrada para cód. ${codigo}. Revisá precio y guardá para memorizarlo.`
          );
        } else {
          setAvisoCodigo(
            `Código ${codigo} listo. Cargá nombre y precio una sola vez para recordarlo siempre.`
          );
        }
      });
    },
    [catalogoCodigos]
  );

  return (
    <div className="app-shell">
      <header className="top-header">
        <div className="brand-block">
          {identidad.logoBase64 ? (
            <img
              src={identidad.logoBase64}
              alt={identidad.nombre ? `Logo de ${identidad.nombre}` : 'Logo del comercio'}
              className="header-logo"
              width={44}
              height={44}
            />
          ) : null}
          <div>
            <span className="eyebrow">
              {identidad.nombre.trim() ? 'VenceFácil • Control de Mostrador' : 'Control de Mostrador'}
            </span>
            <h1>{identidad.nombre.trim() || 'VenceFácil'}</h1>
            {identidad.direccion.trim() ? (
              <span className="header-address">{identidad.direccion.trim()}</span>
            ) : null}
          </div>
        </div>
        <div className="header-right">
          <button
            type="button"
            className="btn-config-header"
            onClick={() => setConfigAbierto(true)}
          >
            Mi Local / Backup
          </button>
          <button type="button" className="btn-qr-header" onClick={handleAbrirQrDirecto}>
            Cobrar QR
          </button>
          <div className="header-date">Hoy: {formatearFechaCortaAr(hoyISO)}</div>
        </div>
      </header>

      <section className="risk-banner" aria-label="Resumen de mercadería en riesgo">
        <div className="risk-main">
          <span className="risk-label">Plata en riesgo esta semana (vencidos y próx. 7 días)</span>
          <strong className="risk-amount">{formatMoneyAr(resumen.plataEnRiesgoSemana)}</strong>
          <span className="risk-sub">
            En alerta (8 a 15 días): <b>{formatMoneyAr(resumen.plataEnAlertaQuincena)}</b>
          </span>
        </div>
        <div className="risk-counters">
          <div className="counter-box counter-expired">
            <span className="counter-num">{resumen.cantidadVencidos}</span>
            <span className="counter-txt">Vencidos</span>
          </div>
          <div className="counter-box counter-critical">
            <span className="counter-num">{resumen.cantidadCriticos}</span>
            <span className="counter-txt">Críticos (≤7d)</span>
          </div>
          <div className="counter-box counter-alert">
            <span className="counter-num">{resumen.cantidadAlertas}</span>
            <span className="counter-txt">Alerta (≤15d)</span>
          </div>
        </div>
      </section>

      <section className="card-panel">
        <h2 className="section-title">Cargar mercadería (10 seg)</h2>
        <form onSubmit={handleAgregarLote} className="quick-form">
          <div className="field-group field-product">
            <div className="product-label-row">
              <label htmlFor="input-producto">Producto / Lote</label>
              <button
                type="button"
                className="btn-scan-inline"
                onClick={() => setScannerAbierto(true)}
              >
                Escanear código
              </button>
            </div>
            <input
              id="input-producto"
              type="text"
              maxLength={80}
              placeholder="Ej: Yogur Ser Frutilla 900g"
              value={producto}
              onChange={(e) => setProducto(e.target.value)}
            />
            {avisoCodigo ? (
              <div className="barcode-status-pill">
                <span>{avisoCodigo}</span>
                <button
                  type="button"
                  className="chip-btn"
                  onClick={() => {
                    setCodigoActivo(null);
                    setAvisoCodigo(null);
                  }}
                >
                  Quitar
                </button>
              </div>
            ) : null}
          </div>

          <div className="field-row">
            <div className="field-group">
              <label htmlFor="input-cantidad">Cantidad (1 a 1.000)</label>
              <input
                id="input-cantidad"
                type="number"
                min={1}
                max={MAX_CANTIDAD_LOTE}
                step={1}
                inputMode="numeric"
                value={cantidadInput}
                onChange={(e) => setCantidadInput(e.target.value)}
              />
            </div>

            <div className="field-group">
              <label htmlFor="input-precio">Precio venta unit. (ARS $)</label>
              <input
                id="input-precio"
                type="text"
                inputMode="decimal"
                placeholder="Ej: 2.100"
                value={precioInput}
                onChange={(e) => setPrecioInput(e.target.value)}
              />
            </div>
          </div>

          <div className="field-group">
            <div className="date-label-row">
              <label htmlFor="input-fecha">Fecha de vencimiento</label>
              <div className="quick-chips" role="group" aria-label="Atajos de fecha">
                <button type="button" className="chip-btn" onClick={() => aplicarAtajoDias(3)}>
                  +3 días
                </button>
                <button type="button" className="chip-btn" onClick={() => aplicarAtajoDias(7)}>
                  +7 días
                </button>
                <button type="button" className="chip-btn" onClick={() => aplicarAtajoDias(15)}>
                  +15 días
                </button>
                <button type="button" className="chip-btn" onClick={() => aplicarAtajoDias(30)}>
                  +30 días
                </button>
              </div>
            </div>
            <input
              id="input-fecha"
              type="date"
              min={fechaMinISO}
              max={fechaMaxISO}
              value={fechaVencimiento}
              onChange={(e) => setFechaVencimiento(e.target.value)}
            />
          </div>

          {errorForm ? <p className="form-error">{errorForm}</p> : null}

          <button type="submit" className="btn-primary">
            Guardar lote en radar
          </button>
        </form>
      </section>

      <section className="card-panel">
        <div className="list-header">
          <h2 className="section-title">Lotes ordenados por urgencia ({lotesVisibles.length})</h2>
          <div className="filter-tabs">
            <button
              type="button"
              className={filtro === 'todos' ? 'tab-btn active' : 'tab-btn'}
              onClick={() => setFiltro('todos')}
            >
              Todos ({lotes.length})
            </button>
            <button
              type="button"
              className={filtro === 'urgentes' ? 'tab-btn active' : 'tab-btn'}
              onClick={() => setFiltro('urgentes')}
            >
              Urgentes ({resumen.cantidadVencidos + resumen.cantidadCriticos})
            </button>
            <button
              type="button"
              className={filtro === 'alerta' ? 'tab-btn active' : 'tab-btn'}
              onClick={() => setFiltro('alerta')}
            >
              En alerta ({resumen.cantidadAlertas})
            </button>
          </div>
        </div>

        {lotesVisibles.length === 0 ? (
          <div className="empty-state">
            <p>No hay lotes cargados en esta vista.</p>
            {lotes.length === 0 ? (
              <button type="button" className="chip-btn" onClick={handleCargarEjemplos}>
                Cargar lotes de ejemplo para probar
              </button>
            ) : null}
          </div>
        ) : (
          <ul className="lote-list">
            {lotesVisibles.map((lote) => {
              const ev = evaluarLote(lote, hoyISO);
              const estaEditando = editandoId === lote.id;
              return (
                <li key={lote.id} className={`lote-item estado-${ev.estado}`}>
                  <div className="lote-info">
                    <div className="lote-title-row">
                      <strong className="lote-name">{lote.producto}</strong>
                      {renderBadgeUrgencia(ev.estado, ev.etiquetaEstado)}
                    </div>
                    <div className="lote-meta">
                      <span>
                        Vence: <b>{formatearFechaCortaAr(lote.fechaVencimiento)}</b>
                      </span>
                      <span>•</span>
                      <span>
                        Stock: <b>{lote.cantidad} unid.</b> a {formatMoneyAr(lote.precioUnitario)}{' '}
                        c/u
                      </span>
                    </div>

                    {estaEditando ? (
                      <>
                        <div className="inline-edit-row">
                          <label className="inline-field">
                            <span>Cant.</span>
                            <input
                              type="number"
                              min={1}
                              max={MAX_CANTIDAD_LOTE}
                              step={1}
                              value={editCantidad}
                              onChange={(e) => setEditCantidad(e.target.value)}
                            />
                          </label>
                          <label className="inline-field">
                            <span>Precio ARS $</span>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={editPrecio}
                              onChange={(e) => setEditPrecio(e.target.value)}
                            />
                          </label>
                          <button
                            type="button"
                            className="chip-btn chip-save"
                            onClick={() => handleGuardarEdicion(lote.id)}
                          >
                            Guardar
                          </button>
                          <button
                            type="button"
                            className="chip-btn"
                            onClick={() => {
                              setEditandoId(null);
                              setErrorEdicion(null);
                            }}
                          >
                            Cancelar
                          </button>
                        </div>
                        {errorEdicion ? <p className="form-error">{errorEdicion}</p> : null}
                      </>
                    ) : null}
                  </div>

                  <div className="lote-actions">
                    <div className="lote-total">
                      <span className="lote-total-label">Valor lote</span>
                      <strong>{formatMoneyAr(ev.valorTotal)}</strong>
                    </div>

                    <div className="lote-btn-group">
                      <div className="stock-stepper" role="group" aria-label="Ajustar stock">
                        <button
                          type="button"
                          className="step-btn"
                          onClick={() => handleAjustarStock(lote.id, -1)}
                          disabled={lote.cantidad <= 1}
                          title="Restar 1 unidad"
                        >
                          -1
                        </button>
                        <button
                          type="button"
                          className="step-btn"
                          onClick={() => handleAjustarStock(lote.id, 1)}
                          disabled={lote.cantidad >= MAX_CANTIDAD_LOTE}
                          title="Sumar 1 unidad"
                        >
                          +1
                        </button>
                      </div>

                      {puedeLiquidarLote(ev.estado) ? (
                        <button
                          type="button"
                          className="btn-offer"
                          onClick={() => handleAbrirOferta(lote)}
                        >
                          Liquidar / Armar Oferta
                        </button>
                      ) : null}

                      <button
                        type="button"
                        className="btn-ghost-edit"
                        onClick={() =>
                          estaEditando ? setEditandoId(null) : handleIniciarEdicion(lote)
                        }
                        title="Editar precio o cantidad"
                      >
                        Editar
                      </button>

                      <button
                        type="button"
                        className="btn-ghost-danger"
                        onClick={() => handleEliminarLote(lote.id)}
                        title="Quitar lote"
                      >
                        Quitar
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <LiquidacionModal
        lote={loteEnOferta}
        modoInicial={modoModal}
        abierto={modalAbierto}
        identidad={identidad}
        onActualizarAlias={handleActualizarAlias}
        onAbrirConfig={() => setConfigAbierto(true)}
        onClose={handleCerrarModal}
      />

      <ConfigRespaldoModal
        abierto={configAbierto}
        identidad={identidad}
        lotes={lotes}
        catalogoCodigos={catalogoCodigos}
        hoyISO={hoyISO}
        onGuardarIdentidad={setIdentidad}
        onImportarRespaldo={handleImportarRespaldo}
        onClose={() => setConfigAbierto(false)}
      />

      <ScannerModal
        abierto={scannerAbierto}
        onCodigoDetectado={handleCodigoDetectado}
        onClose={() => setScannerAbierto(false)}
      />
    </div>
  );
}

/**
 * Regla UI Limpia: no mostrar badges redundantes de "al día" / "OK".
 * Solo destacar cuando hay riesgo real (vencido, crítico o alerta).
 */
function renderBadgeUrgencia(
  estado: EstadoVencimiento,
  etiqueta: string
): React.JSX.Element | null {
  if (estado === 'ok') return null;
  return <span className={`urgency-badge badge-${estado}`}>{etiqueta}</span>;
}
