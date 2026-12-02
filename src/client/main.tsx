import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import type { Session } from '../shared/types'
import { api } from './api'
import { CategoryPage } from './pages/Category'
import { GuidelinesPage } from './pages/Guidelines'
import { HomePage } from './pages/Home'
import { NewThreadPage } from './pages/NewThread'
import { ProfilePage } from './pages/Profile'
import { SearchPage } from './pages/Search'
import { ThreadPage } from './pages/Thread'
import {
  RouteProvider,
  SessionContext,
  useRoute,
  useSession,
} from './session'
import { Link } from './ui'
import './style.css'

function Shell({ children }: { children: ReactNode }) {
  const { session, loading } = useSession()
  const route = useRoute()

  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="masthead">
        <div className="masthead-inner">
          <Link href="/" className="brand" ariaLabel="ThePublicForum home">
            <span className="brand-mark" aria-hidden="true">
              §
            </span>
            <span className="brand-text">
              ThePublic<span className="brand-accent">Forum</span>
            </span>
          </Link>
          <nav className="nav" aria-label="Primary">
            <Link href="/">Index</Link>
            <Link href="/guidelines">Guidelines</Link>
            <Link href="/search">Search</Link>
            <Link href="/new" className="nav-new">
              New entry
            </Link>
          </nav>
          <div className="session">
            {loading ? (
              <span className="mono session-loading" aria-hidden="true">
                ···
              </span>
            ) : session?.member ? (
              <Link
                href={`/u/${session.member.handle}`}
                className="session-user mono"
              >
                @{session.member.handle}
              </Link>
            ) : null}
            {session?.mode === 'local' && (
              <span className="chip chip-local">Local preview</span>
            )}
            {session?.user && session.mode === 'freebuff' ? (
              <form method="post" action="/auth/freebuff/signout">
                <button className="btn btn-ghost btn-small">Sign out</button>
              </form>
            ) : !session?.user && session?.mode === 'freebuff' ? (
              <a
                className="btn btn-primary btn-small"
                href={`/auth/freebuff/signin?returnTo=${encodeURIComponent(route)}`}
              >
                Sign in
              </a>
            ) : null}
          </div>
        </div>
      </header>

      <main id="main" className="main" tabIndex={-1}>
        {session && !session.database && (
          <p className="notice notice-error">
            This forum is still being set up. Reading and posting will work once
            the database is attached.
          </p>
        )}
        {children}
      </main>

      <footer className="footer">
        <div className="footer-inner">
          <div>
            <p className="footer-wordmark">ThePublicForum</p>
            <p className="mono footer-note">
              A field log for the First Amendment auditing community. Nothing
              here is legal advice.
            </p>
          </div>
          <div className="footer-links mono">
            <Link href="/guidelines">Guidelines</Link>
            <Link href="/search">Search</Link>
            <Link href="/new">New entry</Link>
          </div>
        </div>
      </footer>
    </div>
  )
}

function NotFound() {
  return (
    <div className="narrow">
      <p className="kicker">404 / Not on record</p>
      <h1 className="board-title">Off the log.</h1>
      <p className="board-lede">
        That page is not part of the forum. The index is the place to start.
      </p>
      <Link href="/" className="btn btn-primary">
        Back to the index
      </Link>
    </div>
  )
}

function Routes() {
  const route = useRoute()
  const url = new URL(`http://forum.local${route}`)
  const parts = url.pathname.split('/').filter(Boolean)

  if (!parts.length) return <HomePage />
  if (parts[0] === 'c' && parts[1]) return <CategoryPage slug={parts[1]} />
  if (parts[0] === 't' && parts[1]) return <ThreadPage id={parts[1]} />
  if (parts[0] === 'new')
    return <NewThreadPage category={url.searchParams.get('category') ?? ''} />
  if (parts[0] === 'u' && parts[1]) return <ProfilePage handle={parts[1]} />
  if (parts[0] === 'search')
    return <SearchPage query={url.searchParams.get('q') ?? ''} />
  if (parts[0] === 'guidelines') return <GuidelinesPage />
  return <NotFound />
}

function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    try {
      setSession(await api<Session>('/api/session'))
    } catch {
      setSession(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  return (
    <SessionContext.Provider value={{ session, loading, refresh }}>
      <RouteProvider>
        <Shell>
          <Routes />
        </Shell>
      </RouteProvider>
    </SessionContext.Provider>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
