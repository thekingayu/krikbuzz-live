import { settings, log } from './config.js'
import { createApp } from './app.js'
const config = settings()
const app = await createApp(config)
app.server.listen(config.port, '0.0.0.0', () =>
  log('listening', { port: config.port, redis: !!config.redis, gemini: !!config.apiKey }),
)
for (const signal of ['SIGTERM', 'SIGINT'])
  process.once(signal, async () => {
    log('shutdown', { signal })
    const timeout = setTimeout(() => process.exit(1), 12000)
    await app.close()
    clearTimeout(timeout)
    process.exit(0)
  })
