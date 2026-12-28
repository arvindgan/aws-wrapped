import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { AudioLines, VolumeOff, X } from 'lucide-react'
import { creator } from '../core/author'
import mark from '../assets/mark.svg'
import headliner from '../assets/headliner.svg'
import loop from '../assets/airtime.mp3'

export const imageUrl = (source: string) =>
  'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(source)
export const logoSrc = imageUrl(mark)
export const mascotSrc = imageUrl(
  headliner.replace('@media (prefers-reduced-motion:no-preference)', '@media all'),
)
export const stillSrc = imageUrl(headliner.replace(/<style>[\s\S]*?<\/style>/, ''))
export function Mark({ color }: { color?: string }) {
  return (
    <span className="brand">
      <img
        src={
          color
            ? imageUrl(
                mark
                  .replace('#ff8a32', '#111017')
                  .replace('stroke="#111017"', 'stroke="' + color + '"'),
              )
            : logoSrc
        }
        alt=""
        width="45"
        height="38"
      />
      <span>
        AWS <b>Wrapped</b>
      </span>
    </span>
  )
}

export function Headliner({
  still = false,
  decorative = true,
}: {
  still?: boolean
  decorative?: boolean
}) {
  return (
    <img
      className="headliner"
      draggable="false"
      width="700"
      height="680"
      src={still ? stillSrc : mascotSrc}
      alt={decorative ? '' : 'A dancing cloud in orange headphones, throwing a peace sign'}
    />
  )
}
export function Modal({
  title,
  label,
  close,
  children,
  wide = false,
}: {
  title: string
  label?: string
  close: () => void
  children: ReactNode
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    const previous = document.activeElement
    dialog.showModal()
    const onClick = (e: MouseEvent) => {
      if (
        e.target === dialog &&
        !dialog.querySelector('.dialog-inner')?.contains(e.target as Node)
      ) {
        const rect = dialog.getBoundingClientRect()
        if (
          e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom
        )
          dialog.requestClose ? dialog.requestClose() : dialog.dispatchEvent(new Event('cancel'))
      }
    }
    dialog.addEventListener('click', onClick)
    return () => {
      dialog.removeEventListener('click', onClick)
      dialog.close()
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby="dialog-title"
      className={'modal' + (wide ? ' wide' : '')}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <div className="dialog-inner">
        <button
          type="button"
          className="icon-button close"
          onClick={close}
          aria-label="Close dialog"
        >
          <X />
        </button>
        {label && <span className="eyebrow">{label}</span>}
        <h2 id="dialog-title">{title}</h2>
        {children}
      </div>
    </dialog>
  )
}

export function useSound() {
  const player = useRef<HTMLAudioElement | null>(null)
  const [on, setOn] = useState(false)
  const [error, setError] = useState(false)
  const toggle = async () => {
    const audio = player.current ?? new Audio(loop)
    player.current = audio
    audio.loop = true
    audio.volume = 0.4
    setError(false)
    if (audio.paused) {
      try {
        await audio.play()
        setOn(true)
      } catch {
        setError(true)
        setTimeout(() => setError(false), 3200)
      }
    } else {
      audio.pause()
      setOn(false)
    }
  }
  useEffect(() => {
    function visibility() {
      if (!player.current) return
      if (document.hidden) player.current.pause()
      else if (on) player.current.play().catch(() => setOn(false))
    }
    document.addEventListener('visibilitychange', visibility)
    return () => document.removeEventListener('visibilitychange', visibility)
  }, [on])
  useEffect(() => () => player.current?.pause(), [])
  return { on, toggle, error }
}

export function SoundToggle({
  sound,
  short = false,
}: {
  sound: ReturnType<typeof useSound>
  short?: boolean
}) {
  return (
    <button
      className={'sound' + (sound.on ? ' playing' : '') + (short ? ' short' : '')}
      aria-pressed={sound.on}
      title={sound.on ? 'Mute soundtrack' : 'Play soundtrack'}
      aria-label={sound.on ? 'Sound on' : 'Sound off'}
      onClick={sound.toggle}
    >
      {sound.on ? <AudioLines size={20} /> : <VolumeOff size={19} />}
      <span>Sound {sound.on ? 'on' : 'off'}</span>
    </button>
  )
}

export function Credit({ compact = false }: { compact?: boolean }) {
  return (
    <span className="credit">
      <span>
        Made by <strong>{creator.name}</strong>
      </span>
      <a
        href={creator.url}
        target="_blank"
        rel="noopener noreferrer"
        referrerPolicy="no-referrer"
        aria-label={creator.handle + ' on X, opens in a new tab'}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
          <path d="M18.89 2H22l-7.43 8.5L23.31 22h-6.85l-5.37-7.02L4.95 22H1.83l7.8-8.92L1.25 2h7.03l4.86 6.42L18.89 2Zm-1.1 17.98h1.88L7.26 3.91H5.24l12.55 16.07Z" />
        </svg>
        {!compact && creator.handle}
      </a>
    </span>
  )
}
