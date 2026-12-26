import { useQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { AppShell } from '~/components/AppShell'
import { AuthScreen } from '~/components/AuthScreen'
import { apiMe } from '~/lib/api'

export const Route = createFileRoute('/')({
  component: HomeRoute,
  head: () => ({ meta: [{ title: 'MailX' }] }),
})

function HomeRoute() {
  const me = useQuery({ queryKey: ['me'], queryFn: apiMe })

  if (me.isPending) {
    return (
      <main className="mx-splash">
        <img src="/favicon.svg" alt="" width={44} height={44} />
        <p>Loading MailX…</p>
      </main>
    )
  }

  if (me.isError || !me.data) {
    return <AuthScreen />
  }

  return <AppShell user={me.data.user} />
}
