
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

import {
  verifyMidtransNotificationSignature,
  MidtransSignatureError,
} from "../lib/server/payment/midtrans-signature.js";

const CURRENT_SECRET = "current-signature-secret-test";
const PREVIOUS_SECRET = "previous-signature-secret-test";

const ENV = {
  MIDTRANS_SIGNATURE_SECRET_KEY: CURRENT_SECRET,
};

function createNotification(overrides = {}) {
  return {
    order_id: "BNB-PROMO-11111111-1111-4111-8111-111111111111",
    status_code: "200",
    gross_amount: "125000.00",
    transaction_id: "transaction-123",
    transaction_status: "settlement",
    merchant_id: "G123456789",
    currency: "IDR",
    signature_key: "",
    ...overrides,
  };
}

function createSignature(notification, secret) {
  return createHash("sha512")
    .update(
      notification.order_id +
      notification.status_code +
      notification.gross_amount +
      secret,
      "utf8"
    )
    .digest("hex");
}

function signNotification(
  notification,
  secret = CURRENT_SECRET
) {
  return {
    ...notification,
    signature_key: createSignature(
      notification,
      secret
    ),
  };
}

test("menerima signature valid menggunakan Signature Secret Key aktif", () => {
  const notification = signNotification(
    createNotification()
  );

  assert.equal(
    verifyMidtransNotificationSignature(
      notification,
      { env: ENV }
    ),
    true
  );
});

test("menerima signature valid menggunakan previous key selama rotasi", () => {
  const notification = signNotification(
    createNotification(),
    PREVIOUS_SECRET
  );

  assert.equal(
    verifyMidtransNotificationSignature(
      notification,
      {
        env: {
          MIDTRANS_SIGNATURE_SECRET_KEY: CURRENT_SECRET,
          MIDTRANS_PREVIOUS_SIGNATURE_SECRET_KEY:
            PREVIOUS_SECRET,
        },
      }
    ),
    true
  );
});

test("menolak signature yang dibuat dengan secret berbeda", () => {
  const notification = signNotification(
    createNotification(),
    "unrecognized-secret"
  );

  assert.equal(
    verifyMidtransNotificationSignature(
      notification,
      { env: ENV }
    ),
    false
  );
});

test("menolak signature jika order ID telah diubah", () => {
  const notification = signNotification(
    createNotification()
  );

  const tampered = {
    ...notification,
    order_id: "BNB-PROMO-99999999",
  };

  assert.equal(
    verifyMidtransNotificationSignature(
      tampered,
      { env: ENV }
    ),
    false
  );
});

test("menolak signature jika status code telah diubah", () => {
  const notification = signNotification(
    createNotification()
  );

  const tampered = {
    ...notification,
    status_code: "201",
  };

  assert.equal(
    verifyMidtransNotificationSignature(
      tampered,
      { env: ENV }
    ),
    false
  );
});

test("menolak signature jika gross amount telah diubah", () => {
  const notification = signNotification(
    createNotification()
  );

  const tampered = {
    ...notification,
    gross_amount: "125001.00",
  };

  assert.equal(
    verifyMidtransNotificationSignature(
      tampered,
      { env: ENV }
    ),
    false
  );
});

test("mempertahankan format string asli gross amount ketika menghitung signature", () => {
  const notification = signNotification(
    createNotification({
      gross_amount: "125000.00",
    })
  );

  const modified = {
    ...notification,
    gross_amount: "125000",
  };

  assert.equal(
    verifyMidtransNotificationSignature(
      modified,
      { env: ENV }
    ),
    false
  );
});

test("tidak mengubah nilai payload dengan trim sebelum menghitung signature", () => {
  const notification = signNotification(
    createNotification({
      order_id: " BNB-PROMO-11111111 ",
    })
  );

  assert.equal(
    verifyMidtransNotificationSignature(
      notification,
      { env: ENV }
    ),
    true
  );
});

test("menolak signature dengan format bukan hexadecimal SHA-512", () => {
  const notification = createNotification({
    signature_key: "invalid-signature",
  });

  assert.equal(
    verifyMidtransNotificationSignature(
      notification,
      { env: ENV }
    ),
    false
  );
});

test("menolak signature dengan panjang yang tidak sesuai", () => {
  const notification = createNotification({
    signature_key: "a".repeat(127),
  });

  assert.equal(
    verifyMidtransNotificationSignature(
      notification,
      { env: ENV }
    ),
    false
  );
});

test("menolak payload notifikasi yang bukan object", () => {
  for (const notification of [
    null,
    undefined,
    [],
    "notification",
    123,
  ]) {
    assert.throws(
      () =>
        verifyMidtransNotificationSignature(
          notification,
          { env: ENV }
        ),
      (error) => {
        assert.ok(error instanceof MidtransSignatureError);
        assert.equal(
          error.code,
          "INVALID_NOTIFICATION_SIGNATURE_INPUT"
        );
        return true;
      }
    );
  }
});

test("menolak payload tanpa order ID", () => {
  const notification = createNotification({
    order_id: "",
  });

  assert.throws(
    () =>
      verifyMidtransNotificationSignature(
        notification,
        { env: ENV }
      ),
    (error) =>
      error.code === "INVALID_NOTIFICATION_SIGNATURE_INPUT"
  );
});

test("menolak payload jika gross amount bukan string", () => {
  const notification = createNotification({
    gross_amount: 125000,
  });

  assert.throws(
    () =>
      verifyMidtransNotificationSignature(
        notification,
        { env: ENV }
      ),
    (error) =>
      error.code === "INVALID_NOTIFICATION_SIGNATURE_INPUT"
  );
});

test("menolak payload tanpa status code", () => {
  const notification = createNotification({
    status_code: "",
  });

  assert.throws(
    () =>
      verifyMidtransNotificationSignature(
        notification,
        { env: ENV }
      ),
    (error) =>
      error.code === "INVALID_NOTIFICATION_SIGNATURE_INPUT"
  );
});

test("menghasilkan configuration error jika Signature Secret Key aktif tidak tersedia", () => {
  const notification = signNotification(
    createNotification()
  );

  assert.throws(
    () =>
      verifyMidtransNotificationSignature(
        notification,
        {
          env: {
            MIDTRANS_SERVER_KEY: "server-key-test",
          },
        }
      ),
    (error) => {
      assert.ok(error instanceof MidtransSignatureError);
      assert.equal(
        error.code,
        "MIDTRANS_SIGNATURE_CONFIG_ERROR"
      );
      assert.equal(error.status, 500);
      return true;
    }
  );
});

test("menolak previous key dengan tipe data yang tidak valid", () => {
  const notification = signNotification(
    createNotification()
  );

  assert.throws(
    () =>
      verifyMidtransNotificationSignature(
        notification,
        {
          env: {
            MIDTRANS_SIGNATURE_SECRET_KEY: CURRENT_SECRET,
            MIDTRANS_PREVIOUS_SIGNATURE_SECRET_KEY: 12345,
          },
        }
      ),
    (error) =>
      error.code === "MIDTRANS_SIGNATURE_CONFIG_ERROR"
  );
});

test("tetap menerima current key jika previous key tidak dikonfigurasi", () => {
  const notification = signNotification(
    createNotification()
  );

  assert.equal(
    verifyMidtransNotificationSignature(
      notification,
      {
        env: {
          MIDTRANS_SIGNATURE_SECRET_KEY: CURRENT_SECRET,
        },
      }
    ),
    true
  );
});
