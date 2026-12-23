import React, { useEffect, useState } from "react";
import { Loader2, RefreshCw, AlertCircle } from "lucide-react";
import {
  getAllOrdersAdminApi,
  updateOrderStatusAdminApi,
  type AdminOrder,
} from "../../services/adminApi";
import { getPaymentStatusMeta } from "../../services/paymentApi";

const ORDER_STATUS_OPTIONS = [
  "pending",
  "confirmed",
  "processing",
  "shipped",
  "out_for_delivery",
  "delivered",
  "cancelled",
  "returned",
];

export const OrdersManagement: React.FC = () => {
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [filterPayment, setFilterPayment] = useState<string>("ALL");

  const fetchOrders = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await getAllOrdersAdminApi(100);
      if (res.success && Array.isArray(res.orders)) {
        setOrders(res.orders);
      }
    } catch (err: any) {
      setError(err.message || "Failed to load orders");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
  }, []);

  const handleOrderStatusChange = async (orderId: number, nextStatus: string) => {
    setUpdatingId(orderId);
    setError("");
    try {
      await updateOrderStatusAdminApi(
        orderId,
        nextStatus,
        `Updated to ${nextStatus} by admin`
      );
      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, orderStatus: nextStatus } : o))
      );
    } catch (err: any) {
      setError(err.message || "Failed to update order status");
    } finally {
      setUpdatingId(null);
    }
  };

  const filteredOrders =
    filterPayment === "ALL"
      ? orders
      : orders.filter(
          (o) => getPaymentStatusMeta(o.paymentStatus).normalized === filterPayment
        );

  return (
    <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
      <div className="p-5 border-b border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-gray-900">Orders &amp; Payments</h2>
          <p className="text-xs text-gray-500 mt-0.5">
            Track order fulfillment status separately from Razorpay / COD payment status.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={filterPayment}
            onChange={(e) => setFilterPayment(e.target.value)}
            className="text-xs border border-gray-300 rounded-lg px-3 py-2 bg-white text-gray-700 font-medium"
          >
            <option value="ALL">All Payment Statuses ({orders.length})</option>
            <option value="CAPTURED">Paid (CAPTURED)</option>
            <option value="AUTHORIZED">Authorized</option>
            <option value="PENDING">Pending</option>
            <option value="CREATED">Initiated (CREATED)</option>
            <option value="FAILED">Failed</option>
            <option value="PARTIALLY_REFUNDED">Partially Refunded</option>
            <option value="REFUNDED">Refunded</option>
          </select>

          <button
            onClick={fetchOrders}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-gray-300 rounded-lg text-xs font-semibold text-gray-700 hover:bg-gray-50 transition cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="m-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs text-gray-500">
          <Loader2 className="w-5 h-5 animate-spin text-gray-700" />
          Loading orders…
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="py-16 text-center text-sm text-gray-500">
          No orders match the selected filter.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200 text-[11px] font-bold text-gray-600 uppercase tracking-wider">
                <th className="py-3 px-4">Order</th>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Amount</th>
                <th className="py-3 px-4">Payment Method</th>
                <th className="py-3 px-4">Payment Status</th>
                <th className="py-3 px-4">Razorpay IDs</th>
                <th className="py-3 px-4">Order Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-xs">
              {filteredOrders.map((order) => {
                const payMeta = getPaymentStatusMeta(order.paymentStatus);
                return (
                  <tr key={order.id} className="hover:bg-gray-50/70 transition">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-bold text-gray-900">{order.orderNumber}</div>
                      <div className="text-[10px] text-gray-500">
                        {new Date(order.createdAt).toLocaleString("en-IN", {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-gray-900">{order.customerName}</div>
                      <div className="text-[10px] text-gray-500">{order.customerEmail}</div>
                    </td>
                    <td className="py-3 px-4 font-bold text-gray-900 whitespace-nowrap">
                      ₹ {Number(order.totalAmount).toLocaleString("en-IN")}
                      {order.refundedAmountPaise > 0 && (
                        <div className="text-[10px] font-normal text-purple-700">
                          Refunded: ₹{(order.refundedAmountPaise / 100).toLocaleString("en-IN")}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap font-medium text-gray-700">
                      {order.paymentMethod}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${payMeta.badgeClass}`}
                      >
                        {payMeta.label}
                      </span>
                      {order.paymentFailureReason && payMeta.normalized === "FAILED" && (
                        <div
                          className="text-[10px] text-red-600 mt-0.5 max-w-[180px] truncate"
                          title={order.paymentFailureReason}
                        >
                          {order.paymentFailureReason}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-[10px] text-gray-600">
                      {order.razorpayPaymentId && (
                        <div className="text-gray-900 font-semibold">{order.razorpayPaymentId}</div>
                      )}
                      {order.razorpayOrderId && <div>{order.razorpayOrderId}</div>}
                      {!order.razorpayPaymentId && !order.razorpayOrderId && (
                        <span className="text-gray-400 font-sans">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <select
                        value={order.orderStatus}
                        disabled={updatingId === order.id}
                        onChange={(e) => handleOrderStatusChange(order.id, e.target.value)}
                        className="text-xs border border-gray-300 rounded-lg px-2 py-1.5 bg-white text-gray-800 font-medium capitalize disabled:opacity-50"
                      >
                        {ORDER_STATUS_OPTIONS.map((st) => (
                          <option key={st} value={st}>
                            {st.replace(/_/g, " ")}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
