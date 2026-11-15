/**
 * Capability registry: one honest list of what CeyNova can and cannot do today.
 * UI placeholders read this instead of hard-coding claims. Statuses reflect the repository audit
 * (docs/PROJECT_AUDIT.md); change a status only when the code or data actually changes.
 */
export type CapabilityStatus =
  | 'IMPLEMENTED'
  | 'PARTIALLY_IMPLEMENTED'
  | 'FRONTEND_READY'
  | 'BACKEND_REQUIRED'
  | 'DATA_REQUIRED'
  | 'SCIENTIFIC_VALIDATION_REQUIRED'
  | 'NOT_AVAILABLE';

export interface Capability {
  id: string;
  name: string;
  status: CapabilityStatus;
  requiredData: string;
  requiredService: string;
  requiredCalculations: string;
  component: string;
  dependencies: string[];
  notes: string;
}

export const CAPABILITIES: readonly Capability[] = [
  {
    id: 'ephemeris', name: 'Sun and Earth positions', status: 'IMPLEMENTED',
    requiredData: 'Precomputed ephemeris years (data/ephemeris)', requiredService: 'None at runtime (static files)',
    requiredCalculations: 'Selenographic Sun and Earth direction from SPICE, interpolated', component: 'core/ephemeris.ts',
    dependencies: [], notes: 'Years without a file are refused; nothing is extrapolated.',
  },
  {
    id: 'sun-earth-intervals', name: 'Sun above terrain horizon and line of sight to Earth', status: 'IMPLEMENTED',
    requiredData: 'Ephemeris and horizon profile per site', requiredService: 'Web Worker (worker/intervals.worker.ts)',
    requiredCalculations: 'Elevation against horizon plus margin, interval partition', component: 'core/visibility.ts',
    dependencies: ['ephemeris', 'terrain-horizon'], notes: 'Geometric visibility only. Not a communications link or a power value.',
  },
  {
    id: 'terrain-horizon', name: 'Terrain-aware horizon', status: 'PARTIALLY_IMPLEMENTED',
    requiredData: 'LOLA-derived DEM horizon files per site', requiredService: 'Backend horizon API for custom points',
    requiredCalculations: 'Horizon elevation by azimuth from DEM', component: 'data/horizon.ts',
    dependencies: [], notes: 'Sites without a horizon file fall back to the flat geometric tier and are labelled so.',
  },
  {
    id: 'custom-coordinates', name: 'Custom coordinate evaluation', status: 'PARTIALLY_IMPLEMENTED',
    requiredData: 'DEM coverage at the point', requiredService: 'Backend (VITE_BACKEND_URL)',
    requiredCalculations: 'Horizon from DEM at arbitrary lat/lon', component: 'ui/SitePicker/customSite.ts',
    dependencies: ['terrain-horizon'], notes: 'Backend down or point outside coverage: result is labelled geometric.',
  },
  {
    id: 'timeline', name: 'Synchronised timeline and playback', status: 'IMPLEMENTED',
    requiredData: 'None', requiredService: 'None', requiredCalculations: 'Clock store drives every view',
    component: 'ui/Timeline, ui/TimeControls', dependencies: ['sun-earth-intervals'], notes: 'Events: sunrise, sunset, Earthrise, Earthset.',
  },
  {
    id: 'scenario-compare', name: 'Scenario comparison', status: 'PARTIALLY_IMPLEMENTED',
    requiredData: 'Results for each scenario', requiredService: 'None', requiredCalculations: 'Metric differences with supported summary',
    component: 'ui/Compare', dependencies: ['sun-earth-intervals'], notes: 'A/B implemented. A third scenario column is unverified.',
  },
  {
    id: 'user-constraints', name: 'User-defined feasibility constraints', status: 'PARTIALLY_IMPLEMENTED',
    requiredData: 'None', requiredService: 'None', requiredCalculations: 'Constraint evaluation per scenario',
    component: 'core/scoring.ts', dependencies: ['scenario-compare'], notes: 'Example profiles exist. Free-form user thresholds in the UI are not confirmed.',
  },
  {
    id: 'solar-power', name: 'Solar energy estimate', status: 'PARTIALLY_IMPLEMENTED',
    requiredData: 'Panel area, efficiency, degradation, orientation', requiredService: 'None',
    requiredCalculations: 'Incidence angle times illustrative input', component: 'ui/PowerPanel',
    dependencies: ['sun-earth-intervals'], notes: 'Illustrative only. Never shown as generated electrical power.',
  },
  {
    id: 'solar-incidence', name: 'Solar incidence angle on a surface', status: 'DATA_REQUIRED',
    requiredData: 'Lander surface and panel orientation, local slope', requiredService: 'None',
    requiredCalculations: 'Angle between Sun vector and surface normal', component: 'none',
    dependencies: ['terrain-horizon'], notes: 'Needs orientation inputs and slope data before any value is shown.',
  },
  {
    id: 'slope-analysis', name: 'Surface slope and elevation map layer', status: 'DATA_REQUIRED',
    requiredData: 'LOLA slope and elevation rasters', requiredService: 'Backend tile or raster service',
    requiredCalculations: 'Slope from DEM, legend binning', component: 'none',
    dependencies: ['terrain-horizon'], notes: 'Terrain analysis is awaiting validated elevation data.',
  },
  {
    id: 'comms-link', name: 'Communication link availability', status: 'NOT_AVAILABLE',
    requiredData: 'Antenna pattern, link budget, ground-station schedule', requiredService: 'Link-budget service',
    requiredCalculations: 'Link margin over geometric visibility', component: 'none',
    dependencies: ['sun-earth-intervals'], notes: 'Only geometric line of sight to Earth is available.',
  },
  {
    id: 'mission-db', name: 'Curated mission and site database', status: 'PARTIALLY_IMPLEMENTED',
    requiredData: 'data/sites.json with provenance per entry', requiredService: 'None',
    requiredCalculations: 'None', component: 'data/sites.ts',
    dependencies: [], notes: 'Distinguishing historical, planned, proposed and user-defined sites in the UI must be verified.',
  },
] as const;

export const capability = (id: string): Capability | undefined => CAPABILITIES.find((c) => c.id === id);

/** Plain-language state line for placeholders, e.g. terrain analysis. */
export const pendingMessage = (id: string): string => {
  const c = capability(id);
  if (!c || c.status === 'IMPLEMENTED') return '';
  return `${c.name}: ${c.status.toLowerCase().replace(/_/g, ' ')}. ${c.notes}`;
};
