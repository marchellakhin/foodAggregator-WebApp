import test from "node:test";
import assert from "node:assert/strict";

import {
  processLatePromotionPaymentAction,
} from "../lib/server/payment/late-promotion-payment.service.js";

const ORDER_ID = "BNB-PROMO-ORDER-001";
const TRANSACTION_ID = "midtrans-transaction-001";
const PAYMENT_TYPE = "gopay";
const REFUND_KEY = "BNB-LATE-REFUND-12345678123412341234123456789012";
const ACTION_REFERENCE = REFUND_KEY;
const LEASE_TOKEN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const INVOICE_AMOUNT = 125000;
const FIRST_ATTEMPTED_AT = new Date(Date.now() - 60_000).toISOString();

const DEFAULT_PREPARED = {
  action: "refund",
  actionStatus: "pending",
  invoiceId: "12345678-1234-1234-1234-123456789012",
  submissionId: "22345678-1234-1234-1234-123456789012",
  transactionId: TRANSACTION_ID,
  paymentStatus: "paid",
  paymentType: PAYMENT_TYPE,
  refundKey: REFUND_KEY,
  actionReference: ACTION_REFERENCE,
  failureReason: null,
  firstAttemptedAt: null,
  attemptCount: 0,
};

const DEFAULT_CLAIM = {
  claimed: true,
  duplicate: false,
  recovery: false,
  invoiceId: DEFAULT_PREPARED.invoiceId,
  action: "refund",
  actionStatus: "processing",
  transactionId: TRANSACTION_ID,
  actionReference: ACTION_REFERENCE,
  refundKey: REFUND_KEY,
  leaseToken: LEASE_TOKEN,
  leaseExpiresAt: new Date(Date.now() + 60_000).toISOString(),
  firstAttemptedAt: FIRST_ATTEMPTED_AT,
  attemptCount: 1,
};

const DEFAULT_RECOVERY_CLAIM = {
  ...DEFAULT_CLAIM,
  recovery: true,
  attemptCount: 2,
  firstAttemptedAt: FIRST_ATTEMPTED_AT,
  refundRetryExpiresAt: new Date(
    new Date(FIRST_ATTEMPTED_AT).getTime() + 7 * 24 * 60 * 60 * 1000
  ).toISOString(),
};

const DEFAULT_SNAPSHOT = {
  orderId: ORDER_ID,
  transactionId: TRANSACTION_ID,
  transactionStatus: "settlement",
  fraudStatus: "accept",
  paymentType: PAYMENT_TYPE,
  amount: INVOICE_AMOUNT,
  refunds: null,
};

function createHarness({
  prepared = DEFAULT_PREPARED,
  claimResult = DEFAULT_CLAIM,
  recoveryClaimResult = DEFAULT_RECOVERY_CLAIM,
  rpcErrors = {},
  completionResult = null,
  paymentNotificationResult = {
    processed: true,
    duplicate: false,
    stale: false,
    invoiceId: DEFAULT_PREPARED.invoiceId,
    submissionId: DEFAULT_PREPARED.submissionId,
    paymentStatus: "cancelled",
    providerTransactionStatus: "cancel",
  },
} = {}) {
  const calls = [];
  const serviceClient = {
    async rpc(functionName, arguments_) {
      calls.push({ functionName, arguments_ });
      if (rpcErrors[functionName]) {
        return { data: null, error: rpcErrors[functionName] };
      }

      if (functionName === "prepare_late_promotion_payment_action") {
        return { data: prepared, error: null };
      }
      if (functionName === "claim_late_promotion_payment_action") {
        return { data: claimResult, error: null };
      }
      if (functionName === "claim_late_promotion_payment_recovery") {
        return { data: recoveryClaimResult, error: null };
      }
      if (functionName === "process_midtrans_payment_notification") {
        return { data: paymentNotificationResult, error: null };
      }
      if (functionName === "complete_late_promotion_payment_action") {
        return {
          data: completionResult ?? {
            updated: true,
            duplicate: false,
            action: prepared.action,
            actionStatus: arguments_.p_action_status,
            refundStatus: arguments_.p_action_status === "succeeded"
              ? "refunded"
              : "pending",
            refundReference: arguments_.p_refund_reference ?? REFUND_KEY,
            refundedAt: arguments_.p_refunded_at ?? null,
          },
          error: null,
        };
      }

      throw new Error(`Unexpected RPC: ${functionName}`);
    },
  };

  return { calls, serviceClient };
}

