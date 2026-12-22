import { it, expect } from 'vitest'
import request from 'supertest'
import bcrypt from 'bcrypt'
import { createApp } from '../server/app.js'
import { settings } from '../server/config.js'
import { protectLogin } from '../client/password.js'

it('seals passwords with a single-use challenge, stores bcrypt and accepts the documented JSON API', async () => {
  const s = await createApp({ ...settings({}), dbPath: ':memory:' }, false)
  try {
    const http = request(s.app)
    const fields = { name: 'Fan', email: 'sealed@example.com', password: 'A local test value!' }
    const issue = async (action) =>
      protectLogin(fields, action, (await http.get('/api/auth/key').expect(200)).body)
    const body = await issue('signup')
    expect(JSON.stringify(body)).not.toContain(fields.password)
    expect(body.password).toBeUndefined()
    const r = await http.post('/api/auth/signup').send(body).expect(201)
    expect(r.body.user.password_hash).toBeUndefined()
    const saved = s.repo.account(fields.email).password_hash
    expect(saved).not.toContain(fields.password)
    expect(await bcrypt.compare(fields.password, saved)).toBe(true)
    await http.post('/api/auth/signup').send(body).expect(400)
    await http
      .post('/api/auth/login')
      .send({ ...(await issue('login')), email: 'other@example.com' })
      .expect(400)
    await http
      .post('/api/auth/login')
      .send(await issue('login'))
      .expect(200)
    await http.post('/api/auth/login').send(fields).expect(200)
    await http
      .post('/api/auth/login')
      .send({ ...fields, password: 'wrong password' })
      .expect(401)
  } finally {
    await s.close()
  }
})
