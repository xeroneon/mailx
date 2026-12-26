import { useQuery } from '@tanstack/react-query'
import { Navigate, createFileRoute } from '@tanstack/react-router'
import { AuthScreen } from '~/components/AuthScreen'
import { apiMe } from '~/lib/api'

export const Route = createFileRoute('/login')({
  component: LoginRoute,
  head: () => ({ meta: [{ title: 'Sign in — MailX' }] }),
})

function LoginRoute() {
  const me = useQuery({ queryKey: ['me'], queryFn: apiMe })
  if (me.data) return <Navigate to="/" />
  return <AuthScreen />
}
