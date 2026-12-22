import type { ProviderAdapter } from '@/lib/types';
import { MockProviderAdapter } from './mock';
import { PayVesselProviderAdapter } from './payvessel';
import { VtuProviderAdapter } from './vtu';
import { ADAPTER_SERVICE_SUPPORT } from './capabilities';

const adapters = new Map<string, ProviderAdapter>();

function register(adapter: ProviderAdapter) {
  adapters.set(adapter.key, adapter);
}

register(new VtuProviderAdapter('tekbhub', 'TekB Hub', [...ADAPTER_SERVICE_SUPPORT.tekbhub]));
register(new VtuProviderAdapter('maatopup', 'Maatopup', [...ADAPTER_SERVICE_SUPPORT.maatopup]));
register(new VtuProviderAdapter('quicklysim', 'QuicklySIM', [...ADAPTER_SERVICE_SUPPORT.quicklysim]));
register(new VtuProviderAdapter('generic', 'Generic JSON API', [...ADAPTER_SERVICE_SUPPORT.generic]));
register(new PayVesselProviderAdapter());
register(new MockProviderAdapter());

export function getAdapter(adapterKey: string): ProviderAdapter | null {
  return adapters.get(adapterKey) ?? null;
}

export function listAdapters(): Array<{ key: string; label: string }> {
  return Array.from(adapters.values()).map((a) => ({ key: a.key, label: a.label }));
}

export { MockProviderAdapter, VtuProviderAdapter };
