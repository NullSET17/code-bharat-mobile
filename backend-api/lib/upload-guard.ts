export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // 4 MB hard limit
const MAX_MULTIPART_OVERHEAD_BYTES = 64 * 1024; // 64 KB for form fields & boundaries

export const ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'application/pdf',
] as const;

export type AllowedMimeType = (typeof ALLOWED_MIME_TYPES)[number];

export interface ValidatedUploadPayload {
  mimeType: AllowedMimeType;
  fileName: string;
  fileBytes: Uint8Array;
  fields: Record<string, string>;
}

export type UploadGuardResult =
  | { ok: true; payload: ValidatedUploadPayload }
  | { ok: false; status: number; error: string };

function isAllowedMimeType(mime: string): mime is AllowedMimeType {
  return (ALLOWED_MIME_TYPES as readonly string[]).includes(mime);
}

function normalizeMimeType(rawHeaderValue: string | null): string {
  if (!rawHeaderValue) {
    return '';
  }
  return rawHeaderValue.split(';')[0]?.trim().toLowerCase() ?? '';
}

function extractMultipartBoundary(contentTypeHeader: string): string | null {
  const match = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentTypeHeader);
  const boundary = match?.[1] ?? match?.[2];
  return boundary ? boundary.trim() : null;
}

function indexOfBytes(
  haystack: Uint8Array,
  needle: Uint8Array,
  fromIndex: number = 0
): number {
  if (needle.length === 0 || haystack.length < needle.length) {
    return -1;
  }
  const maxStart = haystack.length - needle.length;
  for (let i = fromIndex; i <= maxStart; i += 1) {
    let matched = true;
    for (let j = 0; j < needle.length; j += 1) {
      if (haystack[i + j] !== needle[j]) {
        matched = false;
        break;
      }
    }
    if (matched) {
      return i;
    }
  }
  return -1;
}

function concatUint8Arrays(chunks: Uint8Array[], totalLength: number): Uint8Array {
  const merged = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  return merged;
}

function matchesMagicSignature(bytes: Uint8Array, mimeType: AllowedMimeType): boolean {
  if (bytes.length < 4) {
    return false;
  }
  if (mimeType === 'image/jpeg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47
    );
  }
  // application/pdf: starts with "%PDF-"
  return (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  );
}

/**
 * Reads a request stream with a strict byte ceiling, cancelling the reader
 * immediately if the byte limit is exceeded before buffering further chunks.
 * For multipart requests, inspects part headers as they stream in so disallowed
 * MIME types abort before file bytes accumulate.
 */
async function readBoundedStream(
  body: ReadableStream<Uint8Array>,
  maxTotalBytes: number,
  boundaryBytes?: Uint8Array
): Promise<{ ok: true; buffer: Uint8Array } | { ok: false; status: number; error: string }> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  let checkedMultipartHeaders = false;

  const decoder = new TextDecoder('utf-8', { fatal: false });
  const headerDelimiter = new Uint8Array([0x0d, 0x0a, 0x0d, 0x0a]); // \r\n\r\n

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (!value || value.byteLength === 0) {
        continue;
      }

      totalBytes += value.byteLength;
      if (totalBytes > maxTotalBytes) {
        await reader.cancel().catch(() => {});
        return {
          ok: false,
          status: 413,
          error: 'File exceeds the 4 MB upload limit.',
        };
      }

      chunks.push(value);

      // Early-inspect streaming multipart headers to reject invalid MIME types
      // before buffering the rest of the file stream.
      if (boundaryBytes && !checkedMultipartHeaders) {
        const preview = concatUint8Arrays(chunks, totalBytes);
        let searchFrom = 0;
        while (true) {
          const bIdx = indexOfBytes(preview, boundaryBytes, searchFrom);
          if (bIdx === -1) {
            break;
          }
          const hdrStart = bIdx + boundaryBytes.length + 2;
          const hdrEnd = indexOfBytes(preview, headerDelimiter, hdrStart);
          if (hdrEnd === -1) {
            break;
          }
          const headerText = decoder.decode(preview.subarray(hdrStart, hdrEnd));
          if (/filename=/i.test(headerText)) {
            const ctMatch = /content-type:\s*([^\r\n;]+)/i.exec(headerText);
            const partMime = (ctMatch?.[1] ?? '').trim().toLowerCase();
            if (!isAllowedMimeType(partMime)) {
              await reader.cancel().catch(() => {});
              return {
                ok: false,
                status: 415,
                error: 'Unsupported file type. Allowed types: JPEG, PNG, PDF.',
              };
            }
            checkedMultipartHeaders = true;
            break;
          }
          searchFrom = hdrEnd + 4;
        }
      }
    }

    return { ok: true, buffer: concatUint8Arrays(chunks, totalBytes) };
  } catch {
    await reader.cancel().catch(() => {});
    return {
      ok: false,
      status: 400,
      error: 'Unable to read upload stream.',
    };
  }
}

