import { memories } from '@/server/memories'
export const dynamic = 'force-dynamic'
export const GET = (r: Request) => memories(r, 'host')
export const POST = GET
