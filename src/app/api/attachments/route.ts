import { NextResponse } from "next/server";
import { authorized, sameOrigin } from "@/lib/auth";
import {
  AttachmentError,
  MAX_TOTAL_ATTACHMENT_BYTES,
  validateAndExtractAttachments,
} from "@/lib/attachments";

export const runtime = "nodejs";
export const maxDuration = 10;

export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return NextResponse.json({ error: "Invalid origin." }, { status: 403 });
  }
  if (!(await authorized())) {
    return NextResponse.json(
      { error: "Sign in to continue." },
      { status: 401 },
    );
  }
  const contentLength = Number(request.headers.get("content-length") || 0);
  const maximumBodyBytes =
    Math.ceil((MAX_TOTAL_ATTACHMENT_BYTES * 4) / 3) + 16_000;
  if (contentLength > maximumBodyBytes) {
    return NextResponse.json(
      { error: "The combined upload request is too large." },
      { status: 413 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400 },
    );
  }
  if (!body || typeof body !== "object" || !("attachments" in body)) {
    return NextResponse.json(
      { error: "Attachments are required." },
      { status: 400 },
    );
  }
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const attachments = await Promise.race([
      validateAndExtractAttachments(
        (body as { attachments: unknown }).attachments,
      ),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(
          () => reject(new Error("Attachment processing exceeded 8 seconds.")),
          8_000,
        );
      }),
    ]);
    return NextResponse.json(
      { attachments },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const timedOut =
      error instanceof Error && error.message.includes("exceeded 8 seconds");
    return NextResponse.json(
      {
        error: timedOut
          ? "Attachment processing took too long. Try a smaller or simpler file."
          : error instanceof AttachmentError
            ? error.message
            : "The attachments could not be safely processed.",
      },
      {
        status: timedOut ? 408 : 400,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}
