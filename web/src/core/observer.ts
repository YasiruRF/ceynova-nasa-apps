import type { HorizonProfile, LanderClass, Site } from './types';

type ObserverSite = Pick<Site, 'id' | 'latDeg' | 'lonDegEast'>;

function checkHeight(value: number, label: string): void {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new RangeError(`${label} must be a finite number`);
  }
}

/** Total altitude above the 1737.4 km sphere, for the SAME observer as the horizon.
 * Pass the scenario's selected height so changing it cannot reuse an incompatible profile.
 */
export function resolveObserverAltitudeM(site: ObserverSite, horizon: HorizonProfile, observerHeightM: number): number {
  checkHeight(horizon.groundElevationM, 'groundElevationM');
  checkHeight(horizon.observerHeightM, 'observerHeightM');
  checkHeight(observerHeightM, 'selected observerHeightM');
  if (observerHeightM < 0 || horizon.observerHeightM < 0) {
    throw new RangeError('observerHeightM must be nonnegative');
  }
  if (![site.latDeg, site.lonDegEast, horizon.latDeg, horizon.lonDegEast].every(Number.isFinite)
      || site.id !== horizon.siteId || site.latDeg !== horizon.latDeg || site.lonDegEast !== horizon.lonDegEast
      || observerHeightM !== horizon.observerHeightM) {
    throw new RangeError('a matching horizon is required for the selected site, coordinates and observer height');
  }
  if (horizon.resolutionM === null && horizon.groundElevationM !== 0) {
    throw new RangeError('geometric fallback must explicitly assume zero ground elevation');
  }
  const altitudeM = horizon.groundElevationM + horizon.observerHeightM;
  checkHeight(altitudeM, 'total observer altitude');
  return altitudeM;
}

/** Explicit ASSUMPTION: zero ground relative to the sphere, flat geometric horizon.
 * resolutionM: null is the existing contract's geometric fidelity label.
 */
export function createGeometricHorizon(site: ObserverSite, landerClass: LanderClass, observerHeightM: number): HorizonProfile {
  checkHeight(observerHeightM, 'observerHeightM');
  if (observerHeightM < 0 || !Number.isFinite(site.latDeg) || Math.abs(site.latDeg) > 90
      || !Number.isFinite(site.lonDegEast) || Math.abs(site.lonDegEast) > 180) {
    throw new RangeError('valid coordinates and a nonnegative observer height are required');
  }
  return {
    siteId: site.id, landerClass, latDeg: site.latDeg, lonDegEast: site.lonDegEast,
    groundElevationM: 0, observerHeightM, azStepDeg: 0.5, n: 720,
    elevationDeg: new Float32Array(720), valid: new Uint8Array(720).fill(1),
    partial: false, resolutionM: null,
  };
}
