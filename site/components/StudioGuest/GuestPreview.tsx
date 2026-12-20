'use client'

import type { Act, Wedding } from '@/lib/types'
import { project } from '@/lib/guest-view'
import GuestExperience from './index'
import { Access } from './Parts'
import type { GuestPage } from './itinerary'

export default function GuestPreview({
  w,
  guestId,
  onClose,
  act,
  initialPage = 'invite',
}: {
  w: Wedding
  guestId: string
  onClose: () => void
  act: Act
  initialPage?: GuestPage
}) {
  const view = project(w, guestId, 'preview:' + w.id + ':' + guestId)
  if (!view) return <Access error="This guest is no longer on the list." onClose={onClose} />
  return (
    <GuestExperience
      key={view.invitationKey}
      w={view}
      act={act}
      initialPage={initialPage}
      preview={w.id}
      version={w.revision}
      onClose={onClose}
    />
  )
}
