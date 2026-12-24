/** An error with a message that's ready to show on screen. */
export class AnswerError extends Error {
  constructor(
    message: string,
    readonly status = 502,
  ) {
    super(message);
  }
}

export const NOT_CONNECTED = 'The search worked, but no model is connected to write the answer. Follow "Connect a language model" in the README, then ask again.';
