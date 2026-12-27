import { matchInfo, competitions } from '../shared/fixtures'
import { matchId } from './live'
import React, { useState, useEffect } from 'react'
import {
  LogOut,
  Download,
  Settings,
  Shield,
  Activity,
  Bell,
  Play,
  Pause,
  RotateCcw,
  Eye,
  EyeOff,
} from 'lucide-react'
import { protectLogin } from './password'
import { api, alerts, read, useResource, path } from './live'
import { Heading, Modal, Resource } from './common'

export function Login({ finish, close }) {
  const [signup, setSignup] = useState(false),
    [showPassword, setShowPassword] = useState(false),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const challenge = React.useRef()
  useEffect(() => {
    const issued = Date.now()
    challenge.current = { issued, request: api('/auth/key').catch(() => null) }
  }, [])
  async function submit(e) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const action = signup ? 'signup' : 'login'
      const fields = Object.fromEntries(new FormData(e.currentTarget))
      const pending = challenge.current
      challenge.current = null
      const cached = pending && Date.now() - pending.issued < 60000 ? await pending.request : null
      const key = cached || (await api('/auth/key'))
      finish(await api('/auth/' + action, await protectLogin(fields, action, key)))
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal title={signup ? 'Create an account' : 'Log in to Krikbuzz'} close={close}>
      <form className="auth" onSubmit={submit} aria-busy={busy}>
        <p className="muted">Join the chat, predict overs and climb the leaderboard.</p>
        {signup && (
          <label>
            Display name
            <input name="name" required maxLength={40} autoComplete="nickname" />
          </label>
        )}
        <label>
          Email address
          <input
            type="email"
            name="email"
            autoComplete="email"
            required
            placeholder="you@example.com"
          />
        </label>
        <div>
          <label htmlFor="account-password">Password</label>
          <div className="password-field">
            <input
              id="account-password"
              type={showPassword ? 'text' : 'password'}
              name="password"
              required
              minLength="8"
              autoComplete={signup ? 'new-password' : 'current-password'}
              placeholder="8 or more characters"
            />
            <button
              className="reveal-password"
              type="button"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-controls="account-password"
              onClick={() => setShowPassword((v) => !v)}
            >
              {showPassword ? <EyeOff size={19} aria-hidden /> : <Eye size={19} aria-hidden />}
            </button>
          </div>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="primary" disabled={busy}>
          {busy ? 'Please wait…' : signup ? 'Create account' : 'Log in'}
        </button>
        <button
          className="text-action justify-center"
          type="button"
          disabled={busy}
          onClick={() => {
            setError('')
            setShowPassword(false)
            setSignup(!signup)
          }}
        >
          {signup ? 'Already a fan? Log in' : 'New here? Create an account'}
        </button>
      </form>
    </Modal>
  )
}

