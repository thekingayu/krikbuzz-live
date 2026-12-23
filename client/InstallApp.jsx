import React, { useState } from 'react'
import { Check, Copy, Download, Monitor, Smartphone, TabletSmartphone } from 'lucide-react'
import { Modal } from './common'

const address = 'https://krikbuzz-live-delta.vercel.app/live?install=1'
export const isStandalone = () =>
  Boolean(window.matchMedia('(display-mode: standalone)').matches || navigator.standalone)

const platforms = [
  ['android', Smartphone, 'Android'],
  ['ios', TabletSmartphone, 'iPhone & iPad'],
  ['desktop', Monitor, 'Computer'],
]
function device() {
  const ua = navigator.userAgent
  if (/iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1))
    return 'ios'
  return /Android/i.test(ua) ? 'android' : 'desktop'
}

function Guide({ platform }) {
  if (platform === 'ios')
    return (
      <ol>
        <li>
          Open this match in <b>Safari</b> and tap <b>Share</b>.
        </li>
        <li>
          Choose <b>Add to Home Screen</b>. Turn on <b>Open as Web App</b> if shown.
        </li>
        <li>
          Tap <b>Add</b> to save Krikbuzz to your Home Screen.
        </li>
      </ol>
    )
  if (platform === 'android')
    return (
      <ol>
        <li>
          Open this match in <b>Chrome</b> and tap the three dots.
        </li>
        <li>
          Choose <b>Install app</b> or <b>Add to Home screen</b>.
        </li>
        <li>
          Tap <b>Install</b> or confirm the shortcut.
        </li>
      </ol>
    )
  return (
    <ol>
      <li>
        In <b>Chrome or Edge</b>, select the install icon in the address bar and confirm.
      </li>
      <li>
        In <b>Safari on Mac</b>, choose <b>File → Add to Dock</b>.
      </li>
    </ol>
  )
}

export function InstallApp({ close, prompt, installed, clear }) {
  const current = device()
  const [platform, setPlatform] = useState(current)
  const [message, setMessage] = useState('')
  const [copy, setCopy] = useState('')
  const native = platform === current && prompt && !installed
  async function runInstall() {
    clear()
    try {
      const result = await prompt.prompt()
      const choice = result || (await prompt.userChoice)
      setMessage(
        choice?.outcome === 'accepted'
          ? 'Installation requested.'
          : 'You can install later from the browser menu.',
      )
    } catch {
      setMessage('Use the browser steps below to install.')
    }
  }
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(address)
      setCopy('done')
    } catch {
      setCopy('manual')
    }
  }
  return (
    <Modal title="Download app" close={close}>
      <div className="install-panel">
        <div className="install-intro">
          <img src="/icon-192.png" alt="" width="54" height="54" />
          <div>
            <h3>Krikbuzz Live</h3>
            <p>Free web app · Offline scorecard</p>
          </div>
        </div>
        <div className="device-picker" role="group" aria-label="Choose a device">
          {platforms.map(([key, Icon, label]) => (
            <button key={key} aria-pressed={platform === key} onClick={() => setPlatform(key)}>
              <Icon size={20} /> {label}
            </button>
          ))}
        </div>
        {native && (
          <button className="primary w-full" onClick={runInstall}>
            <Download size={17} /> Install Krikbuzz Live
          </button>
        )}
        <div role="status">
          {installed && platform === current ? (
            <p className="app-ready">
              <Check size={17} /> Installed on this device
            </p>
          ) : (
            platform === current && message
          )}
        </div>
        {!(installed && platform === current) && (
          <>
            {!native && <Guide platform={platform} />}
            <p className="muted">
              If installation is unavailable, bookmark the live page for quick access.
            </p>
          </>
        )}
        <div className="install-share">
          <img
            src="/install-qr.png"
            width="123"
            height="123"
            alt="Scan to open the installation guide"
          />
          <div>
            <b>Get it on another device</b>
            <p className="muted">Scan with your phone camera or send the link.</p>
            <button className="text-action" onClick={copyLink}>
              {copy === 'done' ? <Check size={16} /> : <Copy size={16} />}
              {copy === 'done' ? 'Link copied' : 'Copy install link'}
            </button>
          </div>
        </div>
        {copy === 'manual' && (
          <input
            aria-label="Install link"
            readOnly
            value={address}
            onFocus={(e) => e.target.select()}
          />
        )}
      </div>
    </Modal>
  )
}
