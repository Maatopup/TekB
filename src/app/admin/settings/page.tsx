import { getAuth } from '@/lib/auth';
import { PageHeader } from '@/components/page-header';
import { SettingsClient } from './settings-client';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Settings' };

export default async function AdminSettingsPage() {
  const auth = await getAuth();
  if (!auth) return null;
  const tenant = auth.tenant;

  return (
    <div>
      <PageHeader
        title="Brand settings"
        description="White-label your platform — identity, colours, features, fees, discounts and transaction limits."
      />
      <SettingsClient
        tenant={{
          name: tenant.name,
          legalName: tenant.legalName,
          tagline: tenant.tagline,
          description: tenant.description,
          primaryColor: tenant.primaryColor,
          accentColor: tenant.accentColor,
          logoUrl: tenant.logoUrl,
          supportEmail: tenant.supportEmail,
          supportPhone: tenant.supportPhone,
          whatsappNumber: tenant.whatsappNumber,
          kycRequiredForFunding: tenant.kycRequiredForFunding,
          storefrontEnabled: tenant.storefrontEnabled,
          referralEnabled: tenant.referralEnabled,
          whatsappEnabled: tenant.whatsappEnabled,
          maintenanceMode: tenant.maintenanceMode,
          apiMode: tenant.apiMode,
          settings: tenant.settingsJson ?? {},
        }}
      />
    </div>
  );
}
