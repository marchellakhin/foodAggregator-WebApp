import test from "node:test";
import assert from "node:assert/strict";
import {
  createAttachmentDownloadUrl,
  listSubmissionAttachments,
  SIGNED_URL_TTL_SECONDS,
  uploadSubmissionAttachment,
} from "../lib/server/storage/attachment.service.js";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const SUBMISSION_ID = "22222222-2222-4222-8222-222222222222";
const ATTACHMENT_ID = "33333333-3333-4333-8333-333333333333";

function queryBuilder(result, onInsert = () => {}) {
  let inserted;
  const builder = {
    select() { return builder; },
    eq() { return builder; },
    order() { return builder; },
    insert(value) {
      inserted = value;
      onInsert(value);
      return builder;
    },
    async maybeSingle() { return result; },
    async single() { return result; },
    then(resolve, reject) { return Promise.resolve(result).then(resolve, reject); },
    get inserted() { return inserted; },
  };
  return builder;
}

function makeFile({ name = "proof.pdf", type = "application/pdf", size = 128, bytes } = {}) {
  const signature = bytes ?? (
    type === "application/pdf"
      ? [0x25, 0x50, 0x44, 0x46, 0x2d]
      : type === "image/png"
        ? [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
        : type === "image/jpeg"
          ? [0xff, 0xd8, 0xff]
          : []
  );
  return {
    name,
    type,
    size,
    async arrayBuffer() {
      const buffer = new ArrayBuffer(size);
      new Uint8Array(buffer).set(signature.slice(0, size));
      return buffer;
    },
  };
}

function makeSupabase({
  submission = {
    id: SUBMISSION_ID,
    applicant_id: USER_ID,
    submission_type: "claim",
    status: "pending_approval",
    revision_number: 1,
  },
  submissionError = null,
  attachmentRows = [],
  attachmentRow = null,
  insertError = null,
  uploadError = null,
  signedUrlError = null,
} = {}) {
  const state = {
    uploaded: [],
    removed: [],
    inserted: null,
    signedUrlArgs: null,
  };

  return {
    state,
    from(table) {
      if (table === "umkm_submissions") {
        return queryBuilder({ data: submission, error: submissionError });
      }
      if (table === "submission_attachments") {
        const result = attachmentRow
          ? { data: attachmentRow, error: null }
          : { data: attachmentRows, error: null };
        return queryBuilder(insertError ? { data: null, error: insertError } : result, (value) => {
          state.inserted = value;
        });
      }
      throw new Error(`Unexpected table: ${table}`);
    },
    storage: {
      from(bucket) {
        return {
          async upload(path, file, options) {
            state.uploaded.push({ bucket, path, file, options });
            return { data: { path }, error: uploadError };
          },
          async remove(paths) {
            state.removed.push({ bucket, paths });
            return { data: [], error: null };
          },
          async createSignedUrl(path, expiresIn, options) {
            state.signedUrlArgs = { bucket, path, expiresIn, options };
            return {
              data: { signedUrl: "https://storage.example.test/signed-file" },
              error: signedUrlError,
            };
          },
        };
      },
    },
  };
}

test("uploadSubmissionAttachment uploads to the private bucket and stores metadata", async () => {
  const row = {
    id: ATTACHMENT_ID,
    submission_id: SUBMISSION_ID,
    uploaded_by: USER_ID,
    bucket_id: "umkm-submission-attachments",
    storage_path: `${USER_ID}/${SUBMISSION_ID}/generated.pdf`,
    original_file_name: "proof.pdf",
    mime_type: "application/pdf",
    size_bytes: 128,
    submission_version: 1,
    created_at: "2026-12-12T00:00:00.000Z",
  };
  const supabaseClient = makeSupabase({ attachmentRow: row });

  const result = await uploadSubmissionAttachment({
    supabaseClient,
    userId: USER_ID,
    submissionId: SUBMISSION_ID,
    file: makeFile(),
  });

  assert.equal(result.id, ATTACHMENT_ID);
  assert.equal(result.submissionVersion, 1);
  assert.equal(supabaseClient.state.uploaded.length, 1);
  assert.match(supabaseClient.state.uploaded[0].path, new RegExp(`^${USER_ID}/${SUBMISSION_ID}/`));
  assert.equal(supabaseClient.state.uploaded[0].options.upsert, false);
  assert.equal(supabaseClient.state.inserted.uploaded_by, USER_ID);
  assert.equal(supabaseClient.state.inserted.submission_version, 1);
  assert.equal(supabaseClient.state.inserted.storage_path, supabaseClient.state.uploaded[0].path);
});

test("uploadSubmissionAttachment rejects promotion submissions before Storage upload", async () => {
  const supabaseClient = makeSupabase({
    submission: {
      id: SUBMISSION_ID,
      applicant_id: USER_ID,
      submission_type: "promotion",
      status: "pending_approval",
      revision_number: 1,
    },
  });

  await assert.rejects(
    uploadSubmissionAttachment({
      supabaseClient,
      userId: USER_ID,
      submissionId: SUBMISSION_ID,
      file: makeFile(),
    }),
    { code: "ATTACHMENT_TYPE_NOT_ALLOWED", status: 409 }
  );
  assert.equal(supabaseClient.state.uploaded.length, 0);
});

test("uploadSubmissionAttachment rejects a file with zero bytes", async () => {
  const supabaseClient = makeSupabase();

  await assert.rejects(
    uploadSubmissionAttachment({
      supabaseClient,
      userId: USER_ID,
      submissionId: SUBMISSION_ID,
      file: makeFile({ size: 0 }),
    }),
    { code: "INVALID_ATTACHMENT_FILE", status: 400 }
  );
  assert.equal(supabaseClient.state.uploaded.length, 0);
});

test("uploadSubmissionAttachment tries to remove an object if metadata insert fails", async () => {
  const supabaseClient = makeSupabase({
    insertError: { code: "42501", message: "row-level security" },
  });

  await assert.rejects(
    uploadSubmissionAttachment({
      supabaseClient,
      userId: USER_ID,
      submissionId: SUBMISSION_ID,
      file: makeFile(),
    }),
    { code: "FORBIDDEN", status: 403 }
  );
  assert.equal(supabaseClient.state.uploaded.length, 1);
  assert.equal(supabaseClient.state.removed.length, 1);
});

test("listSubmissionAttachments returns newest-first metadata for an allowed submission", async () => {
  const rows = [
    {
      id: ATTACHMENT_ID,
      submission_id: SUBMISSION_ID,
      uploaded_by: USER_ID,
      bucket_id: "umkm-submission-attachments",
      storage_path: "private/path.pdf",
      original_file_name: "proof.pdf",
      mime_type: "application/pdf",
      size_bytes: "128",
      submission_version: 2,
      created_at: "2026-12-12T00:00:00.000Z",
    },
  ];
  const supabaseClient = makeSupabase({ attachmentRows: rows });

  const result = await listSubmissionAttachments({
    supabaseClient,
    userId: USER_ID,
    submissionId: SUBMISSION_ID,
  });

  assert.equal(result.length, 1);
  assert.equal(result[0].originalFileName, "proof.pdf");
  assert.equal(result[0].sizeBytes, 128);
  assert.equal(result[0].submissionVersion, 2);
});

test("listSubmissionAttachments hides a submission that RLS does not expose", async () => {
  const supabaseClient = makeSupabase({ submission: null });

  await assert.rejects(
    listSubmissionAttachments({
      supabaseClient,
      userId: USER_ID,
      submissionId: SUBMISSION_ID,
    }),
    { code: "SUBMISSION_NOT_FOUND", status: 404 }
  );
});

test("createAttachmentDownloadUrl creates a five-minute signed URL for an allowed attachment", async () => {
  const row = {
    id: ATTACHMENT_ID,
    submission_id: SUBMISSION_ID,
    uploaded_by: USER_ID,
    bucket_id: "umkm-submission-attachments",
    storage_path: `${USER_ID}/${SUBMISSION_ID}/generated.pdf`,
    original_file_name: "proof.pdf",
    mime_type: "application/pdf",
    size_bytes: 128,
    submission_version: 1,
    created_at: "2026-12-12T00:00:00.000Z",
  };
  const supabaseClient = makeSupabase({ attachmentRow: row });

  const result = await createAttachmentDownloadUrl({
    supabaseClient,
    userId: USER_ID,
    attachmentId: ATTACHMENT_ID,
  });

  assert.equal(result.downloadUrl, "https://storage.example.test/signed-file");
  assert.equal(result.attachment.submissionVersion, 1);
  assert.equal(result.expiresInSeconds, SIGNED_URL_TTL_SECONDS);
  assert.equal(supabaseClient.state.signedUrlArgs.expiresIn, 300);
  assert.equal(supabaseClient.state.signedUrlArgs.options.download, "proof.pdf");
});

test("createAttachmentDownloadUrl returns 404 when RLS hides the attachment metadata", async () => {
  const supabaseClient = makeSupabase({ attachmentRow: null, attachmentRows: [] });

  await assert.rejects(
    createAttachmentDownloadUrl({
      supabaseClient,
      userId: USER_ID,
      attachmentId: ATTACHMENT_ID,
    }),
    { code: "ATTACHMENT_NOT_FOUND", status: 404 }
  );
});

test("attachment service rejects malformed submission IDs before querying", async () => {
  const supabaseClient = makeSupabase();

  await assert.rejects(
    listSubmissionAttachments({
      supabaseClient,
      userId: USER_ID,
      submissionId: "not-a-uuid",
    }),
    { code: "INVALID_ATTACHMENT_INPUT", status: 400 }
  );
});


test("uploadSubmissionAttachment rejects files larger than 5 MB", async () => {
  const supabaseClient = makeSupabase();
  await assert.rejects(
    uploadSubmissionAttachment({
      supabaseClient,
      userId: USER_ID,
      submissionId: SUBMISSION_ID,
      file: makeFile({ size: 5 * 1024 * 1024 + 1 }),
    }),
    { code: "ATTACHMENT_TOO_LARGE", status: 413 }
  );
  assert.equal(supabaseClient.state.uploaded.length, 0);
});

test("uploadSubmissionAttachment rejects MIME type outside allow-list", async () => {
  const supabaseClient = makeSupabase();
  await assert.rejects(
    uploadSubmissionAttachment({
      supabaseClient,
      userId: USER_ID,
      submissionId: SUBMISSION_ID,
      file: makeFile({ name: "proof.txt", type: "text/plain" }),
    }),
    { code: "ATTACHMENT_TYPE_NOT_ALLOWED", status: 415 }
  );
  assert.equal(supabaseClient.state.uploaded.length, 0);
});

test("uploadSubmissionAttachment validates the file signature instead of trusting the browser MIME", async () => {
  const supabaseClient = makeSupabase();
  await assert.rejects(
    uploadSubmissionAttachment({
      supabaseClient,
      userId: USER_ID,
      submissionId: SUBMISSION_ID,
      file: makeFile({ name: "proof.pdf", type: "application/pdf", bytes: [0x00, 0x01, 0x02] }),
    }),
    { code: "ATTACHMENT_CONTENT_TYPE_INVALID", status: 415 }
  );
  assert.equal(supabaseClient.state.uploaded.length, 0);
});

test("uploadSubmissionAttachment rejects mismatched extension and detected content", async () => {
  const supabaseClient = makeSupabase();
  await assert.rejects(
    uploadSubmissionAttachment({
      supabaseClient,
      userId: USER_ID,
      submissionId: SUBMISSION_ID,
      file: makeFile({ name: "proof.pdf", type: "image/png" }),
    }),
    { code: "ATTACHMENT_MIME_MISMATCH", status: 415 }
  );
  assert.equal(supabaseClient.state.uploaded.length, 0);
});


test("upload during revision is assigned to the next submission version before resubmit", async () => {
  const supabaseClient = makeSupabase({
    submission: {
      id: SUBMISSION_ID,
      applicant_id: USER_ID,
      submission_type: "claim",
      status: "revision_requested",
      revision_number: 2,
    },
  });

  await uploadSubmissionAttachment({
    supabaseClient,
    userId: USER_ID,
    submissionId: SUBMISSION_ID,
    file: makeFile(),
  });

  assert.equal(supabaseClient.state.inserted.submission_version, 3);
});