function defaultInput(overrides = {}) {
  return {
    orderId: ORDER_ID,
    transactionId: TRANSACTION_ID,
    paymentType: PAYMENT_TYPE,
    verifiedStatus: DEFAULT_SNAPSHOT,
    ...overrides,
  };
}

function defaultOptions(harness, overrides = {}) {
  return {
    serviceClient: harness.serviceClient,
    requestRefundImpl: async () => ({
      status_code: "200",
      status_message: "Success",
    }),
    cancelTransactionImpl: async () => ({
      status_code: "200",
      status_message: "Success",
    }),
    ...overrides,
  };
}

async function expectManualRecovery({
  prepared = { ...DEFAULT_PREPARED, actionStatus: "submitted" },
  snapshot = DEFAULT_SNAPSHOT,
  recoveryClaimResult = DEFAULT_RECOVERY_CLAIM,
  expectedReason,
}) {
  const harness = createHarness({
    prepared,
    recoveryClaimResult,
  });
  let providerCalled = false;
  const result = await processLatePromotionPaymentAction(
    defaultInput({ verifiedStatus: snapshot }),
    defaultOptions(harness, {
      requestRefundImpl: async () => {
        providerCalled = true;
      },
      cancelTransactionImpl: async () => {
        providerCalled = true;
      },
    })
  );
  assert.equal(result.actionStatus, "manual_required");
  assert.equal(providerCalled, false);
  assert.equal(
    harness.calls.at(-1).arguments_.p_action_status,
    "manual_required"
  );
  assert.equal(
    harness.calls.at(-1).arguments_.p_failure_reason,
    expectedReason
  );
  assert.equal(
    harness.calls.at(-1).arguments_.p_lease_token,
    recoveryClaimResult.leaseToken
  );
}

test("menolak order ID yang tidak valid sebelum memanggil RPC", async () => {
  const harness = createHarness();
  await assert.rejects(
    processLatePromotionPaymentAction(
      defaultInput({ orderId: " " }),
      defaultOptions(harness)
    ),
    { code: "INVALID_LATE_PAYMENT_INPUT" }
  );
  assert.equal(harness.calls.length, 0);
});

test("menolak payment type dengan format tidak valid", async () => {
  const harness = createHarness();
  await assert.rejects(
    processLatePromotionPaymentAction(
      defaultInput({ paymentType: "GoPay!" }),
      defaultOptions(harness)
    ),
    { code: "INVALID_LATE_PAYMENT_INPUT" }
  );
  assert.equal(harness.calls.length, 0);
});

test("mewajibkan snapshot status provider yang sudah diverifikasi", async () => {
  const harness = createHarness();
  await assert.rejects(
    processLatePromotionPaymentAction(
      defaultInput({ verifiedStatus: null }),
      defaultOptions(harness)
    ),
    { code: "VERIFIED_PROVIDER_STATUS_REQUIRED" }
  );
  assert.equal(harness.calls.length, 0);
});

test("menolak identitas transaksi dalam snapshot yang berbeda", async () => {
  const harness = createHarness();
  await assert.rejects(
    processLatePromotionPaymentAction(
      defaultInput({
        verifiedStatus: {
          ...DEFAULT_SNAPSHOT,
          transactionId: "another-transaction",
        },
      }),
      defaultOptions(harness)
    ),
    { code: "INVALID_VERIFIED_PROVIDER_STATUS" }
  );
  assert.equal(harness.calls.length, 0);
});

test("membutuhkan service-role Supabase client", async () => {
  await assert.rejects(
    processLatePromotionPaymentAction(defaultInput(), {
      createServiceClientImpl: () => {
        throw new Error("Client unavailable");
      },
    }),
    {
      code: "DATABASE_CLIENT_UNAVAILABLE",
      retryable: true,
    }
  );
});

