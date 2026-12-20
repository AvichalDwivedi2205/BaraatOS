import Studio from '@/components/Studio'
import { chatGPTSignInPath } from '../chatgpt-auth'
import { organizer } from '@/server/demo'
import { redirect } from 'next/navigation'

export const dynamic = 'force-dynamic'

export default async function Organizer({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(await searchParams)) {
    if (typeof value === 'string') params.set(key, value)
  }
  if (!(await organizer())) redirect(chatGPTSignInPath('/organizer' + (params.size ? '?' + params : '')))
  return <Studio />
}
