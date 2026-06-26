import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import UserPanel from "./pages/UserPanel.tsx";
import UserPanel2 from "./pages/UserPanel2.tsx";
import AdminPanel from "./pages/AdminPanel.tsx";
import AdminPanel2 from "./pages/AdminPanel2.tsx";
import AdminSettings from "./pages/AdminSettings.tsx";
import NotFound from "./pages/NotFound.tsx";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<UserPanel />} />
          <Route path="/panel2" element={<UserPanel2 />} />
          <Route path="/admin" element={<AdminPanel />} />
          <Route path="/admin2" element={<AdminPanel2 />} />
          <Route path="/admin/settings" element={<AdminSettings />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
