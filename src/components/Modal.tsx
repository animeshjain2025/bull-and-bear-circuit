import { useEffect, type ReactNode } from 'react'

interface Props {
  title: string
  onClose: () => void
  drawer?: boolean
  children: ReactNode
}

export default function Modal({ title, onClose, drawer, children }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className={`fixed inset-0 z-50 flex bg-slate-900/50 ${drawer ? 'justify-end' : 'items-center justify-center p-4'}`}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`overflow-auto bg-white p-5 shadow-2xl ${
          drawer ? 'h-full w-full max-w-xl' : 'max-h-[92vh] w-full max-w-lg rounded-2xl'
        }`}
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <h2 className="text-lg font-bold">{title}</h2>
          <button className="text-2xl leading-none text-slate-400 hover:text-slate-700" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
