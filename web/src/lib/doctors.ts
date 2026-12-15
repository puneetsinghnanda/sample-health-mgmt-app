import { api } from '../api/client';
import type { DoctorSummary } from '../api/types';

/** Every doctor (optionally only one status), read 20 at a time from the paged API. */
export async function loadAllDoctors(status?: 'ACTIVE' | 'INACTIVE'): Promise<DoctorSummary[]> {
  const all: DoctorSummary[] = [];
  for (let page = 1; page <= 20; page++) {
    const r = await api.doctors({ status, page });
    all.push(...r.items);
    if (all.length >= r.total || r.items.length === 0) break;
  }
  return all;
}
