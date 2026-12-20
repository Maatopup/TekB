import type { ProviderAdapter } from '@/lib/types';
import { MockProviderAdapter } from './mock';
import { PayVesselProviderAdapter } from './payvessel';
import { VtuProviderAdapter } from './vtu';

const adapters = new Map<string, ProviderAdapter>();

function register(adapter: ProviderAdapter) {
  adapters.set(adapter.key, adapter);
}

register(new VtuProviderAdapter('tekbhub', 'TekB Hub'));
register(new VtuProviderAdapter('maatopup', 'Maatopup', ['DATA', 'AIRTIME', 'ELECTRICITY', 'CABLE', 'EXAM_PIN']));
register(new VtuProviderAdapter('quicklysim', 'QuicklySIM', ['DATA', 'AIRTIME']));
register(new VtuProviderAdapter('generic', 'Generic JSON API'));
register(new PayVesselProviderAdapter());
register(new MockProviderAdapter());

export function getAdapter(adapterKey: string): ProviderAdapter | null {
  return adapters.get(adapterKey) ?? null;
}

export function listAdapters(): Array<{ key: string; label: string }> {
  return Array.from(adapters.values()).map((a) => ({ key: a.key, label: a.label }));
}

export { MockProviderAdapter, VtuProviderAdapter };
