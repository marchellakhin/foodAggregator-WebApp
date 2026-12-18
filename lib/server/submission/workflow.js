import {
  SUBMISSION_ACTION,
  SUBMISSION_STATUS,
  SUBMISSION_TYPE,
} from "./constants.js";

export class SubmissionWorkflowError extends Error {
  constructor(message, { code = "INVALID_SUBMISSION_TRANSITION", status = 409 } = {}) {
    super(message);
    this.name = "SubmissionWorkflowError";
    this.code = code;
    this.status = status;
  }
}

const ADMIN_ACTIONS = new Set([
  SUBMISSION_ACTION.APPROVE,
  SUBMISSION_ACTION.REJECT,
  SUBMISSION_ACTION.REQUEST_REVISION,
  SUBMISSION_ACTION.ISSUE_PAYMENT,
]);

const APPLICANT_ACTIONS = new Set([
  SUBMISSION_ACTION.RESUBMIT,
  SUBMISSION_ACTION.CANCEL,
]);

const SYSTEM_ACTIONS = new Set([
  SUBMISSION_ACTION.EXPIRE_PAYMENT,
  SUBMISSION_ACTION.CANCEL_LATE_PAYMENT,
]);

const TRANSITIONS = Object.freeze({
  [SUBMISSION_TYPE.CLAIM]: {
    [SUBMISSION_STATUS.PENDING_APPROVAL]: {
      [SUBMISSION_ACTION.APPROVE]: SUBMISSION_STATUS.APPROVED,
      [SUBMISSION_ACTION.REJECT]: SUBMISSION_STATUS.REJECTED,
      [SUBMISSION_ACTION.REQUEST_REVISION]: SUBMISSION_STATUS.REVISION_REQUESTED,
    },
    [SUBMISSION_STATUS.REVISION_REQUESTED]: {
      [SUBMISSION_ACTION.RESUBMIT]: SUBMISSION_STATUS.PENDING_APPROVAL,
    },
    [SUBMISSION_STATUS.REJECTED]: {
      [SUBMISSION_ACTION.RESUBMIT]: SUBMISSION_STATUS.PENDING_APPROVAL,
    },
  },
  [SUBMISSION_TYPE.CORRECTION]: {
    [SUBMISSION_STATUS.PENDING_APPROVAL]: {
      [SUBMISSION_ACTION.APPROVE]: SUBMISSION_STATUS.APPROVED,
      [SUBMISSION_ACTION.REJECT]: SUBMISSION_STATUS.REJECTED,
      [SUBMISSION_ACTION.REQUEST_REVISION]: SUBMISSION_STATUS.REVISION_REQUESTED,
    },
    [SUBMISSION_STATUS.REVISION_REQUESTED]: {
      [SUBMISSION_ACTION.RESUBMIT]: SUBMISSION_STATUS.PENDING_APPROVAL,
    },
    [SUBMISSION_STATUS.REJECTED]: {
      [SUBMISSION_ACTION.RESUBMIT]: SUBMISSION_STATUS.PENDING_APPROVAL,
    },
  },
  [SUBMISSION_TYPE.PROMOTION]: {
    [SUBMISSION_STATUS.PENDING_APPROVAL]: {
      [SUBMISSION_ACTION.APPROVE]: SUBMISSION_STATUS.APPROVED,
      [SUBMISSION_ACTION.REJECT]: SUBMISSION_STATUS.REJECTED,
      [SUBMISSION_ACTION.REQUEST_REVISION]: SUBMISSION_STATUS.REVISION_REQUESTED,
      [SUBMISSION_ACTION.CANCEL]: SUBMISSION_STATUS.CANCELLED,
    },
    [SUBMISSION_STATUS.REVISION_REQUESTED]: {
      [SUBMISSION_ACTION.RESUBMIT]: SUBMISSION_STATUS.PENDING_APPROVAL,
      [SUBMISSION_ACTION.CANCEL]: SUBMISSION_STATUS.CANCELLED,
    },
    [SUBMISSION_STATUS.REJECTED]: {
      [SUBMISSION_ACTION.RESUBMIT]: SUBMISSION_STATUS.PENDING_APPROVAL,
      [SUBMISSION_ACTION.CANCEL]: SUBMISSION_STATUS.CANCELLED,
    },
    [SUBMISSION_STATUS.APPROVED]: {
      [SUBMISSION_ACTION.ISSUE_PAYMENT]: SUBMISSION_STATUS.PENDING_PAYMENT,
    },
    [SUBMISSION_STATUS.PENDING_PAYMENT]: {
      [SUBMISSION_ACTION.EXPIRE_PAYMENT]: SUBMISSION_STATUS.EXPIRED,
      [SUBMISSION_ACTION.CANCEL_LATE_PAYMENT]: SUBMISSION_STATUS.CANCELLED,
    },
  },
});

function assertActor({ action, actorRole, actorId, applicantId }) {
  if (ADMIN_ACTIONS.has(action) && actorRole !== "admin") {
    throw new SubmissionWorkflowError("Aksi ini hanya dapat dilakukan Admin", {
      code: "FORBIDDEN",
      status: 403,
    });
  }

  if (APPLICANT_ACTIONS.has(action)) {
    if (actorRole !== "user" || !actorId || actorId !== applicantId) {
      throw new SubmissionWorkflowError("Aksi ini hanya dapat dilakukan pemilik pengajuan", {
        code: "FORBIDDEN",
        status: 403,
      });
    }
  }

  if (SYSTEM_ACTIONS.has(action) && actorRole !== "system") {
    throw new SubmissionWorkflowError("Aksi ini hanya dapat dilakukan proses sistem", {
      code: "FORBIDDEN",
      status: 403,
    });
  }

  if (
    !ADMIN_ACTIONS.has(action) &&
    !APPLICANT_ACTIONS.has(action) &&
    !SYSTEM_ACTIONS.has(action)
  ) {
    throw new SubmissionWorkflowError("Aksi pengajuan tidak dikenal", {
      code: "UNKNOWN_ACTION",
      status: 400,
    });
  }
}

/**
 * Mengembalikan status berikutnya tanpa mengubah database.
 * Panggil dari service setelah identitas aktor diverifikasi oleh auth P2.
 */
export function getNextSubmissionStatus({
  submissionType,
  currentStatus,
  action,
  actorRole,
  actorId,
  applicantId,
}) {
  const typeTransitions = TRANSITIONS[submissionType];

  if (!typeTransitions) {
    throw new SubmissionWorkflowError("Jenis pengajuan tidak dikenal", {
      code: "INVALID_SUBMISSION_TYPE",
      status: 400,
    });
  }

  assertActor({ action, actorRole, actorId, applicantId });

  const nextStatus = typeTransitions[currentStatus]?.[action];

  if (!nextStatus) {
    throw new SubmissionWorkflowError(
      `Aksi '${action}' tidak valid untuk pengajuan ${submissionType} dengan status '${currentStatus}'`,
      { code: "INVALID_SUBMISSION_TRANSITION" }
    );
  }

  return nextStatus;
}

export function getAllowedSubmissionActions({ submissionType, currentStatus }) {
  const transitions = TRANSITIONS[submissionType]?.[currentStatus] ?? {};
  return Object.keys(transitions);
}
