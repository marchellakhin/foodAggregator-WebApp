export class Sprint3ServiceError extends Error {
  constructor(
    message,
    {
      code = "SPRINT3_ERROR",
      status = 400,
      cause,
      details,
    } = {}
  ) {
    super(message);
    this.name = "Sprint3ServiceError";
    this.code = code;
    this.status = status;

    if (cause) {
      this.cause = cause;
    }

    if (details !== undefined) {
      this.details = details;
    }
  }
}

export const SPRINT3_ERROR = {
  INVALID_INPUT: "INVALID_INPUT",
  INVALID_PAGINATION: "INVALID_PAGINATION",
  NOT_FOUND: "NOT_FOUND",
  ADDRESS_NOT_FOUND: "ADDRESS_NOT_FOUND",
  FAVORITE_NOT_FOUND: "FAVORITE_NOT_FOUND",
  TARGET_NOT_FOUND: "TARGET_NOT_FOUND",
  VOUCHER_NOT_FOUND: "VOUCHER_NOT_FOUND",
  OFFER_NOT_FOUND: "OFFER_NOT_FOUND",
  INVALID_REFERENCE: "INVALID_REFERENCE",
  DUPLICATE_DATA: "DUPLICATE_DATA",
  FORBIDDEN: "FORBIDDEN",
  FETCH_FAILED: "SPRINT3_FETCH_FAILED",
  WRITE_FAILED: "SPRINT3_WRITE_FAILED",
  SCHEMA_OUTDATED: "SPRINT3_SCHEMA_OUTDATED",
};

function isCode(error, codes) {
  return codes.includes(error?.code);
}

export function mapSprint3DatabaseError(
  error,
  {
    message = "Terjadi kesalahan pada database",
    code = SPRINT3_ERROR.WRITE_FAILED,
    status = 500,
  } = {}
) {
  if (isCode(error, ["42501", "28000"])) {
    return new Sprint3ServiceError("Akses ditolak", {
      code: SPRINT3_ERROR.FORBIDDEN,
      status: 403,
      cause: error,
    });
  }

  if (error?.code === "P0002") {
    return new Sprint3ServiceError("Data tidak ditemukan", {
      code: SPRINT3_ERROR.NOT_FOUND,
      status: 404,
      cause: error,
    });
  }

  if (isCode(error, ["23503"])) {
    return new Sprint3ServiceError("Referensi data tidak ditemukan", {
      code: SPRINT3_ERROR.INVALID_REFERENCE,
      status: 400,
      cause: error,
    });
  }

  if (isCode(error, ["23514", "22001", "22P02"])) {
    return new Sprint3ServiceError(
      "Data tidak memenuhi ketentuan database",
      {
        code: SPRINT3_ERROR.INVALID_INPUT,
        status: 400,
        cause: error,
      }
    );
  }

  if (isCode(error, ["42P01", "42703", "42883"])) {
    return new Sprint3ServiceError(
      "Schema Sprint 3 P2 belum diperbarui. Terapkan migration 008.",
      {
        code: SPRINT3_ERROR.SCHEMA_OUTDATED,
        status: 503,
        cause: error,
      }
    );
  }

  if (error?.code === "23505") {
    return new Sprint3ServiceError(
      "Data dengan nilai unik tersebut sudah ada",
      {
        code: SPRINT3_ERROR.DUPLICATE_DATA,
        status: 409,
        cause: error,
      }
    );
  }

  return new Sprint3ServiceError(message, {
    code,
    status,
    cause: error,
  });
}

export function assertSprint3NoError(error, options) {
  if (error) {
    throw mapSprint3DatabaseError(error, options);
  }
}
