/** Voces de narración del video de la portada. Cada una es una pista mp3 (public/demo/voces/<id>.mp3) con la misma duración que el video.
 *  Debe coincidir con public/demo/voces/voces.json (lo genera video/scripts/generar_voces.mjs; una prueba lo comprueba). */
export interface demo_voice {
  id: string;
  country: string;
  name: string;
  gender: 'hombre' | 'mujer';
}

export const demo_voices: readonly demo_voice[] = [
  { id: 'es-MX-JorgeNeural', country: 'México', name: 'Jorge', gender: 'hombre' },
  { id: 'es-MX-DaliaNeural', country: 'México', name: 'Dalia', gender: 'mujer' },
  { id: 'es-CO-GonzaloNeural', country: 'Colombia', name: 'Gonzalo', gender: 'hombre' },
  { id: 'es-CO-SalomeNeural', country: 'Colombia', name: 'Salomé', gender: 'mujer' },
  { id: 'es-AR-TomasNeural', country: 'Argentina', name: 'Tomás', gender: 'hombre' },
  { id: 'es-AR-ElenaNeural', country: 'Argentina', name: 'Elena', gender: 'mujer' },
  { id: 'es-CL-LorenzoNeural', country: 'Chile', name: 'Lorenzo', gender: 'hombre' },
  { id: 'es-CL-CatalinaNeural', country: 'Chile', name: 'Catalina', gender: 'mujer' },
  { id: 'es-PE-AlexNeural', country: 'Perú', name: 'Alex', gender: 'hombre' },
  { id: 'es-PE-CamilaNeural', country: 'Perú', name: 'Camila', gender: 'mujer' },
  { id: 'es-US-AlonsoNeural', country: 'Estados Unidos', name: 'Alonso', gender: 'hombre' },
  { id: 'es-US-PalomaNeural', country: 'Estados Unidos', name: 'Paloma', gender: 'mujer' },
  { id: 'es-VE-SebastianNeural', country: 'Venezuela', name: 'Sebastián', gender: 'hombre' },
  { id: 'es-VE-PaolaNeural', country: 'Venezuela', name: 'Paola', gender: 'mujer' },
  { id: 'es-ES-HelenaSAPI', country: 'España', name: 'Helena', gender: 'mujer' },
];

export const default_demo_voice = 'es-MX-JorgeNeural';
export const demo_voice_storage_key = 'battleship.voz_demo';
export const demo_voice_label = (v: demo_voice) => `${v.country} · ${v.name} (${v.gender})`;
