import React, { useState } from 'react';
import { UtensilsCrossed, User, Lock, LogIn, Languages } from 'lucide-react';
import { api } from '../api';
import { getDict } from '../i18n';

export default function LoginPage({ lang, onLogin, onToggleLang }) {
  const d = getDict(lang);
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    // اقرأ من النموذج مباشرة (يدعم تعبئة المتصفح التلقائية)
    const form = e.currentTarget;
    const fd = new FormData(form);
    const userVal = String(fd.get('username') || username || '').trim();
    const passVal = String(fd.get('password') || password || '');

    if (!userVal || !passVal) {
      setError(d.loginRequired);
      return;
    }

    setLoading(true);
    try {
      const result = await api.login(userVal, passVal);
      onLogin(result);
    } catch (err) {
      setError(err.message || d.loginError);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-lang">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onToggleLang}>
            <Languages size={15} />
            {lang === 'ar' ? d.english : d.arabic}
          </button>
        </div>

        <div className="login-brand">
          <div className="brand-icon login-brand-icon">
            <UtensilsCrossed size={28} />
          </div>
          <h1>{d.brandFull}</h1>
          <p>{d.loginSubtitle}</p>
        </div>

        <form className="login-form" onSubmit={handleSubmit} autoComplete="on">
          <label className="field">
            <span>{d.username}</span>
            <div className="input-icon-wrap">
              <User size={16} className="input-icon" />
              <input
                name="username"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="admin"
                disabled={loading}
              />
            </div>
          </label>

          <label className="field">
            <span>{d.password}</span>
            <div className="input-icon-wrap">
              <Lock size={16} className="input-icon" />
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="admin123"
                disabled={loading}
              />
            </div>
          </label>

          {error && <div className="login-error">{error}</div>}

          <button type="submit" className="btn btn-primary login-submit" disabled={loading}>
            <LogIn size={16} />
            {loading ? d.loggingIn : d.loginBtn}
          </button>
        </form>

        <div className="login-hint">
          {lang === 'ar'
            ? 'المدير: admin / admin123 — الكاشير: cashier / cashier123'
            : 'Admin: admin / admin123 — Cashier: cashier / cashier123'}
        </div>
      </div>
    </div>
  );
}
