# P3 – Midtrans Payment Gateway Decision and Feasibility (Sprint 1)

**Project:** Bite N Byte Food Aggregator
**Provider selected:** Midtrans
**Integration approach under consideration:** Midtrans Snap
**Research date:** 12 December 2026
**Status:** Provider decision recorded; sandbox execution and merchant onboarding remain pending.

## 1. Decision

Midtrans is selected as Bite N Byte's payment gateway for the planned promotion-package invoice workflow.

The initial integration direction is to use **Midtrans Snap** for hosted checkout, subject to confirmation of the merchant account's enabled payment channels and team agreement on the final checkout experience.

This is a decision for the project's implementation direction. It does not mean a merchant account has been onboarded, production credentials have been issued, or an end-to-end transaction has been tested.

## 2. Sprint 1 scope and implementation boundary

Sprint 1 covers provider feasibility and documenting the chosen provider. It does not include implementing production payment processing.

The following remain future implementation work:

- Create a local invoice before requesting payment from Midtrans.
- Request a Snap transaction from a trusted server-side route.
- Store the Midtrans `order_id`, transaction reference, amount, currency, expiry, and payment status against the local invoice.
- Redirect/open the Snap checkout URL or use the Snap frontend integration agreed by the team.
- Receive and verify Midtrans HTTP(S) notifications on a public server endpoint.
- Update invoice and promotion status idempotently from verified provider status.
- Handle expiry, cancellation, refund requests, and refund outcomes.

Do not put the Midtrans Server Key in browser code, public environment variables, source control, or client-submitted requests. Credentials must be stored only in the server environment/secrets. The browser must never be trusted to declare an invoice paid.

## 3. Why Midtrans fits the current use case

Bite N Byte's planned payment use case is domestic Indonesian Rupiah payment for UMKM promotion packages. Midtrans documents Indonesian payment options including bank transfer/virtual account, e-wallet, cards, over-the-counter payment, and cardless credit. It also supports integrating only selected payment methods rather than enabling every channel.

Snap is the preferred initial checkout direction because it provides a hosted payment experience and can reduce the amount of payment UI that Bite N Byte must build and maintain.

Official references:

