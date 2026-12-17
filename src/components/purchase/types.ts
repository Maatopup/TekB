export interface CustomerVerificationData {
  customerName: string;
  address?: string;
  meterType?: string;
  accountNumber: string;
  billerName: string;
  verificationToken: string;
  providerName: string;
}

export interface BillerOption {
  id: string;
  service: string;
  code: string;
  name: string;
  shortName: string | null;
  requiresValidation: boolean;
  meterTypes: string[];
}