export function Preferences({ close, user, logout, notify, download }) {
  const [enabled, setEnabled] = useState(read('alerts', false)),
    [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  async function sample() {
    try {
      if (window.Notification?.permission !== 'granted')
        throw Error('Please enable notifications first.')
      const title = 'Krikbuzz Live · Test alert',
        opts = {
          body: 'Wicket alerts are enabled on this device.',
          icon: '/icon-192.png',
          tag: 'krikbuzz-sample',
        }
      const worker = await navigator.serviceWorker?.getRegistration()
      if (worker?.active) await worker.showNotification(title, opts)
      else new Notification(title, opts)
      setMessage('Test sent to this device. Check your notifications.')
    } catch {
      setMessage('Notifications are not available in this browser.')
    }
  }
  async function toggle() {
    setBusy(true)
    try {
      const push = await alerts(!enabled)
      setEnabled(!enabled)
      setMessage(
        enabled
          ? 'Wicket alerts off'
          : push
            ? 'Wicket alerts on'
            : 'Wicket alerts enabled while this tab is open',
      )
    } catch (e) {
      setMessage(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal title={user ? 'Your account' : 'Match preferences'} close={close}>
      <div className="settings">
        {user && (
          <section>
            <b>{user.name}</b>
            <p>{user.email}</p>
          </section>
        )}
        <button onClick={toggle} disabled={busy} role="switch" aria-checked={enabled}>
          <Bell size={19} />
          Wicket alerts · {competitions[matchId].label} <span className="switch" />
        </button>
        {enabled && (
          <button onClick={sample}>
            <Bell size={18} />
            Test on this device
          </button>
        )}
        {message && (
          <p className="muted py-2" role="status">
            {message}
          </p>
        )}
        <button onClick={download}>
          <Download size={19} /> Download app
        </button>
        {user?.role === 'admin' && (
          <a href="/admin" onClick={close}>
            <Shield size={19} /> Admin dashboard
          </a>
        )}
        {user && (
          <button onClick={logout}>
            <LogOut size={19} />
            Log out
          </button>
        )}
      </div>
    </Modal>
  )
}
export function Admin({ m, notify }) {
  const state = useResource('/admin')
  const [speed, setSpeed] = useState(m.speed),
    [confirm, setConfirm] = useState(false)
  useEffect(() => {
    const timer = setInterval(state.retry, 4000)
    return () => clearInterval(timer)
  }, [])
  async function control(action, value) {
    try {
      await api(path + '/simulate', { action, value })
      setConfirm(false)
      state.retry()
      notify('Simulator updated')
    } catch (e) {
      notify(e.message)
    }
  }
  return (
    <section className="panel admin">
      <Heading icon={Settings}>Simulator controls</Heading>
      <div className="flex flex-wrap gap-2 pb-4">
        <button
          className="primary"
          onClick={() => control(m.status === 'paused' ? 'start' : 'pause')}
        >
          {m.status === 'paused' ? (
            <>
              <Play size={16} />
              Resume
            </>
          ) : (
            <>
              <Pause size={16} />
              Pause
            </>
          )}
        </button>
        <button
          className="secondary"
          onClick={() => (confirm ? control('reset') : setConfirm(true))}
        >
          <RotateCcw size={16} />
          {confirm ? 'Confirm new game' : 'Reset'}
        </button>
        {confirm && (
          <button className="secondary" onClick={() => setConfirm(false)}>
            Cancel
          </button>
        )}
      </div>
      <label>
        Ball interval · {speed} ms
        <input
          className="w-full"
          type="range"
          min="100"
          max="3000"
          step="100"
          value={speed}
          onChange={(e) => setSpeed(+e.target.value)}
        />
      </label>
      <button className="secondary" onClick={() => control('speed', speed)}>
        Apply interval
      </button>
      <Resource state={state}>
        {({ metrics: k, moderation, ai }) => (
          <>
            <Heading icon={Activity}>Server metrics</Heading>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <span>{k.clients} connected</span>
              <span>{k.balls} balls published</span>
              <span>Latest · {k.lastLatencyMs} ms</span>
              <span>95th percentile · {k.p95LatencyMs} ms</span>
              <span>Peak · {k.maxLatencyMs} ms</span>
              <span>{k.leader ? 'Leader' : 'Replica'}</span>
            </div>
            {ai && (
              <>
                <Heading icon={Activity}>Match intelligence</Heading>
                {ai.model ? (
                  <>
                    <p className="pb-3 text-sm">
                      {ai.mode} · {ai.model}
                    </p>
                    <div className="grid grid-cols-2 gap-3 text-sm">
                      <span>
                        {ai.responses} of {ai.requested} replied
                      </span>
                      <span>{ai.failed} failed or timed out</span>
                      <span>{ai.rejected} rejected by checks</span>
                      <span>{ai.skipped} skipped by limits</span>
                      <span>Last error · {ai.lastError || 'None'}</span>
                      <span>
                        {ai.running} active · {ai.waiting} queued
                      </span>
                    </div>
                  </>
                ) : (
                  <p className="text-sm">
                    Local mode · Commentary, match stats and chat checks work without an API key.
                  </p>
                )}
              </>
            )}
            <Heading icon={Shield}>Moderation log</Heading>
            {moderation.length ? (
              moderation.map((v, i) => (
                <p className="py-2" key={i}>
                  {new Date(v.ts).toLocaleTimeString()} · {v.name} · {v.reason}
                </p>
              ))
            ) : (
              <p className="muted">No blocked messages.</p>
            )}
          </>
        )}
      </Resource>
    </section>
  )
}
export async function shareScore(m, notify, download = false) {
  const canvas = document.createElement('canvas')
  canvas.width = 1200
  canvas.height = 630
  const ctx = canvas.getContext('2d')
  const image = async (src) => {
    const img = new Image()
    img.src = src
    await img.decode()
    return img
  }
  const [field, logos] = await Promise.all([image('/stadium.webp'), image('/teams.webp')])
  ctx.drawImage(field, 0, 0, 1200, 630)
  ctx.fillStyle = '#070d19a8'
  ctx.fillRect(0, 0, 1200, 630)
  ctx.fillStyle = '#bcfa52'
  ctx.font = 'italic bold 40px Arial'
  ctx.fillText('Krikbuzz Live', 60, 82)
  ctx.fillStyle = 'white'
  ctx.font = '30px Arial'
  const fixture = matchInfo(m)
  ctx.textAlign = 'right'
  ctx.fillText(fixture.competition + '   /   Match ' + m.game, 1140, 82)
  ctx.font = '24px Arial'
  ctx.fillText(fixture.venue + '   ·   Simulation', 1140, 120)
  ctx.textAlign = 'left'
  const s = m.scoreboard
  m.teams.forEach((t, i) => {
    const a = i ? (s.innings === 2 ? s : null) : s.first || s
    if (fixture.id !== 'demo') {
      const team = fixture.sides[i]
      ctx.fillStyle = team.color
      ctx.beginPath()
      ctx.arc(128, 209 + i * 160, 58, 0, Math.PI * 2)
      ctx.fill()
      ctx.font = 'bold 34px Arial'
      ctx.fillStyle = 'white'
      ctx.textAlign = 'center'
      ctx.fillText(team.code, 128, 221 + i * 160)
      ctx.textAlign = 'left'
    } else ctx.drawImage(logos, 360 * i, 0, 360, 360, 65, 145 + i * 160, 128, 128)
    ctx.font = 'bold 42px Arial'
    ctx.fillText(t, 215, 223 + i * 160, 555)
    ctx.font = 'bold 54px Arial'
    ctx.fillText(a ? a.runs + '/' + a.wickets : 'Yet to bat', 795, 225 + i * 160)
    if (a) {
      ctx.font = '32px Arial'
      ctx.fillText('(' + a.overs + ')', 1020, 225 + i * 160)
    }
  })
  ctx.font = 'bold 32px Arial'
  ctx.fillText(
    s.result ||
      'Run rate ' + s.runRate.toFixed(2) + (s.target ? '    •    Target ' + s.target : ''),
    65,
    560,
    1070,
  )
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
  const file = new File([blob], 'krikbuzz-score.png', { type: 'image/png' })
  if (!download && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ title: 'Krikbuzz Live', files: [file] })
    return
  }
  const a = document.createElement('a')
  a.download = file.name
  a.href = URL.createObjectURL(blob)
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 6000)
  notify('Scorecard saved as PNG')
}
