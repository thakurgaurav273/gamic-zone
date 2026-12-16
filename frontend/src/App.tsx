import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { ThemeProvider } from "@/components/ThemeProvider";
import { ThemeToggle } from "@/components/ThemeToggle";
import { CustomerNav, DesktopHeader } from "@/components/CustomerNav";

// Customer Pages
import Landing from "./pages/Landing";
import BookActivity from "./pages/BookActivity";
import Payment from "./pages/Payment";
import SessionTimer from "./pages/SessionTimer";
import ExtendSession from "./pages/ExtendSession";
import Menu from "./pages/Menu";
import Checkout from "./pages/Checkout";
import OrderConfirmation from "./pages/OrderConfirmation";
import Receipt from "./pages/Receipt";
import SmokingRoom from "./pages/SmokingRoom";
import MyBookings from "./pages/MyBookings";
import ViewBooking from "./pages/ViewBooking";
import JoinQueue from "./pages/JoinQueue";
import QueueStatus from "./pages/QueueStatus";
import Login from "./pages/Login";
import Venues from "./pages/Venues";
import VenueInfo from "./pages/VenueInfo";
import VenuePageEditor from "./pages/admin/VenuePage";
import { VenueGate } from "./components/VenueGate";

// Admin Pages
import AdminLogin from "./pages/admin/Login";
import AdminSignup from "./pages/admin/Signup";
import { AcceptInvite, ConfirmEmailChange, ForgotPassword, ResetPassword, VerifyEmail } from "./pages/admin/AccountLinks";
import Team from "./pages/admin/Team";
import VenueQR from "./pages/admin/VenueQR";
import Account from "./pages/admin/Account";
import AdminNotFound from "./pages/admin/NotFound";
import AdminDashboard from "./pages/admin/Dashboard";
import AdminQueue from "./pages/admin/Queue";
import AdminSessions from "./pages/admin/Sessions";
import SessionHistory from "./pages/admin/SessionHistory";
import OrderHistory from "./pages/admin/OrderHistory";
import Revenue from "./pages/admin/Revenue";
import Inventory from "./pages/admin/Inventory";
import Services from "./pages/admin/Services";
import ApprovalsAndQueue from "./pages/admin/ApprovalsAndQueue";
import MenuManagement from "./pages/admin/MenuManagement";

// Chef Pages
import ChefLogin from "./pages/chef/Login";
import ChefOrders from "./pages/chef/Orders";
import ChefInventory from "./pages/chef/Inventory";

import NotFound from "./pages/NotFound";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { AdminLayout } from "./components/admin/AdminLayout";
import { ChefLayout } from "./components/chef/ChefLayout";

const queryClient = new QueryClient();

const AppContent = () => {
  return (
    <>
      <DesktopHeader />
      <Routes>
        <Route path="/" element={<VenueGate><Landing /></VenueGate>} />
        <Route path="/book" element={<VenueGate><BookActivity /></VenueGate>} />
        <Route path="/payment" element={<Payment />} />
        <Route path="/session" element={<SessionTimer />} />
        <Route path="/extend" element={<ExtendSession />} />
        <Route path="/menu" element={<VenueGate><Menu /></VenueGate>} />
        <Route path="/checkout" element={<VenueGate><Checkout /></VenueGate>} />
        <Route path="/order-confirmation" element={<OrderConfirmation />} />
        <Route path="/receipt" element={<Receipt />} />
        <Route path="/smoking-room" element={<SmokingRoom />} />
        <Route path="/my-bookings" element={<MyBookings />} />
        <Route path="/view-booking" element={<ViewBooking />} />
        <Route path="/login" element={<Login />} />
        <Route path="/venues" element={<Venues />} />
        <Route path="/venue" element={<VenueGate><VenueInfo /></VenueGate>} />

        {/* Legacy Routes (for backward compatibility) */}
        <Route path="/join-queue" element={<JoinQueue />} />
        <Route path="/queue-status" element={<QueueStatus />} />

        {/* Admin Routes */}
        <Route path="/admin/login" element={<AdminLogin />} />
        <Route path="/admin/signup" element={<AdminSignup />} />
        <Route path="/admin/verify" element={<VerifyEmail />} />
        <Route path="/admin/forgot-password" element={<ForgotPassword />} />
        <Route path="/admin/reset-password" element={<ResetPassword />} />
        <Route path="/admin/invite" element={<AcceptInvite />} />
        <Route path="/admin/confirm-email" element={<ConfirmEmailChange />} />
        <Route path="/admin/register" element={<Navigate to="/admin/team" replace />} />

        <Route
          path="/admin"
          element={
            <ProtectedRoute allowedRoles={['admin', 'staff']}>
              <AdminLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<AdminDashboard />} />
          <Route path="queue" element={<AdminQueue />} />
          <Route path="sessions" element={<AdminSessions />} />
          <Route path="session-history" element={<SessionHistory />} />
          <Route path="order-history" element={<OrderHistory />} />
          <Route path="revenue" element={<Revenue />} />
          <Route path="inventory" element={<Inventory />} />
          <Route path="services" element={<Services />} />
          <Route path="approvals-queue" element={<ApprovalsAndQueue />} />
          <Route path="menu" element={<MenuManagement />} />
          <Route path="team" element={<Team />} />
          <Route path="venue" element={<VenueQR />} />
          <Route path="venue-page" element={<VenuePageEditor />} />
          <Route path="account" element={<Account />} />
          <Route path="*" element={<AdminNotFound />} />
        </Route>

        <Route path="/chef/login" element={<ChefLogin />} />
        <Route
          path="/chef"
          element={
            <ProtectedRoute allowedRoles={['chef', 'admin', 'staff']} redirectTo="/chef/login">
              <ChefLayout />
            </ProtectedRoute>
          }
        >
          <Route path="orders" element={<ChefOrders />} />
          <Route path="inventory" element={<ChefInventory />} />
        </Route>

        {/* 404 */}
        <Route path="*" element={<NotFound />} />
      </Routes>
      <CustomerNav />
      <ThemeToggle />
    </>
  );
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <ThemeProvider>
        <BrowserRouter
          future={{
            v7_startTransition: true,
            v7_relativeSplatPath: true,
          }}
        >
          <AppContent />
        </BrowserRouter>
      </ThemeProvider>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
