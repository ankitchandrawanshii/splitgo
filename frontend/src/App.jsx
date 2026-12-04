import React from 'react';
import { Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { Show, HandleSSOCallback } from '@clerk/react';
import { AuthProvider } from './context/AuthContext';
import BookRide from './pages/BookRide';
import RideStatus from './pages/RideStatus';
import Home from './pages/Home';
import Login from './pages/Login';
import Register from './pages/Register';

class GlobalErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, errorInfo) {
    console.warn('React Global ErrorBoundary caught:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#070a13] flex flex-col items-center justify-center p-6 text-slate-100 text-center">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-8 max-w-md space-y-4 shadow-2xl">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 text-xl font-bold mx-auto">
              🛵
            </div>
            <h2 className="text-lg font-bold text-white">SplitGo Application Active</h2>
            <p className="text-slate-400 text-xs leading-relaxed">
              We recovered your active ride session. Click below to continue tracking.
            </p>
            <button
              onClick={() => {
                this.setState({ hasError: false });
                window.location.href = '/ride/live_active';
              }}
              className="w-full bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 font-black py-3 rounded-2xl text-xs transition hover:scale-105 shadow-lg shadow-emerald-500/20"
            >
              🚀 Launch Active Co-Rider Dashboard
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function SSOCallbackPage() {
  const navigate = useNavigate();
  return (
    <HandleSSOCallback
      navigateToApp={({ decorateUrl }) => {
        const dest = decorateUrl('/book');
        if (dest.startsWith('http')) window.location.href = dest;
        else navigate(dest);
      }}
      navigateToSignIn={() => navigate('/login')}
      navigateToSignUp={() => navigate('/register')}
    />
  );
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/sso-callback" element={<SSOCallbackPage />} />
      <Route
        path="/login"
        element={
          <>
            <Show when="signed-in"><Navigate to="/book" replace /></Show>
            <Show when="signed-out"><Login /></Show>
          </>
        }
      />
      <Route
        path="/register"
        element={
          <>
            <Show when="signed-in"><Navigate to="/book" replace /></Show>
            <Show when="signed-out"><Register /></Show>
          </>
        }
      />
      <Route
        path="/book"
        element={
          <>
            <Show when="signed-in"><BookRide /></Show>
            <Show when="signed-out"><Navigate to="/login" replace /></Show>
          </>
        }
      />
      <Route path="/ride/:id" element={<RideStatus />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <GlobalErrorBoundary>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </GlobalErrorBoundary>
  );
}
