/** An expected failure with a message written for the person using the app. */
export class Problem extends Error {
  constructor(message: string, readonly fields?: Record<string, string>) { super(message) }
}
export type Result<T = unknown> =
  | { ok: true; message?: string; redirect?: string; data?: T }
  | { ok: false; error: string; fields?: Record<string, string> }
