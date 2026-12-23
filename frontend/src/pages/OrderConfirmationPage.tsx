import { useEffect, useState } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import {
  CheckCircle2,
  Clock,
  AlertCircle,
  Loader2,
  Package,
  MapPin,
  CreditCard,
  RefreshCw,
  ArrowRight,
  ShoppingBag,
  ShieldCheck,
} from "lucide-react";
import { getOrderByIdApi } from "../services/api";
import {
  getPaymentStatusApi,
  getPaymentStatusMeta,
  type PaymentStatusResponse,
} from "../services/paymentApi";
import { useAuth } from "../context/AuthContext";

function formatShippingAddress(addr: any): string {
  if (!addr) return "Address on file";
  if (typeof addr === "string") {
    try {
      return formatShippingAddress(JSON.parse(addr));
    } catch {
      return addr;
    }
  }
  const parts = [
    addr.fullName || addr.full_name,
    addr.addressLine1 || addr.address_line1,
    addr.addressLine2 || addr.address_line2,
    addr.landmark,
    addr.city,
    addr.district,
    [addr.state, addr.postalCode || addr.postal_code].filter(Boolean).join(" - "),
    addr.country,
  ].filter(Boolean);
  return parts.join(", ") || "Address on file";
}

function formatDateTime(dateStr?: string): string {
  if (!dateStr) return "Just now";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return "Just now";
  return d.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function OrderConfirmationPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const navigate = useNavigate();
  const { fetchCartAndWishlist } = useAuth();

  const [order, setOrder] = useState<any | null>(null);
  const [paymentInfo, setPaymentInfo] = useState<PaymentStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const loadOrderData = async (isRefresh = false) => {
    if (!orderId) return;
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError("");

    try {
      const [statusRes, orderRes] = await Promise.all([
        getPaymentStatusApi(orderId, true),
        getOrderByIdApi(orderId),
      ]);

      if (statusRes.success) {
        setPaymentInfo(statusRes);
      }
      if (orderRes.success && orderRes.order) {
        setOrder(orderRes.order);
      }

      if (statusRes.paymentStatus === "CAPTURED") {
        await fetchCartAndWishlist();
      }
    } catch (err: any) {
      setError(err.message || "Unable to load order confirmation details.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadOrderData(false);
  }, [orderId]);

  if (loading) {
    return (
      <div className="min-h-[75vh] bg-[#FAF7F2] flex flex-col items-center justify-center p-6 gap-3">
        <Loader2 className="w-7 h-7 animate-spin text-[#4A2925]" />
        <p className="text-xs font-medium text-[#8C7A6B]">
          Verifying your order and payment status…
        </p>
      </div>
    );
  }

  if (error || !order || !paymentInfo) {
    return (
      <div className="min-h-[75vh] bg-[#FAF7F2] flex items-center justify-center p-6">
        <div className="bg-white rounded-3xl border border-[#EDE5D5] p-8 max-w-md w-full text-center space-y-4 shadow-sm">
          <AlertCircle className="w-10 h-10 mx-auto text-red-500" />
          <h1 className="font-serif text-xl font-bold text-[#4A2925]">
            Could Not Load Order
          </h1>
          <p className="text-xs text-[#8C7A6B]">
            {error || "We could not find this order in your account."}
          </p>
          <div className="flex flex-col gap-2 pt-2">
            <button
              onClick={() => loadOrderData(false)}
              className="w-full py-2.5 bg-[#4A2925] text-white rounded-full text-xs font-bold uppercase tracking-wider hover:bg-[#3D211E] transition cursor-pointer"
            >
              Try Again
            </button>
            <Link
              to="/orders"
              className="w-full py-2.5 border border-[#EDE5D5] text-[#4A2925] rounded-full text-xs font-bold uppercase tracking-wider hover:bg-[#FAF7F2] transition"
            >
              Go to My Orders
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const isCod = String(paymentInfo.paymentMethod || "").toUpperCase() === "COD";
  const payStatus = paymentInfo.paymentStatus;
  const isPaid = payStatus === "CAPTURED";
  const isFailed = payStatus === "FAILED";
  const isPendingOnline = !isCod && (payStatus === "PENDING" || payStatus === "CREATED" || payStatus === "AUTHORIZED");
  const statusMeta = getPaymentStatusMeta(payStatus);
  const latestPayment = paymentInfo.latestPayment;
  const items: any[] = order.items || [];

  return (
    <div className="min-h-screen bg-[#FAF7F2] py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Status Hero Card */}
        <div className="bg-white rounded-3xl border border-[#EDE5D5] p-8 shadow-sm text-center space-y-4">
          <div
            className={`w-16 h-16 mx-auto rounded-full flex items-center justify-center ${
              isPaid || isCod
                ? "bg-emerald-100 text-emerald-600"
                : isFailed
                  ? "bg-red-100 text-red-600"
                  : "bg-amber-100 text-amber-600"
            }`}
          >
            {isPaid || isCod ? (
              <CheckCircle2 className="w-8 h-8" />
            ) : isFailed ? (
              <AlertCircle className="w-8 h-8" />
            ) : (
              <Clock className="w-8 h-8" />
            )}
          </div>

          <div className="space-y-1.5">
            <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#4A2925]">
              {isPaid
                ? "Payment Confirmed & Order Placed!"
                : isCod
                  ? "Order Confirmed (Cash on Delivery)"
                  : isFailed
                    ? "Payment Not Completed"
                    : "Payment Verification Pending"}
            </h1>
            <p className="text-xs text-[#8C7A6B] max-w-lg mx-auto leading-relaxed">
              {isPaid
                ? "Thank you for shopping with Khushi's Zone. Your online payment has been verified securely and your order is now confirmed."
                : isCod
                  ? "Thank you for shopping with Khushi's Zone. Please keep the payable amount ready upon delivery."
                  : isFailed
                    ? "Your order has been saved, and your payment did not go through. You can retry payment anytime without losing your items."
                    : "We are awaiting final confirmation from Razorpay. If your amount was deducted, your order will confirm automatically within a few moments."}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <span className="px-3 py-1 rounded-full bg-[#FAF7F2] border border-[#EDE5D5] text-[11px] font-bold text-[#4A2925]">
              Order #{paymentInfo.orderNumber}
            </span>
            <span
              className={`px-3 py-1 rounded-full text-[11px] font-bold uppercase ${statusMeta.badgeClass}`}
            >
              Payment: {statusMeta.label}
            </span>
            <span className="px-3 py-1 rounded-full bg-sky-50 text-sky-800 border border-sky-200 text-[11px] font-bold capitalize">
              Order: {String(paymentInfo.orderStatus || "pending").replace(/_/g, " ")}
            </span>
          </div>

          {(isPendingOnline || isFailed) && (
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                onClick={() => loadOrderData(true)}
                disabled={refreshing}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 border border-[#4A2925] text-[#4A2925] rounded-full text-xs font-bold hover:bg-[#FAF7F2] transition disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
                {refreshing ? "Checking…" : "Refresh Payment Status"}
              </button>
              {paymentInfo.canRetry && (
                <button
                  onClick={() => navigate(`/payment-failed/${paymentInfo.orderId}`)}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-[#4A2925] text-white rounded-full text-xs font-bold uppercase tracking-wider hover:bg-[#3D211E] transition cursor-pointer"
                >
                  Retry Payment <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Payment & Order Metadata Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white rounded-3xl border border-[#EDE5D5] p-6 shadow-sm space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#4A2925] flex items-center gap-2 border-b border-[#EDE5D5] pb-2.5">
              <CreditCard className="w-4 h-4 text-[#8C7A6B]" /> Payment Details
            </h2>
            <dl className="space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-[#8C7A6B]">Payment Method</dt>
                <dd className="font-semibold text-[#4A2925]">
                  {isCod
                    ? "Cash on Delivery"
                    : latestPayment?.paymentMethod && latestPayment.paymentMethod !== "RAZORPAY"
                      ? `Razorpay (${latestPayment.paymentMethod})`
                      : "Razorpay Online"}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#8C7A6B]">Payment Status</dt>
                <dd className="font-bold text-[#4A2925]">{payStatus}</dd>
              </div>
              {latestPayment?.razorpayPaymentId && (
                <div className="flex justify-between gap-2">
                  <dt className="text-[#8C7A6B]">Payment ID</dt>
                  <dd className="font-mono text-[11px] font-semibold text-[#4A2925]">
                    {latestPayment.razorpayPaymentId}
                  </dd>
                </div>
              )}
              {latestPayment?.razorpayOrderId && (
                <div className="flex justify-between gap-2">
                  <dt className="text-[#8C7A6B]">Gateway Order ID</dt>
                  <dd className="font-mono text-[11px] text-[#8C7A6B]">
                    {latestPayment.razorpayOrderId}
                  </dd>
                </div>
              )}
              <div className="flex justify-between gap-2 pt-2 border-t border-[#EDE5D5]">
                <dt className="text-[#8C7A6B]">Order Date</dt>
                <dd className="font-medium text-[#4A2925]">
                  {formatDateTime(order.created_at)}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="font-bold text-[#4A2925]">Order Amount</dt>
                <dd className="font-serif text-base font-bold text-[#4A2925]">
                  ₹ {Number(paymentInfo.totalAmount).toLocaleString("en-IN")}
                </dd>
              </div>
            </dl>
          </div>

          <div className="bg-white rounded-3xl border border-[#EDE5D5] p-6 shadow-sm space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#4A2925] flex items-center gap-2 border-b border-[#EDE5D5] pb-2.5">
              <MapPin className="w-4 h-4 text-[#8C7A6B]" /> Delivery Address
            </h2>
            <p className="text-xs text-[#4A2925] leading-relaxed">
              {formatShippingAddress(order.shipping_address)}
            </p>
            <div className="pt-3 border-t border-[#EDE5D5] flex items-center gap-2 text-[11px] text-[#8C7A6B]">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Transactions secured with HMAC-SHA256 verification.</span>
            </div>
          </div>
        </div>

        {/* Ordered Products */}
        <div className="bg-white rounded-3xl border border-[#EDE5D5] p-6 shadow-sm space-y-4">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#4A2925] flex items-center gap-2 border-b border-[#EDE5D5] pb-3">
            <Package className="w-4 h-4 text-[#8C7A6B]" /> Ordered Items ({items.length})
          </h2>

          <div className="divide-y divide-[#EDE5D5]">
            {items.map((item, idx) => (
              <div key={item.id || idx} className="py-3 flex items-center gap-4">
                {item.image_url ? (
                  <img
                    src={item.image_url}
                    alt={item.product_name || "Product"}
                    className="w-14 h-16 object-cover rounded-xl border border-[#EDE5D5]"
                  />
                ) : (
                  <div className="w-14 h-16 rounded-xl bg-[#FAF7F2] border border-[#EDE5D5] flex items-center justify-center text-[#8C7A6B]">
                    <ShoppingBag className="w-5 h-5 opacity-40" />
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-[#4A2925] line-clamp-1">
                    {item.product_name || item.product_name_snapshot}
                  </p>
                  <p className="text-[11px] text-[#8C7A6B] mt-0.5">
                    Size: {item.size || "M"} · Qty: {item.quantity}
                  </p>
                </div>
                <p className="text-xs font-bold text-[#4A2925]">
                  ₹{" "}
                  {(
                    Number(item.unit_price || item.price || 0) *
                    Number(item.quantity || 1)
                  ).toLocaleString("en-IN")}
                </p>
              </div>
            ))}
          </div>

          <div className="border-t border-[#EDE5D5] pt-4 space-y-1.5 text-xs">
            <div className="flex justify-between text-[#8C7A6B]">
              <span>Subtotal</span>
              <span>₹ {Number(order.subtotal || order.total_amount).toLocaleString("en-IN")}</span>
            </div>
            {Number(order.discount_amount || 0) > 0 && (
              <div className="flex justify-between text-emerald-700 font-medium">
                <span>Discount {order.promo_code ? `(${order.promo_code})` : ""}</span>
                <span>- ₹ {Number(order.discount_amount).toLocaleString("en-IN")}</span>
              </div>
            )}
            <div className="flex justify-between text-[#8C7A6B]">
              <span>Shipping</span>
              <span className="text-emerald-700 font-semibold uppercase">Free</span>
            </div>
            <div className="flex justify-between items-center pt-2 border-t border-[#EDE5D5]">
              <span className="font-serif text-sm font-bold text-[#4A2925]">Total Paid / Payable</span>
              <span className="font-serif text-lg font-bold text-[#4A2925]">
                ₹ {Number(paymentInfo.totalAmount).toLocaleString("en-IN")}
              </span>
            </div>
          </div>
        </div>

        {/* Navigation Actions */}
        <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
          <Link
            to="/orders"
            className="px-8 py-3 bg-[#4A2925] text-white rounded-full text-xs font-bold uppercase tracking-widest hover:bg-[#3D211E] transition text-center"
          >
            View My Orders
          </Link>
          <Link
            to="/"
            className="px-8 py-3 bg-white border border-[#EDE5D5] text-[#4A2925] rounded-full text-xs font-bold uppercase tracking-widest hover:border-[#4A2925] transition text-center"
          >
            Continue Shopping
          </Link>
        </div>
      </div>
    </div>
  );
}
