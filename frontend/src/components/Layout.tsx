import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/AuthContext';
import { useTheme } from '../hooks/useTheme';
import { Button } from './ui/Button';
import { CloseIcon, MenuIcon, MoonIcon, SunIcon } from './ui/Icons';

export function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [pathname]);
  return null;
}

export function Layout({ children }: { children: ReactNode }) {
  const { principal } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const location = useLocation();

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    closeButtonRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  function closeMenu() {
    setMenuOpen(false);
    triggerRef.current?.focus();
  }

  return (
    <>
      <a className="skip-link" href="#main-content">Lewati ke konten utama</a>
      <header className="site-header">
        <div className="site-header-inner">
          <Link className="wordmark" to="/" aria-label="Jadwalin, beranda">
            Jadwalin<span>.</span>
          </Link>

          <nav className="desktop-nav" aria-label="Navigasi utama">
            <NavLink className="nav-link" to="/" end>Cari layanan</NavLink>
            <NavLink className="nav-link" to="/pesanan">Cek pesanan</NavLink>
            <NavLink className="nav-link" to="/dashboard">Dasbor usaha</NavLink>
            {principal ? (
              <a className="nav-link" href="/.auth/logout?post_logout_redirect_uri=/">
                Keluar ({principal.userDetails || 'Akun'})
              </a>
            ) : (
              <a className="nav-link" href="/.auth/login/entra-external-id?post_login_redirect_uri=/dashboard">
                Masuk pemilik
              </a>
            )}
          </nav>

          <div className="header-controls">
            <button
              type="button"
              className="theme-toggle"
              onClick={toggleTheme}
              aria-pressed={theme === 'dark'}
              aria-label={theme === 'dark' ? 'Ganti ke tema terang' : 'Ganti ke tema gelap'}
            >
              {theme === 'dark' ? <SunIcon size={17} /> : <MoonIcon size={17} />}
              <span className="theme-toggle-label">{theme === 'dark' ? 'Terang' : 'Gelap'}</span>
            </button>

            <button
              ref={triggerRef}
              type="button"
              className="btn btn--secondary menu-trigger"
              aria-expanded={menuOpen}
              aria-controls="mobile-navigation-drawer"
              onClick={() => setMenuOpen(true)}
            >
              <MenuIcon size={18} />
              <span>Menu</span>
            </button>
          </div>
        </div>
      </header>

      {menuOpen && (
        <div className="mobile-drawer-backdrop">
          <button
            type="button"
            className="mobile-drawer-scrim"
            aria-label="Tutup menu navigasi"
            onClick={closeMenu}
          />
          <div
            id="mobile-navigation-drawer"
            className="mobile-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Menu navigasi"
          >
            <div className="mobile-drawer-head">
              <span className="wordmark">Jadwalin<span>.</span></span>
              <Button
                ref={closeButtonRef}
                variant="ghost"
                iconOnly
                aria-label="Tutup menu"
                onClick={closeMenu}
              >
                <CloseIcon size={20} />
              </Button>
            </div>

            <nav className="mobile-drawer-nav" aria-label="Navigasi seluler">
              <NavLink className="nav-link" to="/" end onClick={() => setMenuOpen(false)}>Cari layanan</NavLink>
              <NavLink className="nav-link" to="/pesanan" onClick={() => setMenuOpen(false)}>Cek pesanan</NavLink>
              <NavLink className="nav-link" to="/dashboard" onClick={() => setMenuOpen(false)}>Dasbor usaha</NavLink>
              <NavLink className="nav-link" to="/ketentuan" onClick={() => setMenuOpen(false)}>Syarat & ketentuan</NavLink>
              <NavLink className="nav-link" to="/privasi" onClick={() => setMenuOpen(false)}>Kebijakan privasi</NavLink>
              {principal ? (
                <a className="nav-link" href="/.auth/logout?post_logout_redirect_uri=/">
                  Keluar ({principal.userDetails || 'Akun'})
                </a>
              ) : (
                <a className="nav-link" href="/.auth/login/entra-external-id?post_login_redirect_uri=/dashboard">
                  Masuk pemilik usaha
                </a>
              )}
            </nav>
          </div>
        </div>
      )}

      {children}

      <footer className="site-footer">
        <div className="site-footer-inner">
          <div className="footer-brand">
            <Link className="wordmark" to="/" aria-label="Jadwalin, beranda">
              Jadwalin<span>.</span>
            </Link>
            <p>Pilot direktori dan pemesanan jadwal layanan lokal Jakarta dengan pembayaran terverifikasi Xendit.</p>
          </div>
          <nav className="footer-links" aria-label="Tautan bawah">
            <Link to="/pesanan">Cek pesanan</Link>
            <Link to="/dashboard">Untuk pemilik usaha</Link>
            <Link to="/ketentuan">Syarat & ketentuan</Link>
            <Link to="/privasi">Kebijakan privasi</Link>
          </nav>
        </div>
      </footer>
    </>
  );
}