test("tidak mengirim provider request jika action none", async () => {
  const harness = createHarness({
    prepared: { action: "none", actionStatus: "not_required" },
  });
  let providerCalled = false;
  const result = await processLatePromotionPaymentAction(
    defaultInput(),
    defaultOptions(harness, {
      requestRefundImpl: async () => { providerCalled = true; },
    })
  );
  assert.equal(result.action, "none");
  assert.equal(providerCalled, false);
  assert.equal(harness.calls.length, 1);
});

test("tidak mengirim provider request untuk manual refund", async () => {
  const harness = createHarness({
    prepared: {
      ...DEFAULT_PREPARED,
      action: "manual_refund",
      actionStatus: "manual_required",
    },
  });
  let providerCalled = false;
  const result = await processLatePromotionPaymentAction(
    defaultInput(),
    defaultOptions(harness, {
      requestRefundImpl: async () => { providerCalled = true; },
    })
  );
  assert.equal(result.action, "manual_refund");
  assert.equal(result.actionStatus, "manual_required");
  assert.equal(providerCalled, false);
  assert.equal(harness.calls.length, 1);
});

test("mengajukan refund hanya setelah claim berhasil dan menggunakan refund key tetap", async () => {
  const harness = createHarness();
  const providerCalls = [];
  const result = await processLatePromotionPaymentAction(
    defaultInput(),
    defaultOptions(harness, {
      requestRefundImpl: async (transactionId, refundInput) => {
        providerCalls.push({ transactionId, refundInput, rpcCount: harness.calls.length });
        return { status_code: "200" };
      },
    })
  );

  assert.equal(providerCalls.length, 1);
  assert.equal(providerCalls[0].transactionId, TRANSACTION_ID);
  assert.equal(providerCalls[0].refundInput.refundKey, REFUND_KEY);
  assert.equal(providerCalls[0].rpcCount, 2);
  assert.deepEqual(
    harness.calls.map((call) => call.functionName),
    [
      "prepare_late_promotion_payment_action",
      "claim_late_promotion_payment_action",
      "complete_late_promotion_payment_action",
    ]
  );
  assert.equal(
    harness.calls[2].arguments_.p_action_status,
    "submitted"
  );
  assert.equal(harness.calls[2].arguments_.p_lease_token, LEASE_TOKEN);
  assert.equal(result.actionStatus, "submitted");
  assert.equal(result.providerRequestSubmitted, true);
});

test("mengajukan cancel hanya untuk capture credit card", async () => {
  const cancelPrepared = {
    ...DEFAULT_PREPARED,
    action: "cancel",
    actionStatus: "pending",
    refundKey: null,
    actionReference: "BNB-LATE-CANCEL-123",
  };
  const cancelClaim = {
    ...DEFAULT_CLAIM,
    action: "cancel",
    refundKey: null,
    actionReference: "BNB-LATE-CANCEL-123",
  };
  const harness = createHarness({
    prepared: cancelPrepared,
    claimResult: cancelClaim,
  });
  const providerCalls = [];
  const result = await processLatePromotionPaymentAction(
    defaultInput({
      paymentType: "credit_card",
      verifiedStatus: {
        ...DEFAULT_SNAPSHOT,
        transactionStatus: "capture",
        paymentType: "credit_card",
      },
    }),
    defaultOptions(harness, {
      cancelTransactionImpl: async (transactionId) => {
        providerCalls.push(transactionId);
        return { status_code: "200" };
      },
    })
  );
  assert.deepEqual(providerCalls, [TRANSACTION_ID]);
  assert.equal(result.action, "cancel");
  assert.equal(result.actionStatus, "submitted");
  assert.equal(harness.calls[2].arguments_.p_lease_token, LEASE_TOKEN);
});

test("tidak mengirim ulang jika claim pertama sudah dimiliki worker lain", async () => {
  const harness = createHarness({
    claimResult: {
      ...DEFAULT_CLAIM,
      claimed: false,
      duplicate: true,
      actionStatus: "processing",
    },
  });
  let providerCalled = false;
  await assert.rejects(
    processLatePromotionPaymentAction(
      defaultInput(),
      defaultOptions(harness, {
        requestRefundImpl: async () => { providerCalled = true; },
      })
    ),
    {
      code: "LATE_PAYMENT_ACTION_LEASE_BUSY",
      retryable: true,
    }
  );
  assert.equal(providerCalled, false);
  assert.equal(harness.calls.length, 2);
});

