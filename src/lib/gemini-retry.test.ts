import { describe, expect, it, vi } from "vitest";
import { isGeminiUnavailable, retryGeminiTextStream } from "./gemini-retry";

async function collect<T>(stream: AsyncIterable<T>) {
  const values: T[] = [];
  for await (const value of stream) values.push(value);
  return values;
}

describe("Gemini streaming retry", () => {
  it("retries 503 failures at most twice before returning text", async () => {
    const create = vi
      .fn<() => Promise<AsyncIterable<{ text: string }>>>()
      .mockRejectedValueOnce({ status: 503, message: "service unavailable" })
      .mockRejectedValueOnce({ status: 503, message: "service unavailable" })
      .mockResolvedValueOnce(
        (async function* () {
          yield { text: "ready" };
        })(),
      );
    const delays: number[] = [];
    const wait = vi.fn(async (milliseconds: number) => {
      delays.push(milliseconds);
    });

    const values = await collect(retryGeminiTextStream(create, { wait }));

    expect(values).toEqual([{ text: "ready" }]);
    expect(create).toHaveBeenCalledTimes(3);
    expect(wait).toHaveBeenCalledTimes(2);
    expect(delays).toEqual([250, 500]);
  });

  it("does not retry after response text has begun", async () => {
    const create = vi.fn(async () =>
      (async function* () {
        yield { text: "partial" };
        throw { status: 503, message: "temporarily unavailable" };
      })(),
    );

    const values: Array<{ text: string }> = [];
    await expect(
      (async () => {
        for await (const chunk of retryGeminiTextStream(create))
          values.push(chunk);
      })(),
    ).rejects.toMatchObject({ status: 503 });

    expect(values).toEqual([{ text: "partial" }]);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("does not retry non-503 failures", async () => {
    const failure = { status: 401, message: "invalid credentials" };
    const create = vi.fn().mockRejectedValue(failure);

    await expect(collect(retryGeminiTextStream(create))).rejects.toBe(failure);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("recognizes Gemini 503 status variants", () => {
    expect(isGeminiUnavailable({ status: 503 })).toBe(true);
    expect(isGeminiUnavailable(new Error("503 service_unavailable"))).toBe(
      true,
    );
    expect(isGeminiUnavailable({ status: 429 })).toBe(false);
  });
});
