/**
 * Body sizes used by the renderer. The scenes are drawn at true scale:
 * 1 world unit = 1 Moon radius (docs/CONTRACTS.md section 8).
 *
 * Sources:
 *  - Moon radius: docs/CONTRACTS.md section 8 (1737.4 km).
 *  - Earth radius: IAU 2015 Resolution B3 nominal equatorial radius is 6378.1 km; the
 *    renderer draws Earth as a sphere, so it uses the mean radius 6371.0 km
 *    (NASA Earth Fact Sheet, volumetric mean radius).
 *  - Sun radius: IAU 2015 Resolution B3 nominal solar radius, 695 700 km.
 * Drawing Earth as a perfect sphere is an assumption of the renderer, not NASA data.
 */
export const MOON_RADIUS_KM = 1737.4;
export const EARTH_RADIUS_KM = 6371.0;
export const SUN_RADIUS_KM = 695_700;

/** Radii in world units (Moon radii). */
export const MOON_RADIUS = 1;
export const EARTH_RADIUS = EARTH_RADIUS_KM / MOON_RADIUS_KM;
export const SUN_RADIUS = SUN_RADIUS_KM / MOON_RADIUS_KM;

export const kmToWorld = (km: number): number => km / MOON_RADIUS_KM;
