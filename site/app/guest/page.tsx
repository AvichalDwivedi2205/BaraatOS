'use client'

import { useEffect } from 'react'
import GuestExperience from '@/components/StudioGuest'
import { Access } from '@/components/StudioGuest/Parts'
import { usePlan } from '@/components/usePlan'

export default function Guest() {
  const s = usePlan('guest')
  useEffect(() => {
    // Following another invitation in the same tab is a hash-only navigation.
    const replaceGuest = () => {
      if (location.hash && location.hash !== '#main') location.reload()
    }
    window.addEventListener('hashchange', replaceGuest)
    return () => window.removeEventListener('hashchange', replaceGuest)
  }, [])
  if (s.error || !s.view) return <Access error={s.error} retry={s.offline ? () => void s.refresh() : undefined} />
  return (
    <GuestExperience
      key={s.view.invitationKey}
      w={s.view}
      version={s.version}
      act={s.act}
      busy={s.busy}
      lastSync={s.lastSync}
      offline={s.offline}
      refresh={() => void s.refresh(undefined, true)}
    />
  )
}
