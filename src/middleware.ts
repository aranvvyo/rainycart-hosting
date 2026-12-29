import { NextRequest, NextResponse } from 'next/server';

/**
 * Lightweight edge guard for protected areas: if there is no session cookie at all,
 * send the visitor to the login page with a return path. Full session verification and
 * role checks still happen server-side in every layout, page and API route.
 * It also assigns a request id for structured logs.
 */
export function middleware(request: NextRequest) {
  const requestId = request.headers.get('x-request-id') || crypto.randomUUID();
  const { pathname, search } = request.nextUrl;
  const hasSession = Boolean(request.cookies.get('rc_session')?.value);

  if (!hasSession && pathname.startsWith('/admin') === false && pathname.startsWith('/dashboard') === false && pathname.startsWith('/reseller/dashboard') === false && pathname.startsWith('/partners/dashboard') === false) {
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set('x-request-id', requestId);
    const response = NextResponse.next({ request: { headers: requestHeaders } });
    response.headers.set('x-request-id', requestId);
    return response;
  }

  if (hasSession || pathname.startsWith('/api/') || pathname.startsWith('/_next/') || pathname === '/login' || pathname === '/register') {
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set('x-request-id', requestId);
    const response = NextResponse.next({ request: { headers: requestHeaders } });
    response.headers.set('x-request-id', requestId);
    return response;
  }
  if (pathname.startsWith('/admin') || pathname.startsWith('/dashboard') || pathname.startsWith('/reseller/dashboard') || pathname.startsWith('/partners/dashboard')) {
    const url = request.nextUrl.clone();
    url.pathname = pathname.startsWith('/admin') ? '/staff-login' : '/login';
    url.search = '';
    url.searchParams.set('next', `${pathname}${search}`);
    const response = NextResponse.redirect(url);
    response.headers.set('x-request-id', requestId);
    return response;
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.svg).*)'],
};
