import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "./styles/global.css";
import App from "./App";

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 30_000 } },
});

const render = () => createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);

// 앱으로 빌드할 때만 있는 값 (.env.app, #174). 웹은 바로 그리고, 앱은 저장된 토큰을 읽은 뒤 그린다
const appApiBase = import.meta.env.VITE_APP_API_BASE;
if (appApiBase) {
  void import("./native/startApp").then(({ startApp }) => startApp(appApiBase)).finally(render);
} else {
  render();
}
