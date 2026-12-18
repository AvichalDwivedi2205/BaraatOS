import Host from '@/components/Host'
import { requireChatGPTUser } from '../chatgpt-auth'
export const dynamic='force-dynamic'
export default async function Organizer(){
  await requireChatGPTUser('/organizer')
  return <Host/>
}
