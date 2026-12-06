import { NextRequest, NextResponse } from 'next/server';

const ADMIN_SESSION_COOKIE = 'cw_admin_session';

export function middleware(req: NextRequest) {
  const token = req.cookies.get(ADMIN_SESSION_COOKIE)?.value;
  if (!token || token.trim().length < 16) {
    const loginUrl = new URL('/admin/login', req.url);
    return NextResponse.redirect(loginUrl, 307);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/admin/dashboard/:path*', '/admin/appointments/:path*'],
};
