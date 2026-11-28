import React, { useEffect, useId, useRef, useState } from 'react';
import type { CatalogoCodigos } from '../domain/catalogoCodigos';
import { comprimirLogoABase64, type IdentidadComercio } from '../domain/identidad';
import type { LoteMercaderia } from '../domain/lotes';
import {
  nombreArchivoRespaldo,
  parsearRespaldo,
  serializarRespaldo,
  type RespaldoVenceFacil,
} from '../domain/respaldo';

interface ConfigRespaldoModalProps {
  abierto: boolean;
  identidad: IdentidadComercio;
  lotes: readonly LoteMercaderia[];
  catalogoCodigos: CatalogoCodigos;
  hoyISO: string;
  onGuardarIdentidad: (nueva: IdentidadComercio) => void;
  onImportarRespaldo: (respaldo: RespaldoVenceFacil) => void;
  onClose: () => void;
}

export function ConfigRespaldoModal({
  abierto,
  identidad,
  lotes,
  catalogoCodigos,
  hoyISO,
  onGuardarIdentidad,
  onImportarRespaldo,
  onClose,
}: ConfigRespaldoModalProps): React.JSX.Element {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const titleId = useId();

  const [nombre, setNombre] = useState(identidad.nombre);
  const [direccion, setDireccion] = useState(identidad.direccion);
  const [aliasOCbu, setAliasOCbu] = useState(identidad.aliasOCbu);
  const [logoBase64, setLogoBase64] = useState(identidad.logoBase64);
  const [estadoLogo, setEstadoLogo] = useState<string | null>(null);
  const [estadoBackup, setEstadoBackup] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(
    null
  );
  const [guardadoOk, setGuardadoOk] = useState(false);

  useEffect(() => {
    if (!abierto) return;
    setNombre(identidad.nombre);
    setDireccion(identidad.direccion);
    setAliasOCbu(identidad.aliasOCbu);
    setLogoBase64(identidad.logoBase64);
    setEstadoLogo(null);
    setEstadoBackup(null);
    setGuardadoOk(false);
  }, [abierto, identidad]);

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
        if (pressedOutside && isOutside(e)) dialog.close();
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

  async function handleSeleccionarLogo(e: React.ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = e.target.files?.[0];
    if (!file) return;
    setEstadoLogo('Comprimiendo logo...');
    try {
      const comprimido = await comprimirLogoABase64(file, 240);
      setLogoBase64(comprimido);
      setEstadoLogo('Logo listo y comprimido para uso offline.');
    } catch (err) {
      setEstadoLogo(err instanceof Error ? err.message : 'No se pudo procesar el logo.');
    } finally {
      e.target.value = '';
    }
  }

  function handleGuardar(e: React.FormEvent<HTMLFormElement>): void {
    e.preventDefault();
    onGuardarIdentidad({
      nombre: nombre.trim(),
      direccion: direccion.trim(),
      aliasOCbu: aliasOCbu.trim(),
      logoBase64,
    });
    setGuardadoOk(true);
    window.setTimeout(() => setGuardadoOk(false), 2000);
  }

  function handleExportarJson(): void {
    const identidadActual: IdentidadComercio = {
      nombre: nombre.trim(),
      direccion: direccion.trim(),
      aliasOCbu: aliasOCbu.trim(),
      logoBase64,
    };
    const contenido = serializarRespaldo(identidadActual, lotes, hoyISO, catalogoCodigos);
    const blob = new Blob([contenido], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = nombreArchivoRespaldo(hoyISO);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    const totalCodigos = Object.keys(catalogoCodigos).length;
    setEstadoBackup({
      tipo: 'ok',
      texto: `Respaldo descargado (${lotes.length} lotes y ${totalCodigos} códigos memorizados). Subilo a tu Google Drive para mantenerlo a salvo.`,
    });
  }

  async function handleImportarArchivo(e: React.ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const raw = await file.text();
      const resultado = parsearRespaldo(raw);
      if (!resultado.ok) {
        setEstadoBackup({ tipo: 'error', texto: resultado.error });
      } else {
        onImportarRespaldo(resultado.data);
        setNombre(resultado.data.identidad.nombre);
        setDireccion(resultado.data.identidad.direccion);
        setAliasOCbu(resultado.data.identidad.aliasOCbu);
        setLogoBase64(resultado.data.identidad.logoBase64);
        setEstadoBackup({
          tipo: 'ok',
          texto: `Respaldo restaurado: ${resultado.data.lotes.length} lotes y datos del local.`,
        });
      }
    } catch {
      setEstadoBackup({ tipo: 'error', texto: 'No se pudo leer el archivo seleccionado.' });
    } finally {
      e.target.value = '';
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
          <span className="eyebrow">Identidad y Respaldo Offline</span>
          <h1 id={titleId} className="modal-title">
            Mi Local y Backup JSON
          </h1>
        </div>
        <button
          type="button"
          className="btn-close-modal"
          onClick={handleCerrar}
          aria-label="Cerrar configuración"
        >
          Cerrar
        </button>
      </div>

      <div className="modal-body">
        <form className="quick-form" onSubmit={handleGuardar}>
          <div className="field-group">
            <label htmlFor="cfg-nombre">Nombre del comercio</label>
            <input
              id="cfg-nombre"
              type="text"
              autoFocus
              placeholder="Ej: Almacén Don Pepe"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
            />
          </div>

          <div className="field-group">
            <label htmlFor="cfg-direccion">Dirección del local (aparece en la placa 9:16)</label>
            <input
              id="cfg-direccion"
              type="text"
              placeholder="Ej: Av. San Martín 1450"
              value={direccion}
              onChange={(e) => setDireccion(e.target.value)}
            />
          </div>

          <div className="field-group">
            <label htmlFor="cfg-alias">Alias o CBU / CVU para cobro QR</label>
            <input
              id="cfg-alias"
              type="text"
              placeholder="Ej: almacen.donpepe.mp"
              value={aliasOCbu}
              onChange={(e) => setAliasOCbu(e.target.value)}
            />
          </div>

          <div className="field-group">
            <label htmlFor="cfg-logo">Logo del local (se comprime y guarda offline)</label>
            <div className="logo-picker-row">
              {logoBase64 ? (
                <img
                  src={logoBase64}
                  alt="Vista previa del logo"
                  className="logo-preview-thumb"
                  width={56}
                  height={56}
                />
              ) : (
                <div className="logo-placeholder-thumb">Sin logo</div>
              )}
              <div className="logo-picker-actions">
                <input
                  id="cfg-logo"
                  type="file"
                  accept="image/*"
                  onChange={handleSeleccionarLogo}
                  className="file-input-compact"
                />
                {logoBase64 ? (
                  <button
                    type="button"
                    className="btn-ghost-danger"
                    onClick={() => {
                      setLogoBase64('');
                      setEstadoLogo('Logo quitado. Guardá los cambios para aplicar.');
                    }}
                  >
                    Quitar logo
                  </button>
                ) : null}
              </div>
            </div>
            {estadoLogo ? <span className="helper-note">{estadoLogo}</span> : null}
          </div>

          <button type="submit" className="btn-primary">
            {guardadoOk ? 'Datos del local guardados' : 'Guardar identidad del local'}
          </button>
        </form>

        <div className="backup-box">
          <h2 className="backup-title">Respaldo de datos (JSON)</h2>
          <p className="backup-note">
            Todo se guarda en este dispositivo sin costo. Exportá tu archivo JSON una vez por semana
            y guardalo en tu <b>Google Drive</b> para no perder datos si limpiás el navegador o
            cambiás de celular/PC.
          </p>

          <div className="backup-actions">
            <button type="button" className="btn-secondary" onClick={handleExportarJson}>
              Exportar respaldo (.json)
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => importInputRef.current?.click()}
            >
              Importar respaldo (.json)
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportarArchivo}
              hidden
            />
          </div>

          {estadoBackup ? (
            <p className={estadoBackup.tipo === 'error' ? 'form-error' : 'backup-success'}>
              {estadoBackup.texto}
            </p>
          ) : null}
        </div>
      </div>
    </dialog>
  );
}
