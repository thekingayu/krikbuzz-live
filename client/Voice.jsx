import React, { useEffect, useRef, useState } from 'react'
import { Mic, Square, Sparkles } from 'lucide-react'
import { api, path } from './live'

async function wave(blob) {
  const decoder = new OfflineAudioContext(1, 1, 16000)
  const sound = await decoder.decodeAudioData(await blob.arrayBuffer())
  const mono = new OfflineAudioContext(1, Math.min(sound.length, 128000), 16000)
  const source = mono.createBufferSource()
  source.buffer = sound
  source.connect(mono.destination)
  source.start()
  const samples = (await mono.startRendering()).getChannelData(0)
  const bytes = new Uint8Array(44 + samples.length * 2)
  const view = new DataView(bytes.buffer)
  const text = (i, s) => bytes.set(new TextEncoder().encode(s), i)
  text(0, 'RIFF')
  view.setUint32(4, bytes.length - 8, true)
  text(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, 16000, true)
  view.setUint32(28, 32000, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  text(36, 'data')
  view.setUint32(40, bytes.length - 44, true)
  for (let i = 0; i < samples.length; i++)
    view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true)
  return bytes
}

export function Voice({ fill, disabled }) {
  const active = useRef()
  const [phase, setPhase] = useState('')
  const [note, setNote] = useState('')
  function discard() {
    const r = active.current
    active.current = null
    clearTimeout(r?.timer)
    r?.stream?.getTracks().forEach((t) => t.stop())
  }
  useEffect(() => discard, [])
  function cancel() {
    discard()
    setPhase('')
    setNote('')
  }
  async function record() {
    cancel()
    const r = (active.current = {})
    setPhase('waiting')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (active.current !== r) return stream.getTracks().forEach((t) => t.stop())
      r.stream = stream
      const rec = new MediaRecorder(stream)
      const parts = []
      rec.ondataavailable = (e) => parts.push(e.data)
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop())
        if (active.current !== r) return
        setPhase('waiting')
        try {
          r.bytes = await wave(new Blob(parts, { type: rec.mimeType }))
          if (active.current === r) setPhase('ready')
        } catch {
          if (active.current !== r) return
          cancel()
          setNote('Could not read the recording. Please try again.')
        }
      }
      r.stop = () => {
        clearTimeout(r.timer)
        if (rec.state !== 'inactive') rec.stop()
      }
      rec.start()
      r.timer = setTimeout(r.stop, 8000)
      setPhase('recording')
    } catch {
      if (active.current !== r) return
      cancel()
      setNote('Microphone unavailable. Allow access in your browser or type your question.')
    }
  }
  async function send() {
    const r = active.current
    setPhase('sending')
    try {
      const { question } = await api(path + '/voice', r.bytes)
      if (r !== active.current) return
      fill(question)
      cancel()
      setNote('Check the transcript above, then press Ask.')
    } catch (e) {
      if (r !== active.current) return
      cancel()
      setNote(e.message)
    }
  }
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder || !window.OfflineAudioContext)
    return null
  return (
    <details className="voice-option" onToggle={(e) => { if (!e.currentTarget.open) cancel() }}>
      <summary>Record a question with Gemini</summary>
      <p className="muted">
        Record up to 8 seconds. Choosing Transcribe sends the clip to Google Gemini.
        Krikbuzz doesn’t save recordings. Avoid personal details.
      </p>
      <div className="flex flex-wrap gap-2">
        {!phase && <button className="secondary" onClick={record} disabled={disabled}>
          <Mic size={16} /> Record
        </button>}
        {phase === 'recording' && <button className="secondary" onClick={() => active.current?.stop()}>
          <Square size={14} /> Stop recording
        </button>}
        {phase === 'ready' && <button className="primary" onClick={send} disabled={disabled}>
          <Sparkles size={16} /> Transcribe
        </button>}
        {phase && phase !== 'sending' && <button className="secondary" onClick={cancel}>Discard</button>}
      </div>
      <div role="status">{phase === 'sending' ? 'Transcribing…' : phase === 'waiting' ? 'Preparing…' : note}</div>
    </details>
  )
}
