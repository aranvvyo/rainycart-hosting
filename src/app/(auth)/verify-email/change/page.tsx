import { redirect } from 'next/navigation';

/** Email changes are confirmed with a 6-digit code on /dashboard/account. Old links land here. */
export default function VerifyEmailChangePage() {
  redirect('/dashboard/account');
}
