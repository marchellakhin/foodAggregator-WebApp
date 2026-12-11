import { NextResponse } from "next/server";
import { AuthError } from "@/lib/auth";

/**
 * Format sukses standar: { "data": ... }
 */
export function jsonOk(data = {}, status = 200) {
  return NextResponse.json({ data }, { status });
}

/**
 * Format error standar: { "error": { "code", "message", "details"? } }
 */
export function jsonError(code, message, status = 400, details) {
  const error = { code, message };

  if (details !== undefined) {
    error.details = details;
  }

  return NextResponse.json({ error }, { status });
}

/**
 * Mengubah AuthError menjadi response standar.
 * Error lain dibiarkan agar ditangani sebagai 500 oleh route handler.
 */
export function authErrorJson(error) {
  if (error instanceof AuthError) {
    return jsonError(error.code, error.message, error.status);
  }

  throw error;
}

export async function readJsonBody(request) {
  try {
    return { body: await request.json(), error: null };
  } catch {
    return {
      body: null,
      error: jsonError("INVALID_JSON", "Body request harus JSON yang valid", 400),
    };
  }
}
