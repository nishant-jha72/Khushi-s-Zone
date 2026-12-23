export interface RazorpaySuccessResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

export interface RazorpayFailedResponse {
  error: {
    code?: string;
    description?: string;
    source?: string;
    step?: string;
    reason?: string;
    metadata?: {
      order_id?: string;
      payment_id?: string;
    };
  };
}

export interface RazorpayCheckoutOptions {
  key: string;
  amount: number; // in paise
  currency: string;
  name: string;
  description?: string;
  image?: string;
  order_id: string;
  prefill?: {
    name?: string;
    email?: string;
    contact?: string;
  };
  notes?: Record<string, string>;
  theme?: {
    color?: string;
  };
  modal?: {
    ondismiss?: () => void;
    escape?: boolean;
    confirm_close?: boolean;
    backdropclose?: boolean;
  };
  handler: (response: RazorpaySuccessResponse) => void;
}

interface RazorpayInstance {
  open: () => void;
  close: () => void;
  on: (
    event: "payment.failed",
    callback: (response: RazorpayFailedResponse) => void
  ) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayCheckoutOptions) => RazorpayInstance;
  }
}

const RAZORPAY_SCRIPT_URL = "https://checkout.razorpay.com/v1/checkout.js";
let scriptLoadPromise: Promise<boolean> | null = null;

/**
 * Dynamically loads the official Razorpay Checkout.js script once.
 * Returns true if window.Razorpay is ready to use.
 */
export function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === "undefined") {
    return Promise.resolve(false);
  }

  if (window.Razorpay) {
    return Promise.resolve(true);
  }

  if (scriptLoadPromise) {
    return scriptLoadPromise;
  }

  scriptLoadPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${RAZORPAY_SCRIPT_URL}"]`
    );

    if (existing) {
      existing.addEventListener("load", () => resolve(Boolean(window.Razorpay)), {
        once: true,
      });
      existing.addEventListener(
        "error",
        () => {
          scriptLoadPromise = null;
          resolve(false);
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement("script");
    script.src = RAZORPAY_SCRIPT_URL;
    script.async = true;
    script.crossOrigin = "anonymous";

    script.onload = () => {
      resolve(Boolean(window.Razorpay));
    };

    script.onerror = () => {
      scriptLoadPromise = null;
      resolve(false);
    };

    document.body.appendChild(script);
  });

  return scriptLoadPromise;
}

export interface OpenRazorpayCheckoutParams {
  keyId: string;
  amountPaise: number;
  currency: string;
  razorpayOrderId: string;
  orderNumber: string;
  customer?: {
    name?: string;
    email?: string;
    contact?: string;
  };
  onSuccess: (response: RazorpaySuccessResponse) => void;
  onFailure: (response: RazorpayFailedResponse) => void;
  onDismiss: () => void;
}

/**
 * Opens Razorpay Checkout popup and wires success, failure, and dismissal callbacks.
 */
export async function openRazorpayCheckout(
  params: OpenRazorpayCheckoutParams
): Promise<RazorpayInstance> {
  const loaded = await loadRazorpayScript();
  if (!loaded || !window.Razorpay) {
    throw new Error(
      "Unable to load Razorpay Checkout. Please check your internet connection and try again."
    );
  }

  const options: RazorpayCheckoutOptions = {
    key: params.keyId,
    amount: params.amountPaise,
    currency: params.currency || "INR",
    name: "Khushi's Zone",
    description: `Order #${params.orderNumber}`,
    order_id: params.razorpayOrderId,
    prefill: {
      name: params.customer?.name || "",
      email: params.customer?.email || "",
      contact: params.customer?.contact || "",
    },
    notes: {
      orderNumber: params.orderNumber,
    },
    theme: {
      color: "#4A2925",
    },
    modal: {
      confirm_close: true,
      escape: true,
      backdropclose: false,
      ondismiss: params.onDismiss,
    },
    handler: params.onSuccess,
  };

  const rzp = new window.Razorpay(options);
  rzp.on("payment.failed", params.onFailure);
  rzp.open();
  return rzp;
}