test("status refund pada action pending direkonsiliasi tanpa mengirim refund baru", async () => {
  const harness = createHarness();
  let providerCalled = false;
  const result = await processLatePromotionPaymentAction(
    defaultInput({
      verifiedStatus: {
        ...DEFAULT_SNAPSHOT,
        transactionStatus: "refund",
        refunds: [{
          refund_key: REFUND_KEY,
          refund_amount: "125000.00",
          bank_confirmed_at: "2026-12-15 16:30:00",
        }],
      },
    }),
    defaultOptions(harness, {
      requestRefundImpl: async () => { providerCalled = true; },
      completionResult: {
        updated: true,
        duplicate: false,
        actionStatus: "succeeded",
        refundStatus: "refunded",
      },
    })
  );
  assert.equal(providerCalled, false);
  assert.equal(result.refundConfirmed, true);
  assert.equal(result.actionStatus, "succeeded");
  assert.equal(harness.calls[1].functionName, "claim_late_promotion_payment_action");
  assert.equal(harness.calls[2].arguments_.p_refund_reference, REFUND_KEY);
  assert.equal(harness.calls[2].arguments_.p_action_status, "succeeded");
});

test("refund yang sudah diakui tetapi belum dikonfirmasi bank berstatus submitted", async () => {
  const harness = createHarness({
    prepared: { ...DEFAULT_PREPARED, actionStatus: "unknown" },
  });
  let providerCalled = false;
  const result = await processLatePromotionPaymentAction(
    defaultInput({
      verifiedStatus: {
        ...DEFAULT_SNAPSHOT,
        transactionStatus: "refund",
        refunds: [{ refund_key: REFUND_KEY, refund_amount: "125000.00" }],
      },
    }),
    defaultOptions(harness, {
      requestRefundImpl: async () => { providerCalled = true; },
    })
  );
  assert.equal(providerCalled, false);
  assert.equal(result.awaitingBankConfirmation, true);
  assert.equal(result.actionStatus, "submitted");
  assert.equal(harness.calls[2].arguments_.p_action_status, "submitted");
  assert.equal(harness.calls[2].arguments_.p_lease_token, LEASE_TOKEN);
});

test("recovery settlement tanpa refund key mencoba ulang memakai key yang sama", async () => {
  const harness = createHarness({
    prepared: { ...DEFAULT_PREPARED, actionStatus: "unknown" },
  });
  const calls = [];
  const result = await processLatePromotionPaymentAction(
    defaultInput(),
    defaultOptions(harness, {
      requestRefundImpl: async (transactionId, input) => {
        calls.push({ transactionId, input });
        return { status_code: "200" };
      },
    })
  );
  assert.equal(harness.calls[1].functionName, "claim_late_promotion_payment_recovery");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].transactionId, TRANSACTION_ID);
  assert.equal(calls[0].input.refundKey, REFUND_KEY);
  assert.equal(result.retry, true);
  assert.equal(result.actionStatus, "submitted");
  assert.equal(harness.calls[2].arguments_.p_lease_token, LEASE_TOKEN);
});

test("recovery full refund dengan bank confirmation menyelesaikan action", async () => {
  const harness = createHarness({
    prepared: { ...DEFAULT_PREPARED, actionStatus: "submitted" },
    completionResult: {
      updated: true,
      duplicate: false,
      actionStatus: "succeeded",
      refundStatus: "refunded",
    },
  });
  let providerCalled = false;
  const result = await processLatePromotionPaymentAction(
    defaultInput({
      verifiedStatus: {
        ...DEFAULT_SNAPSHOT,
        transactionStatus: "refund",
        refunds: [{
          refund_key: REFUND_KEY,
          refund_amount: "125000.00",
          bank_confirmed_at: "2026-12-15 16:30:00",
        }],
      },
    }),
    defaultOptions(harness, {
      requestRefundImpl: async () => { providerCalled = true; },
    })
  );
  assert.equal(providerCalled, false);
  assert.equal(result.refundConfirmed, true);
  assert.equal(harness.calls[2].arguments_.p_refund_reference, REFUND_KEY);
  assert.equal(harness.calls[2].arguments_.p_refunded_at, "2026-12-15T09:30:00.000Z");
  assert.equal(harness.calls[2].arguments_.p_action_status, "succeeded");
});

