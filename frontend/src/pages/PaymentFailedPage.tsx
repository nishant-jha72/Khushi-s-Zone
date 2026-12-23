import { useEffect, useState } from "react";
import { useParams, useNavigate, useLocation, Link } from "react-router-dom";
import {
  AlertCircle,
  Loader2,
  RefreshCw,
  ShoppingBag,
  ArrowLeft,
  ShieldCheck,
} from "lucide-react";
import {
  getPaymentStatusApi,
  getPaymentStatusMeta,
  retryRazorpayPaymentApi,
  verifyRazorpayPaymentApi,
  recordPaymentFailureApi,
  type PaymentStatusResponse,
} from "../services/paymentApi";
import { openRazorpayCheckout } from "../utils/razorpay";
import { useAuth } from "../context/AuthContext";

export default function PaymentFailedPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { fetchCartAndWishlist } = useAuth();

  const navState = (location.state as { reason?: string; cancelled?: boolean } | null) || null;

  const [paymentInfo, setPaymentInfo] = useState<PaymentStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [retrying, setRetrying] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string>(navState?.reason || "");
  const [statusMessage, setStatusMessage] = useState<string>("");

  const loadStatus = async () => {
    if (!orderId) return;
    setLoading(true);
    try {
      const res = await getPaymentStatusApi(orderId, true);
      if (res.success) {
        // Recover gracefully if webhook captured payment while user landed here
        if (res.paymentStatus === "CAPTURED") {
          await fetchCartAndWishlist();
          navigate(`/order-confirmation/${res.orderId}`, { replace: true });
          return;
        }
        setPaymentInfo(res);
        if (!errorMessage && res.latestPayment?.failureReason) {
          setErrorMessage(res.latestPayment.failureReason);
        }
      }
    } catch (err: any) {
      setErrorMessage(err.message || "Unable to fetch payment status.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStatus();
  }, [orderId]);

  const handleRetryPayment = async () => {
    if (!orderId || retrying) return;
    setRetrying(true);
    setErrorMessage("");
    setStatusMessage("Preparing secure payment window…");

    try {
      const retryRes = await retryRazorpayPaymentApi(orderId);

      if (retryRes.alreadyPaid) {
        await fetchCartAndWishlist();
        navigate(`/order-confirmation/${retryRes.internalOrderId}`, { replace: true });
        return;
      }

      if (!retryRes.razorpayOrderId || !retryRes.razorpayKeyId || !retryRes.amountPaise) {
        throw new Error("Could not initialize retry payment session.");
      }

      const rzpOrderId = retryRes.razorpayOrderId;
      setStatusMessage("Opening Razorpay Checkout…");

      await openRazorpayCheckout({
        keyId: retryRes.razorpayKeyId,
        amountPaise: retryRes.amountPaise,
        currency: retryRes.currency || "INR",
        razorpayOrderId: rzpOrderId,
        orderNumber: retryRes.orderNumber,
        customer: retryRes.customer,
        onSuccess: async (response) => {
          setStatusMessage("Verifying payment with our server…");
          try {
            const verifyRes = await verifyRazorpayPaymentApi({
              internalOrderId: retryRes.internalOrderId,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });

            if (verifyRes.verified) {
              await fetchCartAndWishlist();
            }
            navigate(`/order-confirmation/${retryRes.internalOrderId}`, { replace: true });
          } catch (verifyErr: any) {
            // Network drop during verification: route to confirmation page which reconciles
            navigate(`/order-confirmation/${retryRes.internalOrderId}`, { replace: true });
          } finally {
            setRetrying(false);
            setStatusMessage("");
          }
        },
        onFailure: async (failedRes) => {
          const reason =
            failedRes?.error?.description ||
            failedRes?.error?.reason ||
            "Payment was declined by your bank or payment provider.";
          setErrorMessage(reason);
          setStatusMessage("");
          setRetrying(false);
          try {
            await recordPaymentFailureApi({
              internalOrderId: retryRes.internalOrderId,
              razorpay_order_id: rzpOrderId,
              razorpay_payment_id: failedRes?.error?.metadata?.payment_id || null,
              reason,
              code: failedRes?.error?.code,
            });
          } catch {
            // non-blocking
          }
          await loadStatus();
        },
        onDismiss: () => {
          setStatusMessage("");
          setRetrying(false);
          setErrorMessage("Payment window closed before completion. Your order and cart are safe.");
        },
      });
    } catch (err: any) {
      setErrorMessage(err.message || "Unable to retry payment right now.");
      setStatusMessage("");
      setRetrying(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[70vh] bg-[#FAF7F2] flex flex-col items-center justify-center p-6 gap-3">
        <Loader2 className="w-7 h-7 animate-spin text-[#4A2925]" />
        <p className="text-xs text-[#8C7A6B]">Checking your payment status…</p>
      </div>
    );
  }

  const statusMeta = getPaymentStatusMeta(paymentInfo?.paymentStatus);

  return (
    <div className="min-h-[80vh] bg-[#FAF7F2] py-12 px-4 sm:px-6 lg:px-8 flex items-center justify-center">
      <div className="bg-white rounded-3xl border border-[#EDE5D5] p-8 max-w-lg w-full shadow-sm space-y-6 text-center">
        <div className="w-16 h-16 mx-auto bg-red-50 rounded-full flex items-center justify-center text-red-600 border border-red-100">
          <AlertCircle className="w-8 h-8" />
        </div>

        <div className="space-y-2">
          <h1 className="font-serif text-2xl font-bold text-[#4A2925]">
            {navState?.cancelled ? "Payment Cancelled" : "Payment Incomplete"}
          </h1>
          <p className="text-xs text-[#8C7A6B] leading-relaxed">
            {errorMessage ||
              "We could not complete your payment. No worries — your order details and cart items have been safely preserved."}
          </p>
        </div>

        {paymentInfo && (
          <div className="bg-[#FAF7F2] rounded-2xl border border-[#EDE5D5] p-4 space-y-2 text-xs text-left">
            <div className="flex justify-between">
              <span className="text-[#8C7A6B]">Order Number</span>
              <span className="font-bold text-[#4A2925]">{paymentInfo.orderNumber}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-[#8C7A6B]">Payment Status</span>
              <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${statusMeta.badgeClass}`}>
                {statusMeta.label}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#8C7A6B]">Payable Amount</span>
              <span className="font-serif text-sm font-bold text-[#4A2925]">
                ₹ {Number(paymentInfo.totalAmount).toLocaleString("en-IN")}
              </span>
            </div>
          </div>
        )}

        {statusMessage && (
          <div className="flex items-center justify-center gap-2 text-xs text-[#4A2925] font-medium">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>{statusMessage}</span>
          </div>
        )}

        <div className="space-y-2.5">
          {paymentInfo?.canRetry !== false && (
            <button
              onClick={handleRetryPayment}
              disabled={retrying}
              className="w-full flex items-center justify-center gap-2 py-3.5 bg-[#4A2925] text-white rounded-full text-xs font-bold uppercase tracking-widest hover:bg-[#3D211E] transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shadow-sm"
            >
              {retrying ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Opening Payment…
                </>
              ) : (
                <>
                  <RefreshCw className="w-4 h-4" />
                  Retry Payment
                </>
              )}
            </button>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <Link
              to="/orders"
              className="flex items-center justify-center gap-1.5 py-2.5 bg-white border border-[#EDE5D5] text-[#4A2925] rounded-full text-xs font-bold hover:border-[#4A2925] transition"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              My Orders
            </Link>
            <Link
              to="/checkout"
              className="flex items-center justify-center gap-1.5 py-2.5 bg-white border border-[#EDE5D5] text-[#8C7A6B] rounded-full text-xs font-bold hover:text-[#4A2925] hover:border-[#4A2925] transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Checkout
            </Link>
          </div>
        </div>

        <p className="flex items-center justify-center gap-1.5 text-[10px] text-[#8C7A6B]">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
          If money was debited, it will be reconciled automatically via Razorpay.
        </p>
      </div>
    </div>
  );
}
