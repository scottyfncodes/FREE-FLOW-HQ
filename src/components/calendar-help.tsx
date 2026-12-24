import { Panel } from './bits'
import { Icon } from './icon'
import { Copy } from './ui'
export function CalendarHelp({ url }: { url: string }) {
  return <Panel title="On your phone’s calendar" sub="Installs and visits show up in Apple or Google Calendar and stay current."><div className="panel-body stack-s"><a className="btn" href={url.replace(/^https?:/, 'webcal:')}><Icon name="calendar" />Subscribe on this device</a><Copy text={url} className="btn quiet">Copy calendar link</Copy><p className="small muted">Anyone with this link can see your schedule, so keep it to your team.</p></div></Panel>
}
