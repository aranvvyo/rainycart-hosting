import { NextRequest, NextResponse } from 'next/server';

const PUBLIC_AUTH_PATHS = new Set([
  '/login',
  '/signup',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
  '/staff-login',
  '/staff/login',
  '/staff/signup',
  '/admin/login',
  '/admin/signup',
  '/staff-invite',
]);

/**
 * Lightweight edge guard for protected areas: if there is no session cookie at all,
 * send the visitor to the correct login page with a return path. Full session verification
 * and role checks still happen server-side in every layout, page and API route.
 * It also assigns a request id for structured logs.
 */
export function middleware(request: NextRequest) {
  const requestId = request.headers.get('x-request-id') || crypto.randomUUID();
  const { pathname, search } = request.nextUrl;
  const hasSession = Boolean(request.cookies.get('rc_session')?.value);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-request-id', requestId);
  const pass = () => {
    const response = NextResponse.next({ request: { headers: requestHeaders } });
    response.headers.set('x-request-id', requestId);
    return response;
  };

  if (hasSession || pathname.startsWith('/api/') || pathname.startsWith('/_next/') || PUBLIC_AUTH_PATHS.has(pathname)) {
    return pass();
  }

  const isAdminArea = pathname === '/admin' || pathname.startsWith('/admin/');
  const isProtected =
    isAdminArea ||
    pathname === '/dashboard' ||
    pathname.startsWith('/dashboard/') ||
    pathname.startsWith('/reseller/dashboard') ||
    pathname.startsWith('/partners/dashboard');

  if (!isProtected) return pass();

  const url = request.nextUrl.clone();
  url.pathname = isAdminArea ? '/admin/login' : '/login';
  url.search = '';
  url.searchParams.set('next', `${pathname}${search}`);
  const response = NextResponse.redirect(url);
  response.headers.set('x-request-id', requestId);
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.svg).*)'],
};
