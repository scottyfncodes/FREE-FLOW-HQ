'use client'
import { useRouter } from 'next/navigation'
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, useTransition, type ComponentProps, type ReactNode } from 'react'
import type { Result } from '@/lib/problem'
import { Icon, type IconName } from './icon'

// ── toasts ────────────────────────────────────────────────────────────────
type Toast = { id: number; text: string; bad?: boolean }
let push: (t: Omit<Toast, 'id'>) => void = () => {}
export const toast = (text: string, bad = false) => push({ text, bad })
export function Toasts() {
  const [list, set] = useState<Toast[]>([])
  useEffect(() => {
    let n = 0
    push = (t) => { const id = ++n; set((l) => [...l.slice(-2), { ...t, id }]); setTimeout(() => set((l) => l.filter((x) => x.id !== id)), t.bad ? 7000 : 3200) }
    return () => { push = () => {} }
  }, [])
  return <div className="toasts" role="status" aria-live="polite">{list.map((t) => <div key={t.id} className={`toast ${t.bad ? 'bad' : ''}`}><Icon name={t.bad ? 'warn' : 'check'} />{t.text}</div>)}</div>
}

// ── running an action ─────────────────────────────────────────────────────
export type Act<T = any> = (input?: any) => Promise<Result<T>>
export function useAct() {
  const router = useRouter()
  const [pending, start] = useTransition()
  const run = useCallback((act: Act, input?: unknown, done?: (r: Result<any>) => void) => {
    start(async () => {
      let r: Result<any>
      try { r = await act(input) } catch (e) {
        if ((e as { digest?: string })?.digest?.startsWith('NEXT_REDIRECT')) throw e
        r = { ok: false, error: 'No connection. Nothing was saved, so try again when you have a signal.' }
      }
      if (r.ok) { if (r.message) toast(r.message); if (r.redirect) router.push(r.redirect) } else if (!done) toast(r.error, true)
      done?.(r)
    })
  }, [router])
  return { pending, run }
}

const Errors = createContext<Record<string, string>>({})
export function Form({ action, children, onDone, reset, hidden, className = 'stack' }: { action: Act; children: ReactNode; onDone?: (r: Extract<Result<any>, { ok: true }>) => void; reset?: boolean; hidden?: Record<string, string | null | undefined>; className?: string }) {
  const { pending, run } = useAct()
  const [fields, setFields] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const ref = useRef<HTMLFormElement>(null)
  return (
    <Errors value={fields}>
      {/* post: if this is sent before the scripts load, what was typed must not land in the address. */}
      <form ref={ref} method="post" className={className} noValidate aria-busy={pending} onSubmit={(e) => {
        e.preventDefault(); e.stopPropagation()
        if (pending) return
        const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter)
        run(action, fd, (r) => {
          if (r.ok) { setFields({}); setError(''); if (reset) ref.current?.reset(); onDone?.(r) }
          else { setFields(r.fields ?? {}); setError(r.error); requestAnimationFrame(() => ref.current?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus()) }
        })
      }}>
        {Object.entries(hidden ?? {}).map(([k, v]) => <input key={k} type="hidden" name={k} value={v ?? ''} />)}
        <Pending value={pending}>{children}</Pending>
        {error && <div className="note bad" role="alert">{error}</div>}
      </form>
    </Errors>
  )
}
const Pending = createContext(false)
export function Submit({ children, className = '', icon, ...rest }: ComponentProps<'button'> & { icon?: IconName }) {
  const pending = useContext(Pending)
  return <button type="submit" className={`btn primary ${className}`} disabled={pending} {...rest}>{pending ? <i className="spin" aria-hidden="true" /> : icon && <Icon name={icon} />}{children}</button>
}

