export type AiErrorKind = 'auth' | 'balance' | 'input' | 'network' | 'server' | 'cancelled'

/** A failed call to an AI service, with a message a person can act on. */
export class AiError extends Error {
  readonly kind: AiErrorKind
  readonly status?: number

  constructor(kind: AiErrorKind, message: string, status?: number) {
    super(message)
    this.name = 'AiError'
    this.kind = kind
    this.status = status
  }
}
