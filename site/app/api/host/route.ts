import { api } from '@/server/store'
export const dynamic='force-dynamic'
export const GET=(r:Request)=>api(r,'host')
export const POST=GET
