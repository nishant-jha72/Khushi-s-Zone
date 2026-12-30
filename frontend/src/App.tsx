import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useNavigate,
  useParams,
} from "react-router-dom";
import ScrollToTop from "./components/layout/ScrollToTop";
import Layout from "./components/layout/Layout";
import HomePage from "./pages/HomePage";
import CategoryPage from "./pages/CategoryPage";
import CategoriesPage from "./pages/CategoriesPage";
import ProductDetailsPage from "./pages/ProductDetailsPage";
import TrackOrderPage from "./pages/TrackOrderPage";
import ContactPage from "./pages/ContactPage";
import MyAccountPage from "./pages/MyAccountPage";
import LoginPage from "./pages/LoginPage";
import CartPage from "./pages/CartPage";
import WishlistPage from "./pages/WishlistPage";
import { AdminPage } from "./pages/admin/AdminPage";
import NotFoundPage from "./pages/NotFoundPage";
import CheckoutPage from "./components/checkout/CheckoutPage";
import OrdersPage from "./order/orders";
import OrderConfirmationPage from "./pages/OrderConfirmationPage";
import PaymentFailedPage from "./pages/PaymentFailedPage";
import SearchResultPage from "./components/products/SearchResultPage";
import PopularCreatorDresses from "./components/popularCreators/PopularCreatorDresses";
import ProductErrorBoundary from "./components/errors/ProductErrorBoundary";
import ProtectedRoute from "./components/auth/ProtectedRoute";

function CreatorCollectionRoute() {
  const { uid } = useParams<{ uid: string }>();
  return <PopularCreatorDresses uid={uid} />;
}

function AppContent() {
  const navigate = useNavigate();

  return (
    <>
      <ScrollToTop />
      <Routes>
        {/* Main Customer Layout with persistent Header, Footer, and Drawers */}
        <Route element={<Layout />}>
          <Route path="/" element={
            <ProductErrorBoundary>
              <HomePage />
            </ProductErrorBoundary>
          } />
          <Route path="/categories" element={<CategoriesPage />} />
          <Route path="/category" element={<CategoriesPage />} />
          <Route path="/category/:slug" element={
            <ProductErrorBoundary>
              <CategoryPage />
            </ProductErrorBoundary>
          } />
          <Route path="/shop" element={<Navigate to="/category/dresses" replace />} />
          <Route path="/product/:uid" element={
            <ProductErrorBoundary>
              <ProductDetailsPage />
            </ProductErrorBoundary>
          } />
          <Route path="/track" element={<TrackOrderPage />} />
          <Route path="/contact" element={<ContactPage />} />

          {/* Public creator collections */}
          <Route path="/dresses-from-popular-creators" element={
            <ProductErrorBoundary>
              <PopularCreatorDresses />
            </ProductErrorBoundary>
          } />
          <Route path="/creators/:uid/dresses" element={
            <ProductErrorBoundary>
              <CreatorCollectionRoute />
            </ProductErrorBoundary>
          } />

          {/* Authentication */}
          <Route path="/login" element={<LoginPage />} />

          {/* Protected customer area */}
          <Route path="/cart" element={
            <ProtectedRoute>
              <CartPage />
            </ProtectedRoute>
          } />
          <Route path="/wishlist" element={
            <ProtectedRoute>
              <WishlistPage />
            </ProtectedRoute>
          } />
          <Route path="/account" element={
            <ProtectedRoute>
              <MyAccountPage />
            </ProtectedRoute>
          } />
          <Route path="/checkout" element={
            <ProtectedRoute>
              <CheckoutPage />
            </ProtectedRoute>
          } />
          <Route path="/orders" element={
            <ProtectedRoute>
              <OrdersPage />
            </ProtectedRoute>
          } />
          <Route path="/order-confirmation/:orderId" element={
            <ProtectedRoute>
              <OrderConfirmationPage />
            </ProtectedRoute>
          } />
          <Route path="/payment-failed/:orderId" element={
            <ProtectedRoute>
              <PaymentFailedPage />
            </ProtectedRoute>
          } />

          <Route path="/search" element={
            <ProductErrorBoundary>
              <SearchResultPage
                onSelectProduct={(productId) =>
                  navigate(`/product/${productId}`)
                }
              />
            </ProductErrorBoundary>
          } />
          <Route path="*" element={<NotFoundPage />} />
        </Route>

        {/* Dedicated Admin Portal Route (server + client protected) */}
        <Route
          path="/admin"
          element={
            <ProtectedRoute adminOnly>
              <AdminPage />
            </ProtectedRoute>
          }
        />
      </Routes>
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppContent />
    </BrowserRouter>
  );
}