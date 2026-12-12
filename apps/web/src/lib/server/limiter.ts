import { TokenBucket } from '@tidal/core';

/**
 * One bucket for the whole process, shared by the dashboard stats, the cleanup
 * job and the import/review flows. Without this each client would get its own
 * bucket and the aggregate rate against Tidal would multiply.
 */
export const tidalLimiter = new TokenBucket();
