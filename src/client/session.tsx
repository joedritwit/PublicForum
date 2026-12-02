import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import type { Session } from '../shared/types'

export const SessionContext = createContext<{
  session: Session | null
  loading: boolean
  refresh: () => Promise<void>
}>({ session: null, loading: true, refresh: async () => undefined })

export const useSession = () => useContext(SessionContext)

export const RouteContext = createContext('')

export const useRoute = () => useContext(RouteContext)

export function navigate(to: string): void {
  if (to === window.location.pathname + window.location.search) return
  window.history.pushState({}, '', to)
  window.dispatchEvent(new Event('forum:navigate'))
  window.scrollTo({ top: 0 })
}

export function RouteProvider({ children }: { children: ReactNode }) {
  const [route, setRoute] = useState(
    window.location.pathname + window.location.search,
  )
  useEffect(() => {
    const sync = () =>
      setRoute(window.location.pathname + window.location.search)
    window.addEventListener('popstate', sync)
    window.addEventListener('forum:navigate', sync)
    return () => {
      window.removeEventListener('popstate', sync)
      window.removeEventListener('forum:navigate', sync)
    }
  }, [])
  return (
    <RouteContext.Provider value={route}>{children}</RouteContext.Provider>
  )
}
