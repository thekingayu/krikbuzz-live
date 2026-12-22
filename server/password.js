import {
  createPublicKey,
  generateKeyPair,
  privateDecrypt,
  randomBytes,
  constants,
} from 'node:crypto'
import { promisify } from 'node:util'
import { fail } from './repository.js'

const generate = promisify(generateKeyPair)
export function passwordExchange(repo) {
  let keys
  async function loadKeys() {
    const cached = await repo.setting('password-key', () => null)
    let secret = cached
    if (!secret) {
      const { privateKey } = await generate('rsa', {
        modulusLength: 2048,
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      })
      secret = await repo.setting('password-key', () => privateKey)
    }
    return { secret, key: createPublicKey(secret).export({ format: 'jwk' }) }
  }
  const getKeys = () =>
    (keys ||= loadKeys().catch((e) => {
      keys = null
      throw e
    }))
  return {
    async issue() {
      const { key } = await getKeys()
      const challenge = randomBytes(24).toString('base64url')
      await repo.issueChallenge(challenge)
      return { challenge, key }
    },
    async read(body, action, email) {
      // The documented JSON API also accepts a password from non-browser clients over TLS.
      if (body?.sealed === undefined) return body?.password
      const { challenge, sealed } = body
      if (
        typeof challenge !== 'string' ||
        !/^[\w-]{32}$/.test(challenge) ||
        typeof sealed !== 'string' ||
        sealed.length !== 344 ||
        body.password !== undefined
      )
        fail(400, 'Invalid sign-in request')
      if (!(await repo.consumeChallenge(challenge)))
        fail(400, 'Sign-in request expired. Try again.')
      const { secret } = await getKeys()
      try {
        return privateDecrypt(
          {
            key: secret,
            padding: constants.RSA_PKCS1_OAEP_PADDING,
            oaepHash: 'sha256',
            oaepLabel: Buffer.from(JSON.stringify([action, email, challenge])),
          },
          Buffer.from(sealed, 'base64'),
        ).toString('utf8')
      } catch {
        fail(400, 'Invalid sign-in request')
      }
    },
  }
}
