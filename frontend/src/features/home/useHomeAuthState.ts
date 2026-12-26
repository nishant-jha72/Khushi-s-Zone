import { useMemo } from "react";
import { useAuth, type UserProfile } from "../../context/AuthContext";

export type HomeAuthStatus = "loading" | "guest" | "authenticated";

export interface HomeAuthState {
  status: HomeAuthStatus;
  user: UserProfile | null;
  firstName: string;
  wishlistCount: number;
  cartCount: number;
}

export function useHomeAuthState(): HomeAuthState {
  const { isLoading, isAuthenticated, user, wishlist, totalCartCount } =
    useAuth();

  return useMemo(() => {
    // Hydration guard: avoid flashing guest or member UI before session resolves.
    if (isLoading) {
      return {
        status: "loading",
        user: null,
        firstName: "",
        wishlistCount: 0,
        cartCount: 0,
      };
    }

    if (isAuthenticated && user) {
      const firstName = user.name?.trim().split(/\s+/)[0] || "there";
      return {
        status: "authenticated",
        user,
        firstName,
        wishlistCount: wishlist.length,
        cartCount: totalCartCount,
      };
    }

    return {
      status: "guest",
      user: null,
      firstName: "",
      wishlistCount: 0,
      cartCount: 0,
    };
  }, [isLoading, isAuthenticated, user, wishlist.length, totalCartCount]);
}
