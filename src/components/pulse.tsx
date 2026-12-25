/** HaveAnApp Pulse: anonymous page counts, on the live product only. It loads with the sign-in page and the signed-in app, never on
 *  the pages customers open (/p, /i) or on invite links. The masks cover moving to one of those from inside the app: their codes
 *  are secrets, so they become ":id" before anything is sent. */
export function Pulse() {
  if (process.env.VERCEL_ENV !== 'production' || process.env.DEMO_MODE === '1') return null
  return <script defer src="https://haveanapp-pulse-collect.vercel.app/p.js" data-app="free-flow-hq" data-returning="on" data-mask="/join/*,/p/*,/i/*" />
}
/** Keeps an owner-enrollment code from Pulse out of the address bar before the router or a redirect can lose it. Runs first; sends nothing. */
export const PULSE_CAPTURE = "try{var m=/^#pulse-enroll=([0-9a-f]{64})$/.exec(location.hash);if(m){sessionStorage.setItem('pulse:enroll',m[1]);history.replaceState(history.state,'',location.pathname+location.search)}}catch(e){}"
