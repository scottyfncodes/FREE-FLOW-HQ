import { Brand } from '@/components/icon'
import { RecoverForm } from '@/components/join-form'
export const metadata = { title: 'Reset password' }
export default function Recover() { return <main className="gate"><Brand href="/login" /><div className="gate-card"><RecoverForm /></div></main> }
