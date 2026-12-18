'use client'
import GuestHome from '@/components/GuestHome'
import { usePlan, Status } from '@/components/usePlan'
export default function Guest(){
  const s=usePlan('guest')
  return <>{s.view&&<GuestHome view={s.view} act={s.act} busy={s.busy} offline={s.offline} lastSync={s.lastSync}/>}<Status state={s}/></>
}
