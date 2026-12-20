import { Route, Routes } from 'react-router-dom';
import { Layout, ScrollToTop } from './components/Layout';
import { AuthProvider } from './hooks/AuthContext';
import { BookingLookupPage } from './pages/BookingLookupPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { DashboardPage } from './pages/DashboardPage';
import { DirectoryPage } from './pages/DirectoryPage';
import { PrivacyPage, TermsPage } from './pages/LegalPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ServicePage } from './pages/ServicePage';

export default function App() {
  return (
    <AuthProvider>
      <ScrollToTop />
      <Layout>
        <Routes>
          <Route path="/" element={<DirectoryPage />} />
          <Route path="/layanan/:id" element={<ServicePage />} />
          <Route path="/checkout" element={<CheckoutPage />} />
          <Route path="/pesanan" element={<BookingLookupPage />} />
          <Route path="/pesanan/:code" element={<BookingLookupPage />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/ketentuan" element={<TermsPage />} />
          <Route path="/privasi" element={<PrivacyPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Layout>
    </AuthProvider>
  );
}
