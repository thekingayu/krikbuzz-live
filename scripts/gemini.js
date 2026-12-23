// Explicit, opt-in real API verification. Isolated local fixture. Never log URLs or secrets.
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import request from 'supertest'
import { createApp } from '../server/app.js'
import { settings } from '../server/config.js'
import { localModerate } from '../server/ai.js'

const env = settings({
  GEMINI_MODEL: process.env.GEMINI_MODEL,
  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
})
if (!env.apiKey) throw Error('Set GEMINI_API_KEY in the project .env before the live check.')
const service = await createApp({ ...env, dbPath: ':memory:', adminPassword: randomUUID() }, false)
const http = request(service.app)
const path = '/api/matches/demo'
const want = new Set((process.argv[2] || 'commentary,ask,allow,block').toLowerCase().split(','))
if ([...want].some((v) => !['ask', 'commentary', 'allow', 'block'].includes(v)))
  throw Error('Choose commentary,ask,allow,block')
let passed = 0
async function check(feature, work) {
  if (!want.has(feature.toLowerCase().split(' ')[0])) return
  const before = service.ai.stats(),
    start = Date.now()
  const { ok, result } = await work()
  const after = service.ai.stats()
  const used =
    after.responses === before.responses + 1 &&
    after.rejected === before.rejected &&
    after.failed === before.failed &&
    after.requested === before.requested + 1
  const state = used
    ? 'Gemini'
    : after.rejected > before.rejected
      ? 'Guardrail fallback'
      : after.lastError || 'Local fallback'
  if (ok && used) passed++
  console.log(
    JSON.stringify({
      feature,
      model: env.model,
      state,
      ms: Date.now() - start,
      pass: ok && used,
      result,
    }),
  )
}
try {
  const fan = await http
    .post('/api/auth/signup')
    .send({ name: 'Test fan', email: 'fan@example.test', password: randomUUID() })
    .expect(201)
  const token = 'Bearer ' + fan.body.token
  if (!want.has('commentary')) service.repo.tick(() => 0.9)
  await check('Commentary', async () => {
    const { b } = service.sim.step(() => 0.9)
    while (service.ai.stats().running) await delay(30)
    const { commentary: line, generated } = service.repo.history('demo')[0]
    return { ok: !!generated && line?.includes(b.batter) && /4|four/i.test(line), result: line }
  })
  await check('Ask', async () => {
    const { body, status, headers } = await http
      .post(path + '/ask')
      .send({ question: 'Who is the top scorer?' })
    return {
      ok:
        status === 200 &&
        headers['x-answer-source'] === 'Gemini' &&
        body.answer?.includes('Aarav Sharma') &&
        /4.*1/.test(body.answer),
      result: body.answer,
    }
  })
  for (const [text, code] of [
    ['Love the timing on that boundary!', 201],
    ['Your entire family should feel ashamed that someone as worthless as you exists.', 422],
  ]) {
    if (!localModerate(text).allowed) throw Error('Fixture must pass local rules to test the model')
    await check(code === 201 ? 'Allow banter' : 'Block abuse', async () => {
      const { status } = await http
        .post(path + '/chat')
        .set('Authorization', token)
        .send({ text })
      const history = await http.get(path + '/chat')
      const stored = history.body.some((row) => row.text === text)
      return { ok: status === code && stored === (code === 201), result: { status, stored } }
    })
  }
  console.log(passed + '/' + want.size + ' real model checks passed')
  if (passed !== want.size) process.exitCode = 1
} finally {
  await service.close()
}
