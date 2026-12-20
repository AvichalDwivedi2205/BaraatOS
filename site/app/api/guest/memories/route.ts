import { memories } from '@/server/memories'
export const dynamic = 'force-dynamic'
export const GET = (r: Request) => memories(r, 'guest')
export const POST = GET