test("partial refund masuk manual review dan tidak mengirim request baru", async () => {
  await expectManualRecovery({
    snapshot: {
      ...DEFAULT_SNAPSHOT,
      transactionStatus: "partial_refund",
      refunds: [{ refund_key: REFUND_KEY, refund_amount: "50000.00" }],
    },
    expectedReason: "MIDTRANS_PARTIAL_REFUND_REQUIRES_MANUAL_REVIEW",
  });
});

test("refund status tanpa refund key yang cocok masuk manual review", async () => {
  await expectManualRecovery({
    snapshot: {
      ...DEFAULT_SNAPSHOT,
      transactionStatus: "refund",
      refunds: [{ refund_key: "OTHER-KEY", refund_amount: "125000.00" }],
    },
    expectedReason: "MIDTRANS_REFUND_STATUS_WITHOUT_MATCHING_REFUND_KEY",
  });
});

test("refund amount yang tidak sama dengan invoice masuk manual review", async () => {
  await expectManualRecovery({
    snapshot: {
      ...DEFAULT_SNAPSHOT,
      transactionStatus: "refund",
      refunds: [{
        refund_key: REFUND_KEY,
        refund_amount: "100000.00",
        bank_confirmed_at: "2026-12-15 16:30:00",
      }],
    },
    expectedReason: "REFUND_AMOUNT_DOES_NOT_MATCH_FULL_INVOICE_AMOUNT",
  });
});

test("recovery melewati batas tujuh hari masuk manual review", async () => {
  const oldFirstAttempt = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
  await expectManualRecovery({
    recoveryClaimResult: {
      ...DEFAULT_RECOVERY_CLAIM,
      firstAttemptedAt: oldFirstAttempt,
      refundRetryExpiresAt: new Date(
        new Date(oldFirstAttempt).getTime() + 7 * 24 * 60 * 60 * 1000
      ).toISOString(),
    },
    expectedReason: "MIDTRANS_REFUND_RETRY_WINDOW_EXPIRED",
  });
});

test("recovery tidak mengirim request jika lease masih dimiliki worker lain", async () => {
  const harness = createHarness({
    prepared: { ...DEFAULT_PREPARED, actionStatus: "processing" },
    recoveryClaimResult: {
      ...DEFAULT_RECOVERY_CLAIM,
      claimed: false,
      duplicate: true,
    },
  });
  let providerCalled = false;
  await assert.rejects(
    processLatePromotionPaymentAction(
      defaultInput(),
      defaultOptions(harness, {
        requestRefundImpl: async () => { providerCalled = true; },
      })
    ),
    {
      code: "LATE_PAYMENT_RECOVERY_LEASE_BUSY",
      retryable: true,
    }
  );
  assert.equal(providerCalled, false);
  assert.equal(harness.calls.length, 2);
});

test("recovery cancel pada capture mencoba ulang Cancel API", async () => {
  const cancelPrepared = {
    ...DEFAULT_PREPARED,
    action: "cancel",
    actionStatus: "unknown",
    paymentType: "credit_card",
    refundKey: null,
    actionReference: "BNB-LATE-CANCEL-123",
  };
  const cancelRecovery = {
    ...DEFAULT_RECOVERY_CLAIM,
    action: "cancel",
    refundKey: null,
    actionReference: "BNB-LATE-CANCEL-123",
  };
  const harness = createHarness({
    prepared: cancelPrepared,
    recoveryClaimResult: cancelRecovery,
  });
  const calls = [];
  const result = await processLatePromotionPaymentAction(
    defaultInput({
      paymentType: "credit_card",
      verifiedStatus: {
        ...DEFAULT_SNAPSHOT,
        paymentType: "credit_card",
        transactionStatus: "capture",
      },
    }),
    defaultOptions(harness, {
      cancelTransactionImpl: async (transactionId) => {
        calls.push(transactionId);
        return { status_code: "200" };
      },
    })
  );
  assert.deepEqual(calls, [TRANSACTION_ID]);
  assert.equal(result.retry, true);
  assert.equal(result.action, "cancel");
  assert.equal(result.actionStatus, "submitted");
});

