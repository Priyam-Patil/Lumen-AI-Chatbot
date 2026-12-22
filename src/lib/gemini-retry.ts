export type TextChunk = { text?: string };

type RetryOptions = {
  maxRetries?: number;
  initialDelayMs?: number;
  wait?: (milliseconds: number) => Promise<void>;
  signal?: AbortSignal;
};

const waitFor = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

export function isGeminiUnavailable(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const candidate = error as {
    status?: unknown;
    code?: unknown;
    message?: unknown;
  };
  return (
    candidate.status === 503 ||
    candidate.code === 503 ||
    (typeof candidate.message === "string" &&
      /(?:\b503\b|service[_ ]unavailable|temporarily unavailable)/i.test(
        candidate.message,
      ))
  );
}

/** Retries only temporary provider outages before the first response text. */
export async function* retryGeminiTextStream<T extends TextChunk>(
  createStream: () => Promise<AsyncIterable<T>>,
  options: RetryOptions = {},
): AsyncGenerator<T> {
  const maxRetries = Math.max(0, Math.min(options.maxRetries ?? 2, 2));
  const initialDelayMs = options.initialDelayMs ?? 250;
  const wait = options.wait ?? waitFor;
  let attempt = 0;
  let emittedText = false;

  while (!options.signal?.aborted) {
    try {
      const stream = await createStream();
      for await (const chunk of stream) {
        if (options.signal?.aborted) return;
        if (chunk.text) emittedText = true;
        yield chunk;
      }
      return;
    } catch (error) {
      if (
        emittedText ||
        !isGeminiUnavailable(error) ||
        attempt >= maxRetries ||
        options.signal?.aborted
      ) {
        throw error;
      }
      await wait(initialDelayMs * 2 ** attempt);
      attempt += 1;
    }
  }
}
