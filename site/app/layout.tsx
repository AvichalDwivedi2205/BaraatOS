import type { Metadata } from 'next'
import './globals.css'
export const metadata: Metadata = {
  title:'BaraatOS · The wedding desk',description:'One wedding plan, from the first pickup to the last seat.',
  referrer:'no-referrer', robots:{index:false,follow:false}, icons:{icon:'/favicon.svg'}
}
export default function Layout({children}:{children:React.ReactNode}){
  return <html lang="en-IN"><body>{children}</body></html>
}
