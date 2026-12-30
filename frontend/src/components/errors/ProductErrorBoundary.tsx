import { Component, Fragment, type ErrorInfo, type ReactNode } from "react";
import ProductErrorPage from "../products/ProductErrorPage";

interface ProductErrorBoundaryProps {
  children: ReactNode;
  title?: string;
  message?: string;
}

interface ProductErrorBoundaryState {
  hasError: boolean;
  resetKey: number;
}

/**
 * Catches unexpected render failures in product-fetching views and presents
 * Khushi's Zone's branded error state. Retry remounts the view so its data
 * effects re-run from scratch.
 */
export default class ProductErrorBoundary extends Component<
  ProductErrorBoundaryProps,
  ProductErrorBoundaryState
> {
  state: ProductErrorBoundaryState = { hasError: false, resetKey: 0 };

  static getDerivedStateFromError(): Partial<ProductErrorBoundaryState> {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Product view failed:", error, info);
  }

  private handleRetry = () => {
    this.setState((current) => ({
      hasError: false,
      resetKey: current.resetKey + 1,
    }));
  };

  render() {
    if (this.state.hasError) {
      return (
        <ProductErrorPage
          title="Oops! We couldn't load this collection"
          message="Something went wrong while loading this page. You can try again, or return home and continue browsing."
          onRetry={this.handleRetry}
        />
      );
    }

    return (
      <Fragment key={this.state.resetKey}>{this.props.children}</Fragment>
    );
  }
}