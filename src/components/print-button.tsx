'use client';

import { Printer } from 'lucide-react';
import { Button } from '@/components/ui';

export function PrintButton({ label = 'Print / Save PDF' }: { label?: string }) {
  return (
    <Button type="button" variant="secondary" size="md" onClick={() => window.print()} className="print:hidden">
      <Printer className="h-4 w-4" /> {label}
    </Button>
  );
}