test("recovery cancel setelah berubah menjadi settlement memerlukan penanganan manual", async () => {
  const cancelPrepared = {
    ...DEFAULT_PREPARED,
    action: "cancel",
    actionStatus: "processing",
    paymentType: "credit_card",
    refundKey: null,
    actionReference: "BNB-LATE-CANCEL-123",
  };
  const cancelRecovery = {
    ...DEFAULT_RECOVERY_CLAIM,
    action: "cancel",
    refundKey: null,
    actionReference: "BNB-LATE-CANCEL-123",
  };
  const harness = createHarness({
    prepared: cancelPrepared,
    recoveryClaimResult: cancelRecovery,
  });
  let cancelCalled = false;
  const result = await processLatePromotionPaymentAction(
    defaultInput({
      paymentType: "credit_card",
      verifiedStatus: {
        ...DEFAULT_SNAPSHOT,
        paymentType: "credit_card",
        transactionStatus: "settlement",
      },
    }),
    defaultOptions(harness, {
      cancelTransactionImpl: async () => { cancelCalled = true; },
    })
  );
  assert.equal(cancelCalled, false);
  assert.equal(result.actionStatus, "manual_required");
  assert.equal(
    harness.calls.at(-1).arguments_.p_failure_reason,
    "CANCEL_NO_LONGER_ELIGIBLE_AFTER_SETTLEMENT"
  );
  assert.equal(
    harness.calls.at(-1).arguments_.p_lease_token,
    cancelRecovery.leaseToken
  );
});

test("recovery cancel yang sudah dikonfirmasi Midtrans menyinkronkan invoice dan menyelesaikan action", async () => {
  const cancelPrepared = {
    ...DEFAULT_PREPARED,
    action: "cancel",
    actionStatus: "unknown",
    paymentType: "credit_card",
    refundKey: null,
    actionReference: "BNB-LATE-CANCEL-123",
  };
  const cancelRecovery = {
    ...DEFAULT_RECOVERY_CLAIM,
    action: "cancel",
    refundKey: null,
    actionReference: "BNB-LATE-CANCEL-123",
  };
  const harness = createHarness({
    prepared: cancelPrepared,
    recoveryClaimResult: cancelRecovery,
  });
  const result = await processLatePromotionPaymentAction(
    defaultInput({
      paymentType: "credit_card",
      verifiedStatus: {
        ...DEFAULT_SNAPSHOT,
        paymentType: "credit_card",
        transactionStatus: "cancel",
        grossAmount: "125000.00",
        currency: "IDR",
        paidAt: null,
        providerEventAt: "2026-12-15T09:05:00.000Z",
      },
    }),
    defaultOptions(harness, {
      cancelTransactionImpl: async () => {
        assert.fail("Cancel API must not run after Get Status confirms cancellation");
      },
    })
  );

  assert.equal(result.action, "cancel");
  assert.equal(result.actionStatus, "succeeded");
  assert.equal(result.cancelConfirmed, true);
  assert.deepEqual(
    harness.calls.map((call) => call.functionName),
    [
      "prepare_late_promotion_payment_action",
      "claim_late_promotion_payment_recovery",
      "process_midtrans_payment_notification",
      "complete_late_promotion_payment_action",
    ]
  );
  assert.equal(harness.calls[2].arguments_.p_transaction_status, "cancel");
  assert.equal(harness.calls[2].arguments_.p_gross_amount, "125000.00");
  assert.equal(harness.calls[3].arguments_.p_action_status, "succeeded");
  assert.equal(harness.calls[3].arguments_.p_lease_token, null);
});

test("recovery cancel status yang gagal disinkronkan masuk manual review", async () => {
  const cancelPrepared = {
    ...DEFAULT_PREPARED,
    action: "cancel",
    actionStatus: "unknown",
    paymentType: "credit_card",
    refundKey: null,
    actionReference: "BNB-LATE-CANCEL-123",
  };
  const cancelRecovery = {
    ...DEFAULT_RECOVERY_CLAIM,
    action: "cancel",
    refundKey: null,
    actionReference: "BNB-LATE-CANCEL-123",
  };
  const harness = createHarness({
    prepared: cancelPrepared,
    recoveryClaimResult: cancelRecovery,
    paymentNotificationResult: {
      paymentStatus: "paid",
      providerTransactionStatus: "capture",
    },
  });
  const result = await processLatePromotionPaymentAction(
    defaultInput({
      paymentType: "credit_card",
      verifiedStatus: {
        ...DEFAULT_SNAPSHOT,
        paymentType: "credit_card",
        transactionStatus: "cancel",
        grossAmount: "125000.00",
        currency: "IDR",
        paidAt: null,
        providerEventAt: null,
      },
    }),
    defaultOptions(harness)
  );

  assert.equal(result.actionStatus, "manual_required");
  assert.equal(
    harness.calls.at(-1).arguments_.p_failure_reason,
    "MIDTRANS_CANCEL_STATUS_COULD_NOT_BE_SYNCHRONIZED"
  );
  assert.equal(
    harness.calls.at(-1).arguments_.p_lease_token,
    cancelRecovery.leaseToken
  );
});

