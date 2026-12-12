
import test from "node:test";
import assert from "node:assert/strict";

import {
  SUBMISSION_ACTION,
  SUBMISSION_STATUS,
  SUBMISSION_TYPE,
} from "../lib/server/submission/constants.js";

import {
  getNextSubmissionStatus,
  getAllowedSubmissionActions,
  SubmissionWorkflowError,
} from "../lib/server/submission/workflow.js";

const applicantId = "user-123";

function runWorkflow({
  submissionType = SUBMISSION_TYPE.CLAIM,
  currentStatus = SUBMISSION_STATUS.PENDING_APPROVAL,
  action,
  actorRole = "admin",
  actorId = "admin-123",
  ownerId = applicantId,
}) {
  return getNextSubmissionStatus({
    submissionType,
    currentStatus,
    action,
    actorRole,
    actorId,
    applicantId: ownerId,
  });
}

test("Admin dapat menyetujui pengajuan Claim", () => {
  const result = runWorkflow({
    action: SUBMISSION_ACTION.APPROVE,
  });

  assert.equal(result, SUBMISSION_STATUS.APPROVED);
});

test("Admin dapat meminta revisi pengajuan Correction", () => {
  const result = runWorkflow({
    submissionType: SUBMISSION_TYPE.CORRECTION,
    action: SUBMISSION_ACTION.REQUEST_REVISION,
  });

  assert.equal(result, SUBMISSION_STATUS.REVISION_REQUESTED);
});

test("Pemilik dapat mengirim ulang pengajuan berstatus Ditunda", () => {
  const result = runWorkflow({
    currentStatus: SUBMISSION_STATUS.REVISION_REQUESTED,
    action: SUBMISSION_ACTION.RESUBMIT,
    actorRole: "user",
    actorId: applicantId,
  });

  assert.equal(result, SUBMISSION_STATUS.PENDING_APPROVAL);
});

test("Pengajuan Ditolak dapat diperbaiki dan dikirim ulang", () => {
  for (const submissionType of Object.values(SUBMISSION_TYPE)) {
    const result = runWorkflow({
      submissionType,
      currentStatus: SUBMISSION_STATUS.REJECTED,
      action: SUBMISSION_ACTION.RESUBMIT,
      actorRole: "user",
      actorId: applicantId,
    });

    assert.equal(result, SUBMISSION_STATUS.PENDING_APPROVAL);
  }
});

test("User lain tidak dapat mengirim ulang pengajuan milik orang lain", () => {
  assert.throws(
    () => runWorkflow({
      currentStatus: SUBMISSION_STATUS.REVISION_REQUESTED,
      action: SUBMISSION_ACTION.RESUBMIT,
      actorRole: "user",
      actorId: "other-user",
    }),
    (error) =>
      error instanceof SubmissionWorkflowError &&
      error.code === "FORBIDDEN" &&
      error.status === 403
  );
});

test("User tidak dapat melakukan aksi khusus Admin", () => {
  assert.throws(
    () => runWorkflow({
      action: SUBMISSION_ACTION.APPROVE,
      actorRole: "user",
      actorId: applicantId,
    }),
    (error) =>
      error instanceof SubmissionWorkflowError &&
      error.code === "FORBIDDEN"
  );
});

test("Admin dapat menerbitkan instruksi pembayaran promosi", () => {
  const result = runWorkflow({
    submissionType: SUBMISSION_TYPE.PROMOTION,
    currentStatus: SUBMISSION_STATUS.APPROVED,
    action: SUBMISSION_ACTION.ISSUE_PAYMENT,
  });

  assert.equal(result, SUBMISSION_STATUS.PENDING_PAYMENT);
});

test("Sistem dapat mengubah pembayaran yang kedaluwarsa", () => {
  const result = runWorkflow({
    submissionType: SUBMISSION_TYPE.PROMOTION,
    currentStatus: SUBMISSION_STATUS.PENDING_PAYMENT,
    action: SUBMISSION_ACTION.EXPIRE_PAYMENT,
    actorRole: "system",
    actorId: "system",
  });

  assert.equal(result, SUBMISSION_STATUS.EXPIRED);
});

test("Sistem dapat membatalkan pembayaran yang terlambat", () => {
  const result = runWorkflow({
    submissionType: SUBMISSION_TYPE.PROMOTION,
    currentStatus: SUBMISSION_STATUS.PENDING_PAYMENT,
    action: SUBMISSION_ACTION.CANCEL_LATE_PAYMENT,
    actorRole: "system",
    actorId: "system",
  });

  assert.equal(result, SUBMISSION_STATUS.CANCELLED);
});

test("Pemilik dapat membatalkan promosi sebelum persetujuan Admin", () => {
  const result = runWorkflow({
    submissionType: SUBMISSION_TYPE.PROMOTION,
    currentStatus: SUBMISSION_STATUS.PENDING_APPROVAL,
    action: SUBMISSION_ACTION.CANCEL,
    actorRole: "user",
    actorId: applicantId,
  });

  assert.equal(result, SUBMISSION_STATUS.CANCELLED);
});

test("Sistem tidak dapat melakukan aksi kedaluwarsa dengan role User", () => {
  assert.throws(
    () => runWorkflow({
      submissionType: SUBMISSION_TYPE.PROMOTION,
      currentStatus: SUBMISSION_STATUS.PENDING_PAYMENT,
      action: SUBMISSION_ACTION.EXPIRE_PAYMENT,
      actorRole: "user",
      actorId: applicantId,
    }),
    (error) =>
      error instanceof SubmissionWorkflowError &&
      error.code === "FORBIDDEN"
  );
});

test("Tidak boleh menyetujui pengajuan yang sudah ditolak", () => {
  assert.throws(
    () => runWorkflow({
      currentStatus: SUBMISSION_STATUS.REJECTED,
      action: SUBMISSION_ACTION.APPROVE,
    }),
    (error) =>
      error instanceof SubmissionWorkflowError &&
      error.code === "INVALID_SUBMISSION_TRANSITION"
  );
});

test("Mengembalikan daftar aksi berdasarkan status pengajuan", () => {
  const actions = getAllowedSubmissionActions({
    submissionType: SUBMISSION_TYPE.PROMOTION,
    currentStatus: SUBMISSION_STATUS.PENDING_APPROVAL,
  });

  assert.deepEqual(actions, [
    SUBMISSION_ACTION.APPROVE,
    SUBMISSION_ACTION.REJECT,
    SUBMISSION_ACTION.REQUEST_REVISION,
    SUBMISSION_ACTION.CANCEL,
  ]);
});
