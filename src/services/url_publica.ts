/** Ruta pública de un recurso de `public/` (`demo/partida.mp4`), a prueba de prefijo: resuelve con `BASE_URL`, nunca contra el documento. */
export const url_publica = (ruta: string, base: string = import.meta.env?.BASE_URL ?? '/'): string => `${base}${ruta.replace(/^\.?\//, '')}`;
