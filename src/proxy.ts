import { NextResponse, type NextRequest } from 'next/server'
import { createServerClient } from '@supabase/ssr'

export async function proxy(request: NextRequest) {
  // Supabase falls back to the bare Site URL when a link's redirect isn't on
  // its allow list; hand that code to the confirm route instead of dropping it.
  const code = request.nextUrl.searchParams.get('code')
  if (request.nextUrl.pathname === '/' && code) {
    const confirmUrl = new URL('/auth/confirm', request.url)
    confirmUrl.searchParams.set('code', code)
    return NextResponse.redirect(confirmUrl)
  }

  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // getClaims() verifies the JWT locally and still refreshes an expired session.
  const { data } = await supabase.auth.getClaims()
  const user = data?.claims ?? null
  const path = request.nextUrl.pathname

  const protectedPaths = ['/dashboard', '/budget', '/expense', '/categories', '/members', '/history', '/profile', '/groups', '/recurring', '/welcome', '/admin', '/automations', '/review', '/debts', '/transactions', '/plan']
  const isProtected = protectedPaths.some(p => path.startsWith(p))

  if (!user && isProtected) {
    const loginUrl = new URL('/login', request.url)
    loginUrl.searchParams.set('next', path)
    return NextResponse.redirect(loginUrl)
  }

  if (user && (path === '/login' || path === '/signup' || path === '/')) {
    return NextResponse.redirect(new URL('/dashboard', request.url))
  }

  return supabaseResponse
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
}
