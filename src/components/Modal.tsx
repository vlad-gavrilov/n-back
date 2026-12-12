import { useEffect, useRef, type MouseEvent, type ReactNode, type RefObject } from 'react'
import { type Messages } from '../i18n'

const lockedProperties = ['position', 'top', 'left', 'width', 'overflow', 'padding-right'] as const

export function Modal({ title, children, close, t, languageControl, opener, fallbackFocusRef, scrollX, scrollY }: {
  title: string
  children: ReactNode
  close: () => void
  t: Messages
  languageControl: ReactNode
  opener: HTMLButtonElement
  fallbackFocusRef: RefObject<HTMLElement | null>
  scrollX: number
  scrollY: number
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const outsidePointer = useRef<number | null>(null)

  useEffect(() => {
    const dialog = ref.current!
    const body = document.body
    const savedStyles = lockedProperties.map(property => [property, body.style.getPropertyValue(property), body.style.getPropertyPriority(property)] as const)
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth
    const paddingRight = Number.parseFloat(getComputedStyle(body).paddingRight) || 0
    body.style.position = 'fixed'
    body.style.top = `${-scrollY}px`
    body.style.left = `${-scrollX}px`
    body.style.width = '100%'
    body.style.overflow = 'hidden'
    body.style.paddingRight = `${paddingRight + scrollbarWidth}px`
    dialog.showModal()
    titleRef.current?.focus({ preventScroll: true })

    return () => {
      outsidePointer.current = null
      dialog.close()
      for (const [property, value, priority] of savedStyles) {
        if (value) body.style.setProperty(property, value, priority)
        else body.style.removeProperty(property)
      }
      window.scrollTo(scrollX, scrollY)
      // A drill can unmount the settings button and recreate it on return.
      const target = opener.isConnected ? opener : document.getElementById(opener.id)
      if (target && !target.matches(':disabled, [aria-disabled="true"]') && target.getClientRects().length) {
        target.focus({ preventScroll: true })
      } else {
        // A settings change can remove the result entirely. Let focus reveal the new heading.
        fallbackFocusRef.current?.focus()
      }
    }
  }, [fallbackFocusRef, opener, scrollX, scrollY])

  function outside(event: MouseEvent<HTMLDialogElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    return event.target === event.currentTarget && (event.clientX < box.left || event.clientX >= box.right || event.clientY < box.top || event.clientY >= box.bottom)
  }

  return <dialog ref={ref} aria-labelledby="dialog-title"
    onCancel={event => { event.preventDefault(); close() }}
    onPointerDown={event => { outsidePointer.current = event.isPrimary && event.button === 0 && outside(event) ? event.pointerId : null }}
    onPointerUp={event => {
      if (outsidePointer.current !== event.pointerId || !outside(event)) outsidePointer.current = null
    }}
    onPointerCancel={() => { outsidePointer.current = null }}
    onClick={event => {
      // Keep the dialog over the page until the browser delivers the click after a tap.
      const startedOutside = outsidePointer.current !== null
      outsidePointer.current = null
      if (startedOutside && outside(event)) {
        event.stopPropagation()
        close()
      }
    }}>
    <div className="dialog-header"><h2 id="dialog-title" ref={titleRef} tabIndex={-1}>{title}</h2>{languageControl}<button onClick={close} aria-label={t.close} className="icon-button">×</button></div>
    {children}
  </dialog>
}
