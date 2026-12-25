import { Footer } from '@/components/footer';
import { PublicNav } from '@/components/public-chrome';
import { getViewer, isStaff } from '@/lib/auth';

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const viewer = await getViewer().catch(() => null);
  const navViewer = viewer
    ? {
        loggedIn: true,
        name: viewer.name,
        isStaff: isStaff(viewer),
        staffHref: isStaff(viewer) ? '/admin' : '/dashboard',
      }
    : { loggedIn: false };
  return (
    <div className="flex min-h-screen flex-col">
      <PublicNav viewer={navViewer} />
      <main id="main-content" className="flex-1">
        {children}
      </main>
      <Footer />
    </div>
  );
}