- [Midtrans supported payment methods](https://docs.midtrans.com/docs/apa-saja-metode-pembayaran-yang-disediakan-oleh-midtrans)
- [Midtrans Snap documentation](https://docs.midtrans.com/docs/snap)

## 4. Sandbox feasibility

Midtrans provides a Sandbox environment for development and testing. Midtrans states that Sandbox transactions are not real payments, do not require real funds, and use a web-based simulator to emulate payment-provider or bank responses. The Sandbox is documented as free to use and is created during signup.

The simulator documentation covers scenarios for payment methods such as cards, virtual accounts/bank transfer, and convenience stores. Some app-deeplink experiences (for example, opening a real e-wallet app) are simulated through a web simulator in Sandbox; real app deeplink behavior must not be assumed from Sandbox testing.

**Assessment:** Midtrans Sandbox is suitable for end-to-end development testing once the merchant account is available, the required channel is active in Sandbox, and a publicly reachable notification URL has been configured.

Official reference:

- [Testing Payment on Sandbox](https://docs.midtrans.com/docs/testing-payment-on-sandbox)

## 5. Payment flow and webhook verification

### Recommended high-level flow

1. The authenticated user selects a promotion package.
2. The backend calculates the payable amount from the trusted promotion-package record. Never accept the amount or package price as authoritative from the browser.
3. The backend creates a local invoice with a unique merchant-generated `order_id`, expected amount, `currency = IDR`, and canonical local `expires_at`.
4. The backend requests a Snap transaction from Midtrans using its server credential and the local invoice reference.
5. The backend stores the Snap token/checkout URL and returns only the required checkout information to the client.
6. The customer completes or abandons payment through Snap.
7. Midtrans sends an HTTP(S) POST notification to Bite N Byte when payment is completed or the transaction status changes.
8. Bite N Byte verifies the notification, checks invoice identity/amount/currency, and performs an idempotent state transition.
9. If notification delivery is delayed or uncertain, the backend can query Midtrans transaction status as a reconciliation step.

### Notification authenticity

Midtrans documents the following signature calculation:

```text
SHA512(order_id + status_code + gross_amount + ServerKey)
```

The backend must calculate the hash using the secret Server Key and compare it safely with the notification's `signature_key`. An alternative authenticity check documented by Midtrans is to query the GET Status API directly.

The notification endpoint must be reachable by Midtrans. HTTPS is highly recommended. For local development, a public HTTPS tunnel can be used to expose the local callback endpoint during Sandbox testing.

### Conditions for considering a transaction successful

Midtrans recommends using `transaction_status` as the accurate transaction status. Consider payment successful when:

- `transaction_status` is `settlement`; or
- `transaction_status` is `capture` for a card transaction; and
- when `fraud_status` is present, its value is `accept`.

Not every payment method returns `fraud_status`; absence of that field is not by itself a failure. The backend must also verify that `order_id`, `gross_amount`, and `currency` match the local invoice before activating a promotion.

### Idempotency and safe processing

Midtrans notes that duplicate notifications can occur in rare cases. Bite N Byte must therefore:

- Treat the local invoice/order reference as a unique business key.
- Store the provider transaction identifier and the status event information needed for audit/reconciliation.
- Apply state transitions atomically and idempotently.
- Avoid activating a promotion more than once when the same notification is delivered repeatedly.
- Never let an unverified notification or frontend redirect set an invoice to `paid`.
- Avoid logging Server Key values or unnecessary payment data.

Official reference:

- [HTTP(S) Notification / Webhooks](https://docs.midtrans.com/docs/https-notification-webhooks)

## 6. Invoice deadline and transaction expiry

Bite N Byte should own a canonical invoice deadline in its database, for example `payment_invoices.expires_at`, stored as a UTC timestamp. This is the application's deadline and must be enforced by the backend.

Midtrans Snap supports custom transaction expiry with the `expiry` object, using:

- `start_time`: explicit transaction-expiry start timestamp;
- `duration`: the expiry duration; and
- `unit`: day, hour, or minute.

Set `start_time` explicitly so asynchronous payment methods do not unexpectedly begin the expiry countdown only after the customer selects/confirms a payment method. Snap page expiry and individual payment-method transaction expiry are separate concepts; expiry of the checkout page must not be assumed to invalidate an already-issued payment instruction.

The local backend must still enforce `payment_invoices.expires_at`. Before marking an invoice expired, reconcile the latest Midtrans status to reduce the risk of racing a successful payment notification. Define a manual-review/refund policy for payments that arrive after the local deadline.

Official reference:

- [Snap Advanced Feature – Custom Transaction Expiry](https://docs.midtrans.com/docs/snap-advanced-feature)

## 7. Refund feasibility and business implications

The Midtrans Refund Transactions API documents refund requests for transactions in `Settlement` status. For transactions still in `Pending`, `Authorize`, or `Capture`, Midtrans directs merchants to use the Cancel API instead of the Refund API.

The current API reference lists these supported payment types for Refund Transactions:

- `credit_card`
- `gopay`
- `shopeepay`
- `dana`
- `ovo`
- `qris`
- `kredivo`
- `akulaku`

The general Midtrans refund help article describes refund support at a broader category level (credit card, e-wallet, QRIS, ShopeePay, and Akulaku) and states that unsupported methods must be refunded by the merchant outside the provider flow. Therefore, Bite N Byte must confirm exact refund eligibility for each enabled payment channel and the merchant account before promising automatic refunds.

The Refund API uses a merchant-provided `refund_key` as a unique identifier. Reuse the same key when retrying the same refund request; generate a new key only for a genuinely new refund request. Refund handling must remain asynchronous and idempotent, and the local invoice/refund record should not be marked fully refunded merely because a request was submitted.

**Implication for Bite N Byte:** A manual refund workflow may be necessary for payment channels not supported by Midtrans's refund API. The admin refund policy should distinguish `refund_requested`, `refund_pending`, `refunded`, `refund_failed`, and manual-refund handling as appropriate to the agreed schema/workflow.

Official references:

- [How can I refund transaction?](https://docs.midtrans.com/docs/how-can-i-refund-transaction)
- [Refund Transactions API](https://docs.midtrans.com/reference/refund-transaction)

## 8. Published pricing examples

The Midtrans Indonesia pricing page currently publishes the following examples for payment acceptance:

| Payment method | Published fee example |
|---|---:|
| Bank transfer / virtual account | Rp4.000 per successful transaction |
| GoPay | 2% |
| QRIS | 0,7% |
| ShopeePay | 2% |
| DANA | 1,5% |
| OVO | 1,5% |
| Credit card | 2,9% + Rp2.000 |
| Indomaret / Alfamart group | Rp5.000 |
| Akulaku PayLater | 1,7% |
| Kredivo | 2% |

These are public pricing-page examples, not a binding quote for Bite N Byte. Rates can differ by merchant/business category, channel, tax treatment, agreement, and account status. Reconfirm the applicable rate with Midtrans during merchant onboarding before using it in business calculations or customer-facing disclosures.

Official reference:

- [Midtrans Indonesia pricing](https://midtrans.com/id/biaya)

## 9. Decisions and open items

### Decisions recorded

- [x] Midtrans is the selected payment gateway for the Bite N Byte implementation direction.
- [x] Midtrans Sandbox is the target environment for development and end-to-end testing.
- [x] Midtrans Snap is the preferred initial checkout approach, subject to team confirmation of the frontend checkout experience.
- [x] Server-side notification verification and idempotent invoice updates are mandatory design requirements.

### Still to be confirmed

- [ ] Merchant onboarding eligibility and required business documents.
- [ ] Sandbox account access and server/client key availability.
- [ ] Exact payment channels to enable for the first release.
- [ ] Actual fee schedule for Bite N Byte's merchant category.
- [ ] Exact refund eligibility and refund window for the enabled channels.
- [ ] Public HTTPS callback URL for Sandbox testing.
- [ ] Invoice expiry duration and policy for late payment.
- [ ] Admin workflow for unsupported/manual refunds.
- [ ] Final agreement between P1, P2, and P3 on frontend checkout handoff and API contract.

## 10. Sandbox test checklist (future payment implementation sprint)

- [ ] Create a Sandbox merchant account and store Sandbox credentials only in server secrets.
- [ ] Create a test invoice with a server-generated unique `order_id` and expected amount.
- [ ] Request a Snap transaction and open the returned checkout flow.
- [ ] Test successful, pending, denied/failed, cancelled, and expired scenarios where available in the simulator.
- [ ] Configure a public HTTPS notification URL.
- [ ] Test a valid notification signature and reject an invalid signature.
- [ ] Test status-query reconciliation.
- [ ] Test duplicate notification handling and confirm promotion activation occurs only once.
- [ ] Test amount/order mismatch handling.
- [ ] Test a payment arriving close to or after the local invoice deadline.
- [ ] Test refund/cancel handling for each enabled payment channel where Sandbox supports it.
- [ ] Keep Production credentials and live payment activation out of Sprint 1.

---

**Final status:** Midtrans has been selected as Bite N Byte's target payment gateway. Feasibility has been documented from Midtrans's official materials. Merchant onboarding, Sandbox transaction execution, webhook testing, and payment implementation remain pending future sprint work.
