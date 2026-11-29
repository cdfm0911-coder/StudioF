// Geolocalización del gimnasio (Jalpan de Serra, Querétaro).
// Las coordenadas coinciden con las del pronóstico del tiempo (lib/weather.ts).
// La comprobación depende del GPS del teléfono: es una ayuda, no una prueba
// de presencia. La validación fuerte es la aprobación del admin + los
// constraints UNIQUE de la base de datos.

/** Coordenadas del gimnasio (Jalpan, Querétaro). */
export const GYM_LAT = 21.23;
export const GYM_LON = -99.48;

/** Radio permitido para fichar, en metros. */
export const GYM_RADIUS_M = 500;

/** Distancia en metros entre dos coordenadas (fórmula de Haversine). */
export function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000; // radio de la Tierra en metros
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** ¿Está el teléfono dentro del radio del gimnasio? Devuelve también la distancia. */
export function isWithinGym(lat: number, lon: number): { ok: boolean; distanceM: number } {
  const distanceM = haversineMeters(lat, lon, GYM_LAT, GYM_LON);
  return { ok: distanceM <= GYM_RADIUS_M, distanceM };
}
