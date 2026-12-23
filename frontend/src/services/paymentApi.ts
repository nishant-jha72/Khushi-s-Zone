import { apiFetch } from "./api";

export type PaymentStatusType =
  | "CREATED"
  | "PENDING"
  | "AUTHORIZED"
  | "CAPTURED"
  | "FAILED"
  | "REFUNDED"
  | "PARTIALLY_REFUNDED";

export interface PaymentRecord {
  id: number;
  orderId: number;
  userId: number | null;
  provider: string;
  razorpayOrderId: string | null;
  razorpayPaymentId: string | null;
  amount: number;
  amountPaise: number;
  currency: string;
  paymentMethod: string | null;
  paymentStatus: PaymentStatusType;
  failureReason: string | null;
  failureCode: string | null;
  refundedAmountPaise: number;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentCustomerInfo {
  name: string;
  email: string;
  contact: string;
}

export interface PaymentConfigResponse {
  success: boolean;
  enabled: boolean;
  keyId: string | null;
  currency: string;
}

export interface CreateRazorpayOrderRequest {
  addressId: number;
  promoCode?: string;
  customerNotes?: string;
}

export interface CreateRazorpayOrderResponse {
  success: boolean;
  internalOrderId: number;
  orderNumber: string;
  razorpayOrderId: string;
  razorpayKeyId: string;
  amount: number; // paise
  amountPaise: number;
  amountRupees: number;
  subtotal: number;
  discountAmount: number;
  promoCode: string | null;
  currency: string;
  reused?: boolean;
  customer: PaymentCustomerInfo;
}

export interface VerifyPaymentRequest {
  internalOrderId: number;
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

export interface VerifyPaymentResponse {
  success: boolean;
  verified: boolean;
  alreadyVerified?: boolean;
  pendingCapture?: boolean;
  orderId: number;
  orderNumber: string;
  orderStatus: string;
  paymentStatus: PaymentStatusType;
  payment: PaymentRecord;
  message: string;
}

export interface PaymentStatusResponse {
  success: boolean;
  orderId: number;
  orderNumber: string;
  orderStatus: string;
  paymentMethod: string;
  paymentStatus: PaymentStatusType;
  totalAmount: number;
  totalAmountPaise: number;
  currency: string;
  canRetry: boolean;
  latestPayment: PaymentRecord | null;
  payments: PaymentRecord[];
}

export interface RetryPaymentResponse {
  success: boolean;
  alreadyPaid: boolean;
  reused?: boolean;
  internalOrderId: number;
  orderNumber: string;
  razorpayOrderId?: string;
  razorpayKeyId?: string;
  amount?: number;
  amountPaise?: number;
  amountRupees?: number;
  currency?: string;
  paymentStatus?: PaymentStatusType;
  orderStatus?: string;
  message?: string;
  customer?: PaymentCustomerInfo;
}

export interface RecordPaymentFailureRequest {
  internalOrderId: number;
  razorpay_order_id?: string | null;
  razorpay_payment_id?: string | null;
  reason?: string;
  code?: string;
}

export async function getPaymentConfigApi(): Promise<PaymentConfigResponse> {
  return apiFetch("/payments/config");
}

export async function createRazorpayOrderApi(
  payload: CreateRazorpayOrderRequest
): Promise<CreateRazorpayOrderResponse> {
  return apiFetch("/payments/create-order", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function verifyRazorpayPaymentApi(
  payload: VerifyPaymentRequest
): Promise<VerifyPaymentResponse> {
  return apiFetch("/payments/verify", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function getPaymentStatusApi(
  orderId: string | number,
  reconcile: boolean = true
): Promise<PaymentStatusResponse> {
  return apiFetch(
    `/payments/status/${encodeURIComponent(String(orderId))}?reconcile=${reconcile}`
  );
}

export async function retryRazorpayPaymentApi(
  orderId: string | number
): Promise<RetryPaymentResponse> {
  return apiFetch(`/payments/retry/${encodeURIComponent(String(orderId))}`, {
    method: "POST",
  });
}

export async function recordPaymentFailureApi(
  payload: RecordPaymentFailureRequest
): Promise<{
  success: boolean;
  updated: boolean;
  orderId: number;
  orderNumber: string;
  paymentStatus: PaymentStatusType;
  orderStatus: string;
}> {
  return apiFetch("/payments/failure", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * Shared badge style & label helper for payment statuses across Customer and Admin UIs.
 */
export function getPaymentStatusMeta(rawStatus?: string): {
  label: string;
  normalized: PaymentStatusType;
  badgeClass: string;
} {
  const upper = String(rawStatus || "PENDING").trim().toUpperCase();
  if (upper === "PAID" || upper === "SUCCEEDED" || upper === "CAPTURED") {
    return {
      label: "Paid",
      normalized: "CAPTURED",
      badgeClass: "bg-emerald-50 text-emerald-800 border border-emerald-200",
    };
  }
  if (upper === "AUTHORIZED") {
    return {
      label: "Authorized",
      normalized: "AUTHORIZED",
      badgeClass: "bg-blue-50 text-blue-800 border border-blue-200",
    };
  }
  if (upper === "FAILED") {
    return {
      label: "Failed",
      normalized: "FAILED",
      badgeClass: "bg-red-50 text-red-700 border border-red-200",
    };
  }
  if (upper === "REFUNDED") {
    return {
      label: "Refunded",
      normalized: "REFUNDED",
      badgeClass: "bg-purple-50 text-purple-800 border border-purple-200",
    };
  }
  if (upper === "PARTIALLY_REFUNDED") {
    return {
      label: "Partially Refunded",
      normalized: "PARTIALLY_REFUNDED",
      badgeClass: "bg-violet-50 text-violet-800 border border-violet-200",
    };
  }
  if (upper === "CREATED") {
    return {
      label: "Initiated",
      normalized: "CREATED",
      badgeClass: "bg-slate-100 text-slate-700 border border-slate-200",
    };
  }
  return {
    label: "Pending",
    normalized: "PENDING",
    badgeClass: "bg-amber-50 text-amber-800 border border-amber-200",
  };
}
