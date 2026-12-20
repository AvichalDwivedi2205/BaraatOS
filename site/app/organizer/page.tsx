import Studio from '@/components/Studio'
import { requireChatGPTUser } from '../chatgpt-auth'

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
  await requireChatGPTUser('/organizer' + (params.size ? '?' + params : ''))
  return <Studio />
}
