/**
 * The result of a tool call, as the SDK's CallToolResult: built in one place,
 * so each success and each error is held to the response budget.
 */
import { CAP_NOTE, jsonResponseBytes, MAX_PAYLOAD_BYTES, MAX_RESPONSE_BYTES } from './responseBudget';

/** What a tool handler returns. */
export interface ToolText {
  // The index signature matches the SDK's CallToolResult, which the handler
  // return type must be assignable to.
  [key: string]: unknown;
  content: { type: 'text'; text: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

/**
 * A success carries the payload twice: as `structuredContent` for clients
 * that read the output schema, and as compact JSON text for those that do
 * not. Both come from the one object, and the response budget
 * (responseBudget.ts) counts both, in bytes; the worker cuts each payload to
 * it. What still comes out over it — which the worker's cuts should make
 * impossible — is refused here rather than written.
 *
 * An error omits `structuredContent`: its payload does not match the output
 * schema, and the SDK client validates `structuredContent` whenever present,
 * error or not. The error JSON stays in the text.
 */
export function json(payload: object, isError = false): ToolText {
  const text = JSON.stringify(payload);
  const bytes = jsonResponseBytes(text);
  if (bytes > MAX_PAYLOAD_BYTES) {
    return json(
      {
        error: 'response_too_large',
        response_bytes: bytes,
        max_response_bytes: MAX_RESPONSE_BYTES,
        message: `The response would be ${bytes} bytes. ${CAP_NOTE}`,
        guidance: 'Send a smaller sample or conf, or ask for less (max_events, include_snapshots).',
      },
      true,
    );
  }
  return {
    content: [{ type: 'text', text }],
    ...(isError ? { isError: true } : { structuredContent: payload as Record<string, unknown> }),
  };
}
