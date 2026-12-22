import type { ServiceType } from '@/lib/constants';

/**
 * Which VTU services each adapter can actually fulfil. The routing UI uses
 * this to only offer valid assignments, and the routing engine skips any
 * historical row that points at an unsupported service.
 */
export const ADAPTER_SERVICE_SUPPORT: Record<string, readonly ServiceType[]> = {
  mock: ['DATA', 'AIRTIME', 'ELECTRICITY', 'CABLE', 'RECHARGE_PIN', 'EXAM_PIN'],
  tekbhub: ['DATA', 'AIRTIME', 'ELECTRICITY', 'CABLE', 'RECHARGE_PIN', 'EXAM_PIN'],
  maatopup: ['DATA', 'AIRTIME', 'ELECTRICITY', 'CABLE', 'EXAM_PIN'],
  quicklysim: ['DATA', 'AIRTIME'],
  generic: ['DATA', 'AIRTIME', 'ELECTRICITY', 'CABLE', 'RECHARGE_PIN', 'EXAM_PIN'],
  payvessel: [],
  whatsapp: [],
};

export function adapterSupportsService(adapterKey: string, service: ServiceType): boolean {
  const supported = ADAPTER_SERVICE_SUPPORT[adapterKey];
  // Unknown/custom adapters are assumed capable; the adapter registry is the
  // final gate when a purchase is actually routed.
  return supported ? supported.includes(service) : true;
}
