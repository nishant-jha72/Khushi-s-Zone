import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, ShoppingBag, Trash2 } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { productPublicRef, type Product } from "../services/api";

export default function CartPage() {
  const navigate = useNavigate();
  const {
    cartItems,
    updateCartItem,
    removeFromCart,
    totalCartPrice,
    totalCartCount,
  } = useAuth();

  const handleUpdate = async (cartItemId: number, quantity: number) => {
    if (quantity < 1) {
      await removeFromCart(cartItemId);
      return;
    }
    await updateCartItem(cartItemId, quantity);
  };

  return (
    <div className="min-h-screen bg-[#F7F2EA] text-[#4A2925]">
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-8 lg:px-12">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#8C7A6B] transition-colors hover:text-[#4A2925]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </button>

        <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#8C7A6B]">
              Your bag
            </p>
            <h1 className="mt-1 font-serif text-3xl font-bold text-[#2C211C] sm:text-4xl">
              Shopping Bag ({totalCartCount})
            </h1>
          </div>
          <Link
            to="/category/dresses"
            className="text-[11px] font-semibold uppercase tracking-wider text-[#6E493F] hover:underline"
          >
            Continue shopping
          </Link>
        </div>

        {cartItems.length === 0 ? (
          <div className="mx-auto mt-10 max-w-lg rounded-3xl border border-[#EDE5D5] bg-white px-6 py-14 text-center shadow-sm">
            <ShoppingBag className="mx-auto h-10 w-10 text-[#8C7A6B]" />
            <h2 className="mt-4 font-serif text-2xl font-bold text-[#2C211C]">
              Your bag is empty
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[#8C7A6B]">
              Add a few favourite pieces and they&apos;ll show up right here.
            </p>
            <Link
              to="/category/dresses"
              className="mt-6 inline-flex items-center justify-center rounded-full bg-[#4A2925] px-6 py-3 text-[11px] font-bold uppercase tracking-widest text-white transition-colors hover:bg-[#3D211E]"
            >
              Browse Dresses
            </Link>
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[1fr_360px]">
            <div className="divide-y divide-[#E6DCCB] overflow-hidden rounded-3xl border border-[#EDE5D5] bg-white shadow-sm">
              {cartItems.map((item) => {
                const product: Product = item.product;
                const ref = productPublicRef(product);

                return (
                  <div
                    key={item.cartItemId}
                    className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start"
                  >
                    <Link
                      to={`/product/${ref}`}
                      className="block w-24 shrink-0 overflow-hidden rounded-xl bg-[#F1EAE0] sm:w-28"
                    >
                      <img
                        src={product.image}
                        alt={product.name}
                        className="h-28 w-full object-cover"
                      />
                    </Link>

                    <div className="flex-1 space-y-1.5">
                      <div className="flex items-start justify-between gap-3">
                        <Link
                          to={`/product/${ref}`}
                          className="font-serif text-sm font-semibold text-[#2C211C] hover:text-[#6E493F]"
                        >
                          {product.name}
                        </Link>
                        <button
                          type="button"
                          onClick={() => removeFromCart(item.cartItemId)}
                          aria-label={`Remove ${product.name}`}
                          className="text-[#8C7A6B] transition-colors hover:text-red-700"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                      <p className="text-[11px] text-[#8C7A6B]">
                        Size: {item.size} · {product.category}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1">
                        <div className="inline-flex items-center rounded-full border border-[#D9CEB9]">
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdate(item.cartItemId, item.quantity - 1)
                            }
                            aria-label="Decrease quantity"
                            className="px-3 py-1.5 text-xs font-bold text-[#4A2925] hover:bg-[#F1EAE0] cursor-pointer"
                          >
                            −
                          </button>
                          <span className="min-w-7 text-center text-xs font-bold">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdate(item.cartItemId, item.quantity + 1)
                            }
                            aria-label="Increase quantity"
                            className="px-3 py-1.5 text-xs font-bold text-[#4A2925] hover:bg-[#F1EAE0] cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                        <span className="text-sm font-bold">
                          ₹
                          {(product.price * item.quantity)
                            .toLocaleString("en-IN")}
                        </span>
                        {product.originalPrice &&
                          product.originalPrice > product.price && (
                            <span className="text-[11px] text-[#8C7A6B] line-through">
                              ₹
                              {(product.originalPrice * item.quantity).toLocaleString(
                                "en-IN",
                              )}
                            </span>
                          )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <aside className="h-fit rounded-3xl border border-[#EDE5D5] bg-[#FAF7F2] p-6 shadow-sm lg:sticky lg:top-24">
              <h2 className="font-serif text-xl font-bold text-[#2C211C]">
                Summary
              </h2>
              <div className="mt-4 space-y-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#6E493F]">Subtotal</span>
                  <span className="font-bold">₹{totalCartPrice.toLocaleString("en-IN")}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6E493F]">Shipping</span>
                  <span className="font-bold text-emerald-700">Calculated at checkout</span>
                </div>
                <div className="flex justify-between border-t border-[#D9CEB9] pt-3 text-sm">
                  <span className="font-semibold">Total</span>
                  <span className="font-bold">₹{totalCartPrice.toLocaleString("en-IN")}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => navigate("/checkout")}
                className="mt-5 w-full rounded-full bg-[#4A2925] px-6 py-3 text-[11px] font-bold uppercase tracking-widest text-white transition-colors hover:bg-[#3D211E]"
              >
                Proceed to Checkout
              </button>
              <p className="mt-3 text-center text-[10px] leading-relaxed text-[#8C7A6B]">
                Taxes and shipping are calculated at checkout.
              </p>
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}