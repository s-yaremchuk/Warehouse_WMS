import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore } from './store/authStore.js';
import { AppLayout } from './layouts/AppLayout.js';
import { LoginPage } from './pages/LoginPage.js';
import { DashboardPage } from './pages/DashboardPage.js';
import { InventoryPage } from './pages/InventoryPage.js';
import { InboundPage } from './pages/InboundPage.js';
import { PickingPage } from './pages/PickingPage.js';
import { ScannerPage } from './pages/ScannerPage.js';
import { LocationsPage } from './pages/LocationsPage.js';
import { MovementsLogPage } from './pages/MovementsLogPage.js';
import { ProductsPage } from './pages/ProductsPage.js';
import { QualityPage } from './pages/QualityPage.js';

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const token = useAuthStore((s) => s.token);
  if (!token) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
};

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />

        <Route
          path="/"
          element={
            <ProtectedRoute>
              <AppLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<DashboardPage />} />
          <Route path="inventory" element={<InventoryPage />} />
          <Route path="products" element={<ProductsPage />} />
          <Route path="inbound" element={<InboundPage />} />
          <Route path="picking" element={<PickingPage />} />
          <Route path="quality" element={<QualityPage />} />
          <Route path="scanner" element={<ScannerPage />} />
          <Route path="locations" element={<LocationsPage />} />
          <Route path="movements" element={<MovementsLogPage />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
};

export default App;