function parseMultipartPayload(
  buffer: Uint8Array,
  boundary: string
): UploadGuardResult {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder('utf-8', { fatal: false });
  const boundaryMarker = encoder.encode(`--${boundary}`);
  const headerDelimiter = new Uint8Array([0x0d, 0x0a, 0x0d, 0x0a]);

  const fields: Record<string, string> = {};
  let fileBytes: Uint8Array | null = null;
  let fileMime: AllowedMimeType | null = null;
  let fileName = 'upload';

  let cursor = indexOfBytes(buffer, boundaryMarker, 0);
  while (cursor !== -1) {
    const afterBoundary = cursor + boundaryMarker.length;
    // Check for closing "--"
    if (
      afterBoundary + 1 < buffer.length &&
      buffer[afterBoundary] === 0x2d &&
      buffer[afterBoundary + 1] === 0x2d
    ) {
      break;
    }

    const partStart =
      buffer[afterBoundary] === 0x0d && buffer[afterBoundary + 1] === 0x0a
        ? afterBoundary + 2
        : afterBoundary;

    const headerEnd = indexOfBytes(buffer, headerDelimiter, partStart);
    if (headerEnd === -1) {
      break;
    }

    const nextBoundary = indexOfBytes(buffer, boundaryMarker, headerEnd + 4);
    if (nextBoundary === -1) {
      break;
    }

    // Strip trailing \r\n before the next boundary marker.
    const bodyEnd =
      nextBoundary >= 2 &&
      buffer[nextBoundary - 2] === 0x0d &&
      buffer[nextBoundary - 1] === 0x0a
        ? nextBoundary - 2
        : nextBoundary;

    const headerText = decoder.decode(buffer.subarray(partStart, headerEnd));
    const partBody = buffer.subarray(headerEnd + 4, bodyEnd);

    const nameMatch = /name="([^"]+)"/i.exec(headerText);
    const fieldName = nameMatch?.[1]?.trim();
    const filenameMatch = /filename="([^"]*)"/i.exec(headerText);

    if (filenameMatch) {
      const ctMatch = /content-type:\s*([^\r\n;]+)/i.exec(headerText);
      const rawMime = (ctMatch?.[1] ?? '').trim().toLowerCase();
      if (!isAllowedMimeType(rawMime)) {
        return {
          ok: false,
          status: 415,
          error: 'Unsupported file type. Allowed types: JPEG, PNG, PDF.',
        };
      }
      if (partBody.byteLength === 0) {
        return {
          ok: false,
          status: 400,
          error: 'Uploaded file is empty.',
        };
      }
      if (partBody.byteLength > MAX_UPLOAD_BYTES) {
        return {
          ok: false,
          status: 413,
          error: 'File exceeds the 4 MB upload limit.',
        };
      }
      if (!matchesMagicSignature(partBody, rawMime)) {
        return {
          ok: false,
          status: 415,
          error: 'File signature does not match declared MIME type.',
        };
      }
      fileBytes = partBody;
      fileMime = rawMime;
      fileName = filenameMatch[1]?.trim() || 'upload';
    } else if (fieldName) {
      if (partBody.byteLength <= 10_000) {
        fields[fieldName] = decoder.decode(partBody).trim();
      }
    }

    cursor = nextBoundary;
  }

  if (!fileBytes || !fileMime) {
    return {
      ok: false,
      status: 400,
      error: 'Missing file upload in multipart payload.',
    };
  }

  return {
    ok: true,
    payload: {
      mimeType: fileMime,
      fileName,
      fileBytes,
      fields,
    },
  };
}

