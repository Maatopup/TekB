import type { ServiceType } from '@/lib/constants';
import type { ProviderRequest, ProviderResult, ProviderRow, VerifyRequest, VerifyResult } from '@/lib/types';
import { BaseProviderAdapter } from './base';
import { randomString } from '@/lib/crypto';

/**
 * Deterministic sandbox provider used for demos, QA and failover tests.
 * Behaviour is driven by the recipient suffix so testers can reproduce every
 * path without real money:
 *   0000 → definitive failure (next provider is tried)
 *   0001 → the primary provider fails and the backup succeeds (failover demo)
 *   0002 → provider accepts and settles asynchronously (PENDING → reconciled)
 *   0003 → every provider fails definitively (automatic refund)
 *   0004 → response lost / timeout (UNKNOWN, reconciliation path)
 *   other → success
 */
export class MockProviderAdapter extends BaseProviderAdapter {
  key = 'mock';
  label = 'Sandbox Simulator';

  constructor(private failureRate = 0) {
    super();
  }

  supports(service: ServiceType): boolean {
    return ['DATA', 'AIRTIME', 'ELECTRICITY', 'CABLE', 'RECHARGE_PIN', 'EXAM_PIN'].includes(service);
  }

  private delay() {
    return new Promise((resolve) => setTimeout(resolve, 120 + Math.random() * 280));
  }

  async purchase(request: ProviderRequest): Promise<ProviderResult> {
    const started = Date.now();
    await this.delay();
    const latencyMs = Date.now() - started;
    const recipient = request.transaction.recipient.replace(/\D/g, '');
    const providerRef = `SIM-${randomString(10)}`;
    const last4 = recipient.slice(-4);

    if (last4 === '0003') {
      return {
        outcome: 'FAILED',
        message: 'Sandbox: provider rejected this transaction',
        providerRef,
        definitive: true,
        latencyMs,
        httpStatus: 400,
        errorCode: 'simulated_failure',
      };
    }
    if (last4 === '0000') {
      return {
        outcome: 'FAILED',
        message: 'Sandbox: simulated provider outage for this recipient',
        providerRef,
        definitive: true,
        latencyMs,
        httpStatus: 502,
        errorCode: 'simulated_outage',
      };
    }
    if (last4 === '0004') {
      return {
        outcome: 'UNKNOWN',
        message: 'Sandbox: response lost after provider accepted the request',
        providerRef,
        definitive: false,
        latencyMs,
        httpStatus: 0,
        errorCode: 'timeout',
      };
    }

    if (last4 === '0002') {
      return {
        outcome: 'PENDING',
        message: 'Sandbox: provider queued the transaction for settlement',
        providerRef,
        definitive: true,
        latencyMs,
        httpStatus: 202,
      };
    }

    if (last4 === '0001' && !request.provider.name.toLowerCase().includes('hub b')) {
      return {
        outcome: 'FAILED',
        message: 'Sandbox: primary provider could not fulfil (failover demo)',
        providerRef,
        definitive: true,
        latencyMs,
        httpStatus: 503,
        errorCode: 'simulated_primary_failure',
      };
    }

    if (this.failureRate > 0 && Math.random() < this.failureRate) {
      return {
        outcome: 'FAILED',
        message: 'Sandbox: random transient failure',
        providerRef,
        definitive: true,
        latencyMs,
        httpStatus: 503,
        errorCode: 'random_failure',
      };
    }

    const success: ProviderResult = {
      outcome: 'SUCCESS',
      message: 'Sandbox: transaction completed successfully',
      providerRef,
      latencyMs,
      httpStatus: 200,
      definitive: true,
      customerName: 'Sandbox Customer',
    };

    if (request.transaction.service === 'ELECTRICITY') {
      success.token = randomString(20);
      success.units = (request.transaction.amount / 100 / 62.5).toFixed(1);
    }
    if (request.transaction.service === 'RECHARGE_PIN' || request.transaction.service === 'EXAM_PIN') {
      success.pins = [
        {
          serial: `SIM-${randomString(8)}`,
          pin: `${randomString(4)}-${randomString(4)}-${randomString(4)}-${randomString(4)}`,
        },
      ];
    }
    return success;
  }

  async verify(request: VerifyRequest): Promise<VerifyResult> {
    await this.delay();
    if (request.recipient.endsWith('0000')) {
      return { success: false, message: 'Sandbox: customer not found for this number' };
    }
    const names = [
      'ADEBAYO OLUWASEUN JOHNSON',
      'CHIAMAKA NGRACE OKAFOR',
      'MUSA IBRAHIM ABUBAKAR',
      'FATIMA AISHA BELLO',
      'OLUWATOBILOBA A ADEYEMI',
    ];
    const index = Number(request.recipient.slice(-1)) % names.length;
    return {
      success: true,
      customerName: names[Number.isFinite(index) ? index : 0],
      address: '12 Sandbox Avenue, Ikeja, Lagos',
      meterType: request.meterType,
      accountNumber: request.recipient,
      message: 'Customer verified (sandbox)',
      raw: { provider: 'mock', verified: true },
    };
  }

  async testConnection(provider: ProviderRow) {
    await this.delay();
    return {
      ok: true,
      message: `Sandbox ready for ${provider.name}`,
      latencyMs: 180,
    };
  }
}

/** Used by reconciliation tests: sandbox pending payments settle after 8s. */
export function mockPendingHasSettled(startedAt: Date): boolean {
  return Date.now() - startedAt.getTime() > 8000;
}
