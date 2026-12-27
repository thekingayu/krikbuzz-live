import React, { useEffect, useRef } from 'react'
import { X, RefreshCw, ChevronRight } from 'lucide-react'
import { squads, mark } from '../shared/cricket'
export function Brand() {
  return (
    <a href="/live" className="brand" aria-label="Krikbuzz Live home">
      <svg viewBox="0 0 52 34" fill="currentColor" aria-hidden>
        <path d="M7 6h22l-6 4H4zM2 15h20v4H0zM8 24h15l4 4H5z" />
        <circle cx="34" cy="17" r="16" stroke="var(--bg)" strokeWidth="2" />
        <path d="M20 23Q35 22 42 4" fill="none" stroke="var(--bg)" strokeWidth="2.1" />
        <path
          d="M22 27Q39 25 46 7"
          fill="none"
          stroke="var(--bg)"
          strokeWidth="1.7"
          strokeDasharray="2.6 1.8"
        />
      </svg>
      <span>Krikbuzz</span> Live
    </a>
  )
}
import { fixtureFor } from '../shared/fixtures'
export const FixtureContext = React.createContext(fixtureFor())
export const useFixture = () => React.useContext(FixtureContext)
export function Team({ i, team }) {
  const fixture = useFixture()
  const side = team || fixture.sides[i]
  if (side && !['MUM', 'DEL'].includes(side.code))
    return (
      <svg aria-hidden="true" viewBox="0 0 80 84" className="crest shield">
        <path
          d="M40 3 75 12 72 47Q69 68 40 81Q11 68 8 47L5 12Z"
          fill={side.color}
          stroke="white"
          strokeWidth="2.5"
        />
        <path d="M40 7 71 15 40 72Z" fill="#fff" opacity=".12" />
        <path
          d="M12 19 40 11 68 19M18 54 40 66 62 54"
          fill="none"
          stroke="white"
          strokeWidth="2.5"
          opacity=".7"
        />
        <text
          textAnchor="middle"
          x="40"
          y="47"
          fontFamily="Arial,sans-serif"
          fontWeight="900"
          fontSize={side.code.length === 4 ? 20 : 25}
          fill="white"
        >
          {side.code}
        </text>
      </svg>
    )
  return <span aria-hidden="true" className={'crest t' + (side?.code === 'DEL' ? 1 : 0)} />
}
export function Player({ name }) {
  const fixture = useFixture()
  if (fixture.id !== 'demo') {
    const side = fixture.sides.find((t) => t.xi?.includes(name))
    return (
      <span className="portrait jersey" aria-hidden style={{ '--kit': side?.color || '#185c99' }}>
        {name
          ?.split(' ')
          .map((x) => x[0])
          .slice(0, 2)
          .join('')}
      </span>
    )
  }
  const i = squads[0].includes(name) ? squads[0].indexOf(name) : 12 + squads[1].indexOf(name)
  return (
    <span
      className="portrait"
      aria-hidden
      style={{ backgroundPosition: (i % 6) * 20 + '% ' + (Math.floor(i / 6) * 100) / 3 + '%' }}
    />
  )
}
export function Bat({ size = 20 }) {
  return (
    <svg
      width={size}
      height={size}
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="m2 17 5 5L18 11l-1-4-4-1Z M16 7l5-5M12 8l4 4" />
      <circle cx="19.5" cy="19" r="2.6" />
    </svg>
  )
}
export function Chip({ b }) {
  return <span className={'chip chip-' + mark(b)}>{mark(b)}</span>
}
export function Heading({ icon: Icon, children, right }) {
  return (
    <div className="heading">
      <h2>
        {Icon && <Icon size={21} />}
        {children}
      </h2>
      {right}
    </div>
  )
}
export function Link({ to, children, onClick }) {
  const inner = (
    <>
      {children}
      <ChevronRight size={16} />
    </>
  )
  return to ? (
    <a className="text-action" href={'/' + to}>
      {inner}
    </a>
  ) : (
    <button className="text-action" onClick={onClick}>
      {inner}
    </button>
  )
}
export function Modal({ title, close, children, wide }) {
  const ref = useRef()
  useEffect(() => {
    const dlg = ref.current
    dlg.showModal()
    return () => dlg.close()
  }, [])
  return (
    <dialog
      className={wide ? 'wide' : ''}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
      aria-label={title}
    >
      <div>
        <div className="heading">
          <h2>{title}</h2>
          <button className="icon" onClick={close} aria-label="Close">
            <X size={21} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Retry({ retry, label = 'Couldn’t load this view' }) {
  return (
    <div className="empty" role="alert">
      {label}
      <button className="secondary" onClick={retry}>
        <RefreshCw size={16} /> Retry
      </button>
    </div>
  )
}
export function Loading() {
  return (
    <div className="space-y-4 p-6" aria-label="Loading" role="status">
      {[1, 2, 3].map((n) => (
        <div className="skeleton" key={n} />
      ))}
    </div>
  )
}
export function Resource({ state, children }) {
  return state.error ? (
    <Retry retry={state.retry} />
  ) : state.data == null ? (
    <Loading />
  ) : (
    children(state.data)
  )
}
