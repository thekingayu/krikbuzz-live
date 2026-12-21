import { createPreview } from '../server/vercel.js'

// Fluid compute owns the listener. Reuse one match engine for HTTP and WebSocket
// upgrades handled by this warm instance.
const runtime = await createPreview()
export default runtime.server
