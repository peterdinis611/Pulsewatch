import { HotkeysProvider } from "@tanstack/react-hotkeys";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Component, StrictMode, Suspense, type ErrorInfo, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { Toaster } from "sileo";
import { App } from "./App";
import { clearChunkReloadFlag, isChunkLoadError, reloadForStaleChunk } from "./chunk-reload";
import { ServerErrorPage } from "./ErrorPages";
import { RouteFallback } from "./feedback";
import { ScrollToTop } from "./ScrollToTop";
import { ThemeProvider, toastFill, useTheme } from "./theme";
import { RootProvider } from "fumadocs-ui/provider/react-router";
import "sileo/styles.css";
import "./index.css";

class AppErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack);
    if (isChunkLoadError(error)) {
      reloadForStaleChunk();
    }
  }

  override render() {
    if (this.state.error) {
      return (
        <ServerErrorPage
          message={this.state.error.message}
          onRetry={() => {
            if (isChunkLoadError(this.state.error)) {
              window.location.reload();
              return;
            }
            this.setState({ error: null });
          }}
        />
      );
    }
    return this.props.children;
  }
}

function ThemedToaster() {
  const { theme } = useTheme();
  return (
    <Toaster
      position="bottom-right"
      theme={theme}
      offset={18}
      options={{ fill: toastFill(theme), roundness: 22, duration: 5600 }}
    />
  );
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: false },
  },
});
const root = document.getElementById("root");

if (!root) {
  throw new Error("Root element #root is missing");
}

window.addEventListener("vite:preloadError", (event) => {
  event.preventDefault();
  reloadForStaleChunk();
});
window.addEventListener("unhandledrejection", (event) => {
  if (isChunkLoadError(event.reason)) {
    event.preventDefault();
    reloadForStaleChunk();
  }
});
window.setTimeout(() => clearChunkReloadFlag(), 1500);

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <BrowserRouter>
          <RootProvider theme={{ enabled: false }} search={{ enabled: false }}>
            <HotkeysProvider>
              <AppErrorBoundary>
                <Suspense fallback={<RouteFallback />}>
                  <App />
                </Suspense>
              </AppErrorBoundary>
              <ScrollToTop />
              <ThemedToaster />
            </HotkeysProvider>
          </RootProvider>
        </BrowserRouter>
      </ThemeProvider>
    </QueryClientProvider>
  </StrictMode>,
);
