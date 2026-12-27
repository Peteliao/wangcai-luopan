import { resolveSynastryPerson, DEFAULT_SHARED_CONFIG } from './resolve-person';
import { buildBaziSynastry } from './bazi-synastry';
import { buildZwdsSynastry } from './zwds-synastry';
import { computePeriodSync } from './period-sync';
import { buildDimensions } from './dimensions';
import { buildSynastrySignals, buildSynastryFacts } from './signals';
import { buildCoupleNamingContext, scanCandidateDates } from './naming';
import type { AggregatedWarning, CoupleInput, SynastryResult } from './types';

export * from './types';
export * from './resolve-person';
export * from './bazi-synastry';
export * from './zwds-synastry';
export * from './period-sync';
export * from './dimensions';
export * from './signals';
export * from './naming';
export * from './worker';

export { computeSynastry, type ComputeSynastryOptions } from './compute';
export { scanCandidateDates } from './naming';
