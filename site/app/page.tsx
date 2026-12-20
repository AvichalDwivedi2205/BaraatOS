import { redirect } from 'next/navigation'

import { chatGPTSignInPath, getChatGPTUser } from './chatgpt-auth'
import DemoEntry from '@/components/DemoEntry'

export const dynamic = 'force-dynamic'

export default async function Start({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(await searchParams)) {
    if (typeof value === 'string') params.set(key, value)
  }
  if (!params.has('screen') && !params.has('wedding') && !(await getChatGPTUser()))
    return <DemoEntry signIn={chatGPTSignInPath('/organizer')} />
  redirect('/organizer' + (params.size ? '?' + params : ''))
}