test("hasil provider tidak diketahui dicatat dengan lease token", async () => {
  const harness = createHarness();
  const error = new Error("Network timeout");
  error.code = "MIDTRANS_ACTION_OUTCOME_UNKNOWN";
  error.outcomeUnknown = true;

  await assert.rejects(
    processLatePromotionPaymentAction(
      defaultInput(),
      defaultOptions(harness, {
        requestRefundImpl: async () => { throw error; },
      })
    ),
    {
      code: "LATE_PAYMENT_ACTION_OUTCOME_UNKNOWN",
      retryable: true,
    }
  );

  const completionCall = harness.calls.at(-1);
  assert.equal(completionCall.functionName, "complete_late_promotion_payment_action");
  assert.equal(completionCall.arguments_.p_action_status, "unknown");
  assert.equal(completionCall.arguments_.p_lease_token, LEASE_TOKEN);
});

test("provider rejection yang pasti dicatat sebagai failed", async () => {
  const harness = createHarness();
  const error = new Error("Refund rejected");
  error.code = "MIDTRANS_REFUND_REJECTED";
  error.outcomeUnknown = false;

  const result = await processLatePromotionPaymentAction(
    defaultInput(),
    defaultOptions(harness, {
      requestRefundImpl: async () => { throw error; },
    })
  );

  assert.equal(result.actionStatus, "failed");
  assert.equal(result.failureReason, "MIDTRANS_REFUND_REJECTED");
  assert.equal(harness.calls.at(-1).arguments_.p_action_status, "failed");
  assert.equal(harness.calls.at(-1).arguments_.p_lease_token, LEASE_TOKEN);
});

test("meneruskan error ketika RPC persiapan gagal", async () => {
  const harness = createHarness({
    rpcErrors: {
      prepare_late_promotion_payment_action: new Error("Database unavailable"),
    },
  });
  await assert.rejects(
    processLatePromotionPaymentAction(
      defaultInput(),
      defaultOptions(harness)
    ),
    {
      code: "LATE_PAYMENT_DATABASE_ERROR",
      retryable: true,
    }
  );
  assert.equal(harness.calls.length, 1);
});

test("tidak menghubungi provider jika RPC claim gagal", async () => {
  const harness = createHarness({
    rpcErrors: {
      claim_late_promotion_payment_action: new Error("Database unavailable"),
    },
  });
  let providerCalled = false;
  await assert.rejects(
    processLatePromotionPaymentAction(
      defaultInput(),
      defaultOptions(harness, {
        requestRefundImpl: async () => { providerCalled = true; },
      })
    ),
    {
      code: "LATE_PAYMENT_DATABASE_ERROR",
      retryable: true,
    }
  );
  assert.equal(providerCalled, false);
  assert.equal(harness.calls.length, 2);
});

test("meneruskan error jika pencatatan hasil provider gagal", async () => {
  const harness = createHarness({
    rpcErrors: {
      complete_late_promotion_payment_action: new Error("Database unavailable"),
    },
  });
  let providerCalled = false;
  await assert.rejects(
    processLatePromotionPaymentAction(
      defaultInput(),
      defaultOptions(harness, {
        requestRefundImpl: async () => {
          providerCalled = true;
          return { status_code: "200" };
        },
      })
    ),
    {
      code: "LATE_PAYMENT_DATABASE_ERROR",
      retryable: true,
    }
  );
  assert.equal(providerCalled, true);
  assert.equal(harness.calls.length, 3);
});
