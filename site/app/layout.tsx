import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import './globals.css'
export const metadata: Metadata = {
  title: 'BaraatOS · Wedding studio',
  description: 'One wedding plan, from the first pickup to the last seat.',
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
  icons: { icon: '/favicon.svg' },
}
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN" data-v="D">
      <body>{children}</body>
    </html>
  )
}
