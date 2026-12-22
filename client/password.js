// Browser clients seal credentials before serializing the HTTP request.
export async function protectLogin({ password, ...fields }, action, { key, challenge }) {
  if (!globalThis.crypto?.subtle) throw Error('Open the secure HTTPS site to sign in.')
  const encoder = new TextEncoder()
  const bytes = encoder.encode(password)
  if (bytes.length > 72) throw Error('Use a password of at most 72 UTF-8 bytes.')
  const pub = await crypto.subtle.importKey(
    'jwk',
    key,
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    false,
    ['encrypt'],
  )
  const label = encoder.encode(
    JSON.stringify([action, fields.email.trim().toLowerCase(), challenge]),
  )
  const data = await crypto.subtle.encrypt({ name: 'RSA-OAEP', label }, pub, bytes)
  return { ...fields, challenge, sealed: btoa(String.fromCharCode(...new Uint8Array(data))) }
}
