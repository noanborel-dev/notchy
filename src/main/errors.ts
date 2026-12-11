// The speech engine's errors (copied from the source app's errors.ts, trimmed to what local speech throws).

export class NoSpeechError extends Error {
  constructor() {
    super('No speech detected')
    this.name = 'NoSpeechError'
  }
}


// A capability problem, not a transient one: the installed native
// binding cannot run the selected model at all. Retrying re-runs the
// same impossible call, so callers must treat this as terminal.
export class ModelUnsupportedError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ModelUnsupportedError'
  }
}

// The speech worker failed on the CPU too, after the GPU had already failed or
// been given up on (shared/speech-fallback.ts). There is nothing left to try
// now: not a retry on the spot, and not a background replay every few seconds.
export class SpeechEngineFailedError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SpeechEngineFailedError'
  }
}
