import React, { useEffect, useState, useCallback } from 'react';
import {
  LayoutDashboard,
  MonitorSmartphone,
  Receipt,
  ShoppingCart,
  Package,
  ClipboardCheck,
  ChefHat,
  BarChart3,
  UtensilsCrossed,
  Settings,
  LogOut,
  Languages,
  Users
} from 'lucide-react';
import { api, getToken, setToken } from './api';
import { getLang, setLang, applyDocumentLang, getDict } from './i18n';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import PosPage from './pages/PosPage';
import OrdersPage from './pages/OrdersPage';
import PurchasesPage from './pages/PurchasesPage';
import InventoryPage from './pages/InventoryPage';
import StocktakePage from './pages/StocktakePage';
import RecipesCostingPage from './pages/RecipesCostingPage';
import FinanceReportsPage from './pages/FinanceReportsPage';
import SettingsDataPage from './pages/SettingsDataPage';
import UsersPage from './pages/UsersPage';

const NAV_IDS = [
  { id: 'dashboard', icon: LayoutDashboard },
  { id: 'pos', icon: MonitorSmartphone },
  { id: 'orders', icon: Receipt },
  { id: 'purchases', icon: ShoppingCart },
  { id: 'inventory', icon: Package },
  { id: 'stocktake', icon: ClipboardCheck },
  { id: 'recipes', icon: ChefHat },
  { id: 'finance', icon: BarChart3 },
  { id: 'settings', icon: Settings },
  { id: 'users', icon: Users }
];

function canView(user, screen) {
  const level = (user && user.permissions && user.permissions[screen]) || 'none';
  return level === 'view' || level === 'edit';
}

function firstAllowed(user) {
  for (const item of NAV_IDS) {
    if (canView(user, item.id)) return item.id;
  }
  return 'dashboard';
}

export default function App() {
  const [lang, setLangState] = useState(() => getLang());
  const [authChecked, setAuthChecked] = useState(false);
  const [user, setUser] = useState(null);
  const [page, setPage] = useState('dashboard');
  const [uiFs, setUiFs] = useState(() => {
    try { return Number(localStorage.getItem('nova_fs')) || 11; } catch { return 11; }
  });
  useEffect(() => {
    document.documentElement.style.setProperty('--fs', `${uiFs}px`);
    try { localStorage.setItem('nova_fs', String(uiFs)); } catch { /* ignore */ }
  }, [uiFs]);
  const [lowStockCount, setLowStockCount] = useState(0);

  const d = getDict(lang);

  useEffect(() => {
    applyDocumentLang(lang);
  }, [lang]);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setAuthChecked(true);
      return;
    }
    api.me()
      .then((res) => {
        setUser(res.user);
        setPage((prev) => (canView(res.user, prev) ? prev : firstAllowed(res.user)));
      })
      .catch(() => {
        setToken('');
        setUser(null);
      })
      .finally(() => setAuthChecked(true));
  }, []);

  useEffect(() => {
    if (!user) return;
    api.getDashboard()
      .then((data) => setLowStockCount(data.low_stock_count || 0))
      .catch(() => {});
  }, [page, user]);

  const handleLogin = useCallback((result) => {
    setToken(result.token);
    setUser(result.user);
    setPage(firstAllowed(result.user));
  }, []);

  const handleLogout = useCallback(async () => {
    try {
      await api.logout();
    } catch (e) {
      // ignore
    }
    setToken('');
    setUser(null);
    setPage('dashboard');
  }, []);

  const toggleLang = useCallback(() => {
    const next = lang === 'ar' ? 'en' : 'ar';
    setLang(next);
    setLangState(next);
  }, [lang]);

  if (!authChecked) {
    return (
      <div className="login-page">
        <div className="login-card" style={{ textAlign: 'center', padding: 40 }}>
          <div className="brand-icon login-brand-icon" style={{ margin: '0 auto 12px' }}>
            <UtensilsCrossed size={28} />
          </div>
          <div style={{ fontWeight: 700 }}>{d.loading}</div>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginPage
        lang={lang}
        onLogin={handleLogin}
        onToggleLang={toggleLang}
      />
    );
  }

  const navItems = NAV_IDS
    .filter((item) => canView(user, item.id))
    .map((item) => ({
      ...item,
      label: (d.nav && d.nav[item.id]) || item.id
    }));
  const currentNav = navItems.find((n) => n.id === page) || navItems[0] || { id: page, label: page };

  function renderPage() {
    if (!canView(user, page)) {
      return (
        <div className="card" style={{ padding: 24, textAlign: 'center' }}>
          <div style={{ fontWeight: 700, marginBottom: 8 }}>
            {(d && d.noAccess) || 'No access'}
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setPage(firstAllowed(user))}
          >
            Back
          </button>
        </div>
      );
    }
    if (page === 'dashboard') return <DashboardPage onNavigate={setPage} />;
    if (page === 'pos') return <PosPage />;
    if (page === 'orders') return <OrdersPage />;
    if (page === 'purchases') return <PurchasesPage />;
    if (page === 'inventory') return <InventoryPage />;
    if (page === 'stocktake') return <StocktakePage />;
    if (page === 'recipes') return <RecipesCostingPage />;
    if (page === 'finance') return <FinanceReportsPage />;
    if (page === 'settings') {
      return (
        <SettingsDataPage
          onDataChanged={() => {
            api.getDashboard()
              .then((data) => setLowStockCount(data.low_stock_count || 0))
              .catch(() => {});
          }}
        />
      );
    }
    if (page === 'users') return <UsersPage currentUser={user} />;
    return null;
  }

  return (
    <div className="app-shell">
      <aside className="sidebar no-print">
        <div className="sidebar-brand">
          <div className="brand-icon">
            <UtensilsCrossed size={22} />
          </div>
          <div>
            <div style={{ fontWeight: 800, fontSize: 13.5 }}>{d.brandFull}</div>
            <div style={{ fontSize: 10, color: '#94a3b8' }}>{d.brandSubtitle}</div>
          </div>
        </div>

        <nav className="sidebar-nav">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={page === item.id ? 'nav-btn active' : 'nav-btn'}
                onClick={() => setPage(item.id)}
              >
                <Icon size={18} />
                <span>{item.label}</span>
                {item.id === 'inventory' && lowStockCount > 0 ? (
                  <span className="nav-badge">{lowStockCount}</span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer compact">
          <div className="sidebar-user-row">
            <span className="sidebar-user-name" title={user.role}>
              {user.display_name || user.username}
            </span>
            <div className="sidebar-icon-actions">
              <button type="button" className="icon-btn" onClick={toggleLang} title={d.language}>
                <Languages size={14} />
                <span>{lang === 'ar' ? 'EN' : 'AR'}</span>
              </button>
              <button type="button" className="icon-btn" onClick={handleLogout} title={d.logout}>
                <LogOut size={14} />
              </button>
            </div>
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar no-print">
          <h1 className="topbar-title">{currentNav.label}</h1>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <div style={{ display: 'flex', gap: 4, alignItems: 'center' }} title="حجم الخط">
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setUiFs((v) => Math.max(9, v - 0.5))} disabled={uiFs <= 9} aria-label="تصغير الخط">A−</button>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setUiFs((v) => Math.min(15, v + 0.5))} disabled={uiFs >= 15} aria-label="تكبير الخط">A+</button>
            </div>
            {page !== 'pos' && canView(user, 'pos') ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setPage('pos')}
              >
                <MonitorSmartphone size={15} /> {d.quickPos}
              </button>
            ) : null}
          </div>
        </header>

        <div className="content-wrap">
          {renderPage()}
        </div>
      </main>
    </div>
  );
}
