import type { Metadata } from 'next';
import { PreferencesForm } from '@/components/account-client';
import { PageHeader } from '@/components/ui';

export const metadata: Metadata = { title: 'Settings' };

export default function SettingsPage() {
  return (
    <div>
      <PageHeader title="Settings" description="Choose how RainyCart looks and which currency prices display in. These preferences belong to your account and follow you across the public site, checkout and dashboard." />
      <div className="max-w-3xl"><PreferencesForm /></div>
    </div>
  );
}
