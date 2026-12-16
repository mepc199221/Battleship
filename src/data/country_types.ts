export type fleet_level = 1 | 2 | 3;

export interface country_info {
  /** Nombre tal como aparece en world-atlas (properties.name). */
  name_en: string;
  name_es: string;
  /** Alias en español (sin acentos, minúsculas) para reconocimiento por voz. */
  aliases: string[];
  /** 1 = Recluta, 2 = Veterano, 3 = Élite. */
  level: fleet_level;
}
