export interface IdentidadComercio {
  nombre: string;
  direccion: string;
  logoBase64: string;
  aliasOCbu: string;
}

export const IDENTIDAD_STORAGE_KEY = 'vence_facil_identidad_v1';
const LEGACY_ALIAS_KEY = 'vence_facil_alias_v1';

export const IDENTIDAD_VACIA: IdentidadComercio = {
  nombre: '',
  direccion: '',
  logoBase64: '',
  aliasOCbu: '',
};

export function sanitizarIdentidad(raw: unknown): IdentidadComercio {
  if (typeof raw !== 'object' || raw === null) {
    return { ...IDENTIDAD_VACIA };
  }
  const obj = raw as Record<string, unknown>;
  const logoRaw = typeof obj.logoBase64 === 'string' ? obj.logoBase64.trim() : '';
  const logoValido = logoRaw.startsWith('data:image/') ? logoRaw : '';

  return {
    nombre: typeof obj.nombre === 'string' ? obj.nombre.slice(0, 80) : '',
    direccion: typeof obj.direccion === 'string' ? obj.direccion.slice(0, 120) : '',
    logoBase64: logoValido,
    aliasOCbu: typeof obj.aliasOCbu === 'string' ? obj.aliasOCbu.slice(0, 80) : '',
  };
}

export function leerIdentidadGuardada(): IdentidadComercio {
  try {
    const raw = localStorage.getItem(IDENTIDAD_STORAGE_KEY);
    if (raw) {
      return sanitizarIdentidad(JSON.parse(raw) as unknown);
    }
    const legacyAlias = localStorage.getItem(LEGACY_ALIAS_KEY) ?? '';
    return {
      ...IDENTIDAD_VACIA,
      aliasOCbu: legacyAlias.slice(0, 80),
    };
  } catch {
    return { ...IDENTIDAD_VACIA };
  }
}

export function guardarIdentidad(identidad: IdentidadComercio): void {
  try {
    const limpia = sanitizarIdentidad(identidad);
    localStorage.setItem(IDENTIDAD_STORAGE_KEY, JSON.stringify(limpia));
    localStorage.setItem(LEGACY_ALIAS_KEY, limpia.aliasOCbu);
  } catch {
    // Ignorar si el almacenamiento está lleno o bloqueado
  }
}

/**
 * Comprime una imagen elegida por el usuario a un data URL base64 liviano
 * (máx. 240x240 px, calidad 0.82) apto para localStorage y placas 9:16.
 */
export async function comprimirLogoABase64(file: File, maxLado = 240): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Elegí un archivo de imagen válido (PNG, JPG o WebP).');
  }

  const dataUrlOriginal = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('No se pudo leer la imagen.'));
    };
    reader.onerror = () => reject(new Error('Error leyendo el archivo de imagen.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('No se pudo procesar la imagen seleccionada.'));
    image.src = dataUrlOriginal;
  });

  const escala = Math.min(1, maxLado / Math.max(img.width || 1, img.height || 1));
  const ancho = Math.max(1, Math.round(img.width * escala));
  const alto = Math.max(1, Math.round(img.height * escala));

  const canvas = document.createElement('canvas');
  canvas.width = ancho;
  canvas.height = alto;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Tu navegador no soporta compresión de imágenes en canvas.');
  }

  ctx.clearRect(0, 0, ancho, alto);
  ctx.drawImage(img, 0, 0, ancho, alto);

  // Usar WebP si el navegador lo soporta (mantiene transparencia con peso mínimo), si no PNG/JPEG
  const webp = canvas.toDataURL('image/webp', 0.82);
  if (webp.startsWith('data:image/webp')) {
    return webp;
  }
  return canvas.toDataURL('image/png');
}