type FieldProps = { name: string; label: ReactNode; hint?: ReactNode; optional?: boolean; pre?: string; post?: string; children?: ReactNode; options?: readonly (readonly [string, string])[] } & Omit<ComponentProps<'input'>, 'name' | 'children'>
export function Field({ name, label, hint, optional, pre, post, options, children, type = 'text', className = '', ...rest }: FieldProps) {
  const id = useId()
  const error = useContext(Errors)[name]
  const shared = { id, name, 'aria-invalid': !!error, 'aria-describedby': error || hint ? `${id}-d` : undefined }
  const numeric = type === 'number'
  return (
    <div className={`field ${className}`}>
      <label htmlFor={id}>{label}{optional && <span className="opt"> (optional)</span>}</label>
      {options || children ? <select className="input" {...shared} {...(rest as ComponentProps<'select'>)}>{children}{options?.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        : type === 'textarea' ? <textarea className="input" {...shared} {...(rest as unknown as ComponentProps<'textarea'>)} />
        : <span className={`affix ${pre ? 'has-pre' : ''} ${post ? 'has-post' : ''}`}>{pre && <span className="pre-x">{pre}</span>}
            <input className={`input ${numeric ? 'n' : ''}`} type={numeric ? 'text' : type} inputMode={numeric ? 'decimal' : type === 'tel' ? 'tel' : type === 'email' ? 'email' : undefined} {...shared} {...rest} />{post && <span className="post-x">{post}</span>}</span>}
      {(error || hint) && <div id={`${id}-d`} className={error ? 'error' : 'hint'}>{error || hint}</div>}
    </div>
  )
}
export function Choices({ name, label, options, value, required, type = 'radio', onChange }: { name: string; label: string; options: readonly (readonly [string, string])[]; value?: string; required?: boolean; type?: 'radio' | 'checkbox'; onChange?: (v: string) => void }) {
  const error = useContext(Errors)[name]
  return (
    <fieldset className="field"><legend className="label" style={{ marginBottom: 6 }}>{label}</legend>
      <div className="chips">{options.map(([v, l]) => <label key={v} className="chip"><input type={type} name={type === 'checkbox' ? `${name}[]` : name} value={v} defaultChecked={value === v} required={required} onChange={() => onChange?.(v)} />{l}</label>)}</div>
      {error && <div className="error">{error}</div>}
    </fieldset>
  )
}

// ── sheets ────────────────────────────────────────────────────────────────
export function Sheet({ open, onClose, title, wide, children }: { open: boolean; onClose: () => void; title: string; wide?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const d = ref.current!
    if (open && !d.open) { d.showModal(); document.documentElement.style.overflow = 'hidden' }
    if (!open && d.open) d.close()
    return () => { if (open) document.documentElement.style.overflow = '' }
  }, [open])
  return (
    <dialog ref={ref} className={`sheet ${wide ? 'wide' : ''}`} aria-labelledby={id} onClose={(e) => { if (e.target === ref.current) onClose() }} onCancel={(e) => { if (e.target !== ref.current) e.preventDefault() }} onClick={(e) => { if (e.target === ref.current) onClose() }}>
      {open && <><div className="sheet-head"><h2 id={id}>{title}</h2><button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" /></button></div><div className="sheet-body">{children}</div></>}
    </dialog>
  )
}
/** A button that opens a sheet. The sheet closes itself when a form inside succeeds, through `close`. */
export function SheetButton({ label, title, icon, className = 'btn', wide, children }: { label: ReactNode; title: string; icon?: IconName; className?: string; wide?: boolean; children: (close: () => void) => ReactNode }) {
  const [open, set] = useState(false)
  const close = useCallback(() => set(false), [])
  return <><button type="button" className={className} onClick={() => set(true)}>{icon && <Icon name={icon} />}{label}</button><Sheet open={open} onClose={close} title={title} wide={wide}>{children(close)}</Sheet></>
}
export function FormSheet({ label, title, icon, className, wide, action, hidden, submit, children, intro }: { label: ReactNode; title: string; icon?: IconName; className?: string; wide?: boolean; action: Act; hidden?: Record<string, string | null | undefined>; submit: string; children: ReactNode; intro?: ReactNode }) {
  return <SheetButton {...{ label, title, icon, className, wide }}>{(close) => <Form action={action} hidden={hidden} onDone={close}>{intro}{children}<Submit className="block">{submit}</Submit></Form>}</SheetButton>
}

export function ActButton({ act, input, children, icon, className = 'btn', onDone, label }: { act: Act; input?: unknown; children?: ReactNode; icon?: IconName; className?: string; onDone?: () => void; label?: string }) {
  const { pending, run } = useAct()
  return <button type="button" className={className} disabled={pending} aria-label={label} onClick={() => run(act, input, (r) => { if (r.ok) onDone?.(); else toast(r.error, true) })}>{pending ? <i className="spin" aria-hidden="true" /> : icon && <Icon name={icon} />}{children}</button>
}
/** Anything destructive or hard to undo asks first, and says what will happen. */
export function ConfirmButton({ act, input, children, icon, className = 'btn danger', title, body, yes, label }: { act: Act; input?: unknown; children?: ReactNode; icon?: IconName; className?: string; title: string; body: ReactNode; yes: string; label?: string }) {
  const [open, set] = useState(false)
  const { pending, run } = useAct()
  return <>
    <button type="button" className={className} onClick={() => set(true)} aria-label={label}>{icon && <Icon name={icon} />}{children}</button>
    <Sheet open={open} onClose={() => set(false)} title={title}><div className="stack"><p>{body}</p><div className="grid2"><button type="button" className="btn" onClick={() => set(false)}>Go back</button>
      <button type="button" className="btn danger solid" disabled={pending} onClick={() => run(act, input, (r) => { set(false); if (!r.ok) toast(r.error, true) })}>{pending && <i className="spin" />}{yes}</button></div></div></Sheet>
  </>
}
export function Copy({ text, children = 'Copy link', className = 'btn' }: { text: string; children?: ReactNode; className?: string }) {
  const [ok, set] = useState(false)
  return <button type="button" className={className} onClick={async () => { try { await navigator.clipboard.writeText(text); set(true); setTimeout(() => set(false), 2000) } catch { window.prompt('Copy this:', text) } }}><Icon name={ok ? 'check' : 'copy'} />{ok ? 'Copied' : children}</button>
}
