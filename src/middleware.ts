import { NextRequest, NextResponse } from 'next/server';

/**
 * Lightweight edge redirect for protected areas: if there is no session cookie at all,
 * send the visitor to the login page with a return path. Full session verification and
 * role checks still happen server-side in every layout, page and API route.
 */
export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const hasSession = Boolean(request.cookies.get('rc_session')?.value);
  if (hasSession) return NextResponse.next();

  if (pathname.startsWith('/api/') || pathname.startsWith('/_next/') || pathname === '/login' || pathname === '/register') {
    return NextResponse.next();
  }
  if (pathname.startsWith('/admin') || pathname.startsWith('/dashboard') || pathname.startsWith('/reseller/dashboard')) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.search = '';
    url.searchParams.set('next', `${pathname}${search}`);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/dashboard/:path*', '/admin/:path*', '/reseller/dashboard/:path*'],
};