/**
 * Inspects Content-Length and Content-Type / multipart stream headers BEFORE
 * buffering file bytes into memory, rejecting files > 4 MB or outside the
 * explicit allowlist (`image/jpeg`, `image/png`, `application/pdf`).
 */
export async function validateAndReadUpload(
  request: Request
): Promise<UploadGuardResult> {
  const rawContentType = request.headers.get('content-type') ?? '';
  const baseContentType = normalizeMimeType(rawContentType);
  const contentLengthHeader = request.headers.get('content-length');

  const isMultipart = baseContentType === 'multipart/form-data';
  const isDirectAllowedBinary = isAllowedMimeType(baseContentType);

  if (!isMultipart && !isDirectAllowedBinary) {
    return {
      ok: false,
      status: 415,
      error:
        'Unsupported Content-Type. Use multipart/form-data or raw image/jpeg, image/png, application/pdf.',
    };
  }

  const maxRequestBytes = isMultipart
    ? MAX_UPLOAD_BYTES + MAX_MULTIPART_OVERHEAD_BYTES
    : MAX_UPLOAD_BYTES;

  // Step 1a: Reject based on Content-Length header BEFORE touching the stream.
  if (contentLengthHeader !== null) {
    const declaredLength = Number(contentLengthHeader);
    if (!Number.isFinite(declaredLength) || declaredLength < 0) {
      return {
        ok: false,
        status: 400,
        error: 'Invalid Content-Length header.',
      };
    }
    if (declaredLength === 0) {
      return {
        ok: false,
        status: 400,
        error: 'Uploaded file is empty.',
      };
    }
    if (declaredLength > maxRequestBytes) {
      return {
        ok: false,
        status: 413,
        error: 'File exceeds the 4 MB upload limit.',
      };
    }
  }

  if (!request.body) {
    return {
      ok: false,
      status: 400,
      error: 'Request body is required.',
    };
  }

  // Step 1b: Stream with bounded byte cap + early multipart header inspection.
  if (isDirectAllowedBinary) {
    const streamResult = await readBoundedStream(request.body, MAX_UPLOAD_BYTES);
    if (!streamResult.ok) {
      return streamResult;
    }
    if (streamResult.buffer.byteLength === 0) {
      return {
        ok: false,
        status: 400,
        error: 'Uploaded file is empty.',
      };
    }
    if (!matchesMagicSignature(streamResult.buffer, baseContentType)) {
      return {
        ok: false,
        status: 415,
        error: 'File signature does not match declared MIME type.',
      };
    }

    const fileName =
      request.headers.get('x-file-name')?.trim().slice(0, 128) || 'hazard-upload';

    return {
      ok: true,
      payload: {
        mimeType: baseContentType,
        fileName,
        fileBytes: streamResult.buffer,
        fields: {},
      },
    };
  }

  const boundary = extractMultipartBoundary(rawContentType);
  if (!boundary) {
    return {
      ok: false,
      status: 400,
      error: 'Missing multipart boundary header.',
    };
  }

  const boundaryBytes = new TextEncoder().encode(`--${boundary}`);
  const streamResult = await readBoundedStream(
    request.body,
    maxRequestBytes,
    boundaryBytes
  );
  if (!streamResult.ok) {
    return streamResult;
  }

  return parseMultipartPayload(streamResult.buffer, boundary);
}
