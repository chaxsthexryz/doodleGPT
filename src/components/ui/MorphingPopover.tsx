import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import { AnimatePresence, MotionConfig, motion, type Transition } from 'motion/react'

const DEFAULT_TRANSITION: Transition = {
  type: 'spring',
  bounce: 0.05,
  duration: 0.3,
}

interface MorphingPopoverContextValue {
  isOpen: boolean
  open: () => void
  close: () => void
  uniqueId: string
  triggerRef: RefObject<HTMLDivElement>
}

const MorphingPopoverContext = createContext<MorphingPopoverContextValue | null>(null)

export function useMorphingPopover() {
  const ctx = useContext(MorphingPopoverContext)
  if (!ctx) throw new Error('MorphingPopover components must be used inside <MorphingPopover>')
  return ctx
}

export function MorphingPopover({
  children,
  transition = DEFAULT_TRANSITION,
  open: controlledOpen,
  onOpenChange,
  className,
}: {
  children: ReactNode
  transition?: Transition
  open?: boolean
  onOpenChange?: (next: boolean) => void
  className?: string
}) {
  const uniqueId = useId()
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLDivElement>(null)

  const isControlled = controlledOpen !== undefined
  const isOpen = isControlled ? controlledOpen : uncontrolledOpen

  const setOpen = (next: boolean) => {
    if (!isControlled) setUncontrolledOpen(next)
    onOpenChange?.(next)
  }

  return (
    <MorphingPopoverContext.Provider
      value={{
        isOpen,
        open: () => setOpen(true),
        close: () => setOpen(false),
        uniqueId,
        triggerRef,
      }}
    >
      <MotionConfig transition={transition} reducedMotion="user">
        <div ref={containerRef} className={className ? `mp-root ${className}` : 'mp-root'}>
          {children}
        </div>
      </MotionConfig>
    </MorphingPopoverContext.Provider>
  )
}

export function MorphingPopoverTrigger({
  children,
  className,
  style,
  ariaLabel,
  onClick,
}: {
  children: ReactNode
  className?: string
  style?: CSSProperties
  ariaLabel?: string
  onClick?: () => void
}) {
  const { isOpen, open, uniqueId, triggerRef } = useMorphingPopover()

  if (isOpen) return null

  return (
    <motion.div
      ref={triggerRef}
      key="trigger"
      layoutId={`popover-${uniqueId}`}
      className={className}
      style={{ borderRadius: 20, ...style }}
      initial={{ opacity: 0, scale: 0.88, y: 8 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      role="button"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-expanded={false}
      onClick={(e) => {
        if ((e.target as Element).closest('[data-mp-ignore="true"]')) return
        if (onClick) onClick()
        else open()
      }}
      onKeyDown={(e: KeyboardEvent<HTMLDivElement>) => {
        if ((e.target as Element).closest('[data-mp-ignore="true"]')) return
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          if (onClick) onClick()
          else open()
        }
      }}
    >
      {children}
    </motion.div>
  )
}

export function MorphingPopoverContent({
  children,
  className,
  style,
  ariaLabel,
  onDismiss,
}: {
  children: ReactNode
  className?: string
  style?: CSSProperties
  ariaLabel?: string
  onDismiss?: () => void
}) {
  const { isOpen, close, uniqueId } = useMorphingPopover()
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!isOpen) return
    const handleDismiss = () => {
      if (onDismiss) onDismiss()
      else close()
    }
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Element | null
      if (!target || ref.current?.contains(target)) return
      if (target.closest('[data-mp-keep="true"]')) return
      handleDismiss()
    }
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') handleDismiss()
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [isOpen, close, onDismiss])

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          ref={ref}
          key="content"
          layoutId={`popover-${uniqueId}`}
          className={className}
          style={{ borderRadius: 14, ...style }}
          role="dialog"
          aria-modal="false"
          aria-label={ariaLabel}
          initial={{ opacity: 0.96 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 0.94, y: 4 }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  )
}
