// Materialize the exact synthetic inventory and graph used by both interfaces.
import {sampleWedding} from '../site/server/fixtures'
import {floorGraph} from '../site/lib/geometry'
const wedding = sampleWedding()
const floors = Object.fromEntries(wedding.halls.map(h => [h.id, floorGraph(h)]))
process.stdout.write(JSON.stringify({wedding,eventId:"reception",indoor:true,limit:5000000,floors}))
