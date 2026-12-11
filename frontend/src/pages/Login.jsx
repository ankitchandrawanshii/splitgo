import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useSignIn } from '@clerk/react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';

function formatPhoneE164(raw) {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('+')) {
    return '+' + trimmed.slice(1).replace(/\D/g, '');
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  return `+${digits}`;
}

function getClerkErrorMessage(err) {
  if (!err) return '';
  return (
    err?.errors?.[0]?.longMessage ||
    err?.errors?.[0]?.message ||
    err?.message ||
    'Invalid credentials. Please try again.'
  );
}

export default function Login() {
  const { signIn, fetchStatus } = useSignIn();
  const { login, syncWithBackend } = useAuth();
  const navigate = useNavigate();

  const [loginMode, setLoginMode] = useState('phone'); // 'phone' | 'email'
  const [useOtpLogin, setUseOtpLogin] = useState(false);
  const [otpFlow, setOtpFlow] = useState('clerk'); // 'clerk' | 'splitgo_otp'
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [serverOtp, setServerOtp] = useState('');

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(false);

  const isBusy = loading || fetchStatus === 'fetching';

  const finalizeClerkAndRedirect = async () => {
    const { error: finErr } = await signIn.finalize({
      navigate: ({ decorateUrl }) => {
        const dest = decorateUrl('/book');
        if (dest.startsWith('http')) {
          window.location.href = dest;
        } else {
          navigate(dest);
        }
      },
    });

    if (finErr) {
      setError(getClerkErrorMessage(finErr));
      return;
    }

    await syncWithBackend?.();
    navigate('/book');
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setInfo('');

    const formattedId =
      loginMode === 'phone' ? formatPhoneE164(identifier) : identifier.trim();

    setLoading(true);
    try {
      // 1. Try Clerk Sign In first if loaded
      if (signIn) {
        await signIn.reset();
        const { error: signInErr } = await signIn.password({
          identifier: formattedId,
          password,
        });

        if (!signInErr) {
          if (signIn.status === 'complete') {
            await finalizeClerkAndRedirect();
            return;
          }
          if (signIn.status === 'needs_second_factor' || signIn.status === 'needs_client_trust') {
            const { error: codeErr } =
              loginMode === 'phone'
                ? await signIn.mfa.sendPhoneCode()
                : await signIn.mfa.sendEmailCode();
            if (!codeErr) {
              setOtpFlow('clerk');
              setUseOtpLogin(true);
              setOtpSent(true);
              setInfo('Security verification required. Enter the 6-digit code sent to you.');
              return;
            }
          }
        }
      }

      // 2. Fallback to SplitGo Backend MongoDB Login (keeps persistent 7-day JWT session)
      const payload =
        loginMode === 'phone'
          ? { phone: identifier.trim(), password }
          : { email: identifier.trim(), password };
      const { data } = await api.post('/auth/login', payload);
      login(data);
      navigate('/book');
    } catch (err) {
      setError(err.response?.data?.message || 'Invalid phone/email or password. Please check and try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleSendOtp = async (e) => {
    e.preventDefault();
    setError('');
    setInfo('');

    if (!identifier.trim()) return setError('Please enter your mobile number or email.');

    setLoading(true);
    try {
      if (signIn) {
        await signIn.reset();
        const formattedId =
          loginMode === 'phone' ? formatPhoneE164(identifier) : identifier.trim();

        const { error: sendErr } =
          loginMode === 'phone'
            ? await signIn.phoneCode.sendCode({ phoneNumber: formattedId })
            : await signIn.emailCode.sendCode({ emailAddress: formattedId });

        if (!sendErr) {
          setOtpFlow('clerk');
          setOtpSent(true);
          setInfo(`6-digit OTP sent to ${formattedId}.`);
          return;
        }
      }

      // Fallback to SplitGo OTP dispatch
      const { data } = await api.post('/auth/send-otp', {
        identifier: identifier.trim(),
        type: loginMode === 'phone' ? 'mobile' : 'email',
      });
      if (data?.otp) setServerOtp(String(data.otp));
      setOtpFlow('splitgo_otp');
      setOtpSent(true);
      setInfo(`6-digit OTP sent to ${identifier.trim()}.`);
    } catch (err) {
      setError(err.response?.data?.message || getClerkErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError('');
    if (!otpCode.trim()) return setError('Enter the 6-digit OTP code.');

    setLoading(true);
    try {
      if (otpFlow === 'splitgo_otp') {
        await api.post('/auth/verify-otp', {
          identifier: identifier.trim(),
          otp: otpCode.trim(),
          type: loginMode === 'phone' ? 'mobile' : 'email',
        });
        const payload =
          loginMode === 'phone'
            ? { phone: identifier.trim(), password: password || 'otp_verified' }
            : { email: identifier.trim(), password: password || 'otp_verified' };
        try {
          const { data } = await api.post('/auth/login', payload);
          login(data);
        } catch (loginErr) {
          setError('Phone verified, please sign in with your password.');
          setUseOtpLogin(false);
          return;
        }
        navigate('/book');
        return;
      }

      let verifyErr = null;
      if (signIn.status === 'needs_second_factor' || signIn.status === 'needs_client_trust') {
        const res =
          loginMode === 'phone'
            ? await signIn.mfa.verifyPhoneCode({ code: otpCode.trim() })
            : await signIn.mfa.verifyEmailCode({ code: otpCode.trim() });
        verifyErr = res.error;
      } else {
        const res =
          loginMode === 'phone'
            ? await signIn.phoneCode.verifyCode({ code: otpCode.trim() })
            : await signIn.emailCode.verifyCode({ code: otpCode.trim() });
        verifyErr = res.error;
      }

      if (verifyErr) {
        setError(getClerkErrorMessage(verifyErr));
        return;
      }

      if (signIn.status === 'complete') {
        await finalizeClerkAndRedirect();
      } else {
        setError('Verification incomplete. Please try again.');
      }
    } catch (err) {
      setError(err.response?.data?.message || getClerkErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (!signIn) return;
    setError('');
    const { error: ssoErr } = await signIn.sso({
      strategy: 'oauth_google',
      redirectUrl: '/book',
      redirectCallbackUrl: '/sso-callback',
    });
    if (ssoErr) setError(getClerkErrorMessage(ssoErr));
  };

  return (
    <div className="min-h-screen relative flex items-center justify-center bg-[#070913] bg-cyber-mesh px-4 py-8 overflow-hidden font-sans text-slate-100">
      {/* Cyber Glow Orbs */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[520px] h-[520px] bg-cyan-500/10 rounded-full blur-[140px] pointer-events-none"></div>
      <div className="absolute bottom-10 right-10 w-[380px] h-[380px] bg-violet-600/10 rounded-full blur-[150px] pointer-events-none"></div>

      {/* Main Outer SplitGo Phone Container */}
      <div className="w-full max-w-[400px] bg-[#0c1222]/90 backdrop-blur-2xl border border-cyan-500/20 rounded-[38px] p-6 shadow-2xl relative z-10 space-y-6">
        {/* Brand Header */}
        <div className="text-center pt-2">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-br from-cyan-500/20 via-teal-500/20 to-violet-600/20 border border-cyan-400/30 text-cyan-400 mb-3 shadow-lg shadow-cyan-500/10">
            <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
          </div>
          <h1 className="text-2xl font-black tracking-tight bg-gradient-to-r from-cyan-400 via-teal-300 to-violet-400 bg-clip-text text-transparent">
            SplitGo
          </h1>
          <p className="text-slate-400 text-xs mt-1 font-medium">Short rides, more vibes</p>
        </div>

        {/* Inner Card Container */}
        <div className="bg-[#0e1628]/80 border border-slate-800/90 rounded-3xl p-6 shadow-xl space-y-5">
          <h2 className="text-base font-bold text-center text-white tracking-tight">
            Sign In to Account
          </h2>

          {/* Toggle Switch: Phone (Default) vs Email */}
          <div className="bg-[#070b16] p-1 rounded-2xl flex items-center border border-slate-800/80">
            <button
              type="button"
              onClick={() => {
                setLoginMode('phone');
                setIdentifier('');
                setOtpSent(false);
                setServerOtp('');
                setError('');
              }}
              className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center space-x-1.5 ${
                loginMode === 'phone'
                  ? 'bg-gradient-to-r from-cyan-500 to-teal-400 text-slate-950 shadow-md font-extrabold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <span>📞</span>
              <span>Phone</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setLoginMode('email');
                setIdentifier('');
                setOtpSent(false);
                setServerOtp('');
                setError('');
              }}
              className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center space-x-1.5 ${
                loginMode === 'email'
                  ? 'bg-gradient-to-r from-cyan-500 to-teal-400 text-slate-950 shadow-md font-extrabold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <span>✉️</span>
              <span>Email</span>
            </button>
          </div>

          {info && (
            <div className="bg-cyan-500/10 border border-cyan-500/20 text-cyan-300 p-3 rounded-xl text-xs">
              {info}
            </div>
          )}

          {serverOtp && (
            <div className="bg-gradient-to-r from-cyan-500/20 via-teal-500/10 to-transparent border border-cyan-400/40 rounded-2xl p-3 flex items-center justify-between">
              <div className="text-left">
                <h5 className="text-[11px] font-bold text-cyan-300">OTP Received</h5>
                <p className="text-[10px] text-slate-300">
                  Code: <strong className="text-emerald-400 font-mono text-xs">{serverOtp}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOtpCode(serverOtp)}
                className="bg-cyan-500 text-slate-950 font-black px-3 py-1 rounded-xl text-[10px]"
              >
                Auto-Fill
              </button>
            </div>
          )}

          {error && (
            <div className="bg-rose-500/10 border border-rose-500/20 text-rose-400 p-3 rounded-xl text-xs flex items-center space-x-2">
              <span>⚠️ {error}</span>
            </div>
          )}

          {!useOtpLogin ? (
            <form onSubmit={handlePasswordSubmit} className="space-y-4">
              {/* Identifier */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300">
                  {loginMode === 'phone' ? 'Mobile Number' : 'Email Address'}
                </label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-500 pointer-events-none">
                    {loginMode === 'email' ? (
                      <svg className="w-4 h-4 text-cyan-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                      </svg>
                    ) : (
                      <svg className="w-4 h-4 text-cyan-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.94.725l.548 2.2a1 1 0 01-.321.988l-1.305.98a10.582 10.582 0 004.872 4.872l.98-1.305a1 1 0 01.988-.321l2.2.548a1 1 0 01.725.94V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                      </svg>
                    )}
                  </span>
                  <input
                    type={loginMode === 'email' ? 'email' : 'tel'}
                    placeholder={loginMode === 'email' ? 'name@example.com' : 'e.g. 9876543210'}
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    className="w-full bg-[#070b16] border border-slate-800 focus:border-cyan-400 text-slate-100 text-xs rounded-xl pl-10 pr-4 py-3 focus:outline-none focus:ring-1 focus:ring-cyan-500/30 transition-all placeholder:text-slate-600"
                    required
                  />
                </div>
              </div>

              {/* Password */}
              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <label className="text-xs font-medium text-slate-300">Password</label>
                  <button
                    type="button"
                    onClick={() => {
                      setUseOtpLogin(true);
                      setOtpSent(false);
                      setError('');
                    }}
                    className="text-[11px] text-cyan-400 hover:text-cyan-300 transition-colors font-medium"
                  >
                    Use OTP Instead →
                  </button>
                </div>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-500 pointer-events-none">
                    <svg className="w-4 h-4 text-cyan-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                    </svg>
                  </span>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full bg-[#070b16] border border-slate-800 focus:border-cyan-400 text-slate-100 text-xs rounded-xl pl-10 pr-10 py-3 focus:outline-none focus:ring-1 focus:ring-cyan-500/30 transition-all placeholder:text-slate-600"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-500 hover:text-slate-300"
                  >
                    <span className="text-xs">{showPassword ? '🙈' : '👁️'}</span>
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isBusy}
                className="w-full bg-gradient-to-r from-cyan-500 via-teal-400 to-violet-500 hover:from-cyan-400 hover:to-violet-600 text-slate-950 font-black py-3.5 rounded-xl shadow-lg shadow-cyan-500/20 active:scale-[0.99] transition-all text-xs flex items-center justify-center space-x-2 mt-2 uppercase tracking-wider disabled:opacity-60"
              >
                <span>{isBusy ? 'Signing in...' : 'Sign In ➜'}</span>
              </button>
            </form>
          ) : (
            <form onSubmit={otpSent ? handleVerifyOtp : handleSendOtp} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300">
                  {loginMode === 'phone' ? 'Mobile Number' : 'Email Address'}
                </label>
                <input
                  type={loginMode === 'email' ? 'email' : 'tel'}
                  placeholder={loginMode === 'email' ? 'name@example.com' : 'e.g. 9876543210'}
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="w-full bg-[#070b16] border border-slate-800 focus:border-cyan-400 text-slate-100 text-xs rounded-xl px-4 py-3 focus:outline-none"
                  required
                />
              </div>

              {otpSent && (
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-300">Enter 6-Digit OTP</label>
                  <input
                    type="text"
                    maxLength={6}
                    placeholder="••••••"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    className="w-full bg-[#070b16] border border-slate-800 text-center tracking-[6px] text-lg font-bold text-white py-3 rounded-xl focus:outline-none focus:border-cyan-400"
                    required
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={isBusy}
                className="w-full bg-gradient-to-r from-cyan-500 via-teal-400 to-violet-500 text-slate-950 font-black py-3.5 rounded-xl text-xs uppercase tracking-wider"
              >
                {isBusy ? 'Please wait...' : otpSent ? 'Verify & Sign In ➜' : 'Send OTP 📲'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setUseOtpLogin(false);
                  setOtpSent(false);
                  setError('');
                }}
                className="w-full text-center text-xs text-slate-400 hover:text-cyan-300"
              >
                ← Back to Password Sign In
              </button>
            </form>
          )}

          <div id="clerk-captcha" />

          <div className="relative flex py-1 items-center">
            <div className="flex-grow border-t border-slate-800"></div>
            <span className="flex-shrink mx-3 text-[10px] uppercase tracking-wider text-slate-500">or</span>
            <div className="flex-grow border-t border-slate-800"></div>
          </div>

          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={isBusy}
            className="w-full bg-[#070b16] hover:bg-slate-900 border border-slate-800 text-slate-200 font-bold py-2.5 rounded-xl text-xs transition flex items-center justify-center space-x-2"
          >
            <span>Continue with Google</span>
          </button>
        </div>

        {/* Footer link */}
        <div className="text-center text-xs text-slate-400 pb-2 space-y-1">
          <p>Don&apos;t have an account?</p>
          <Link to="/register" className="inline-flex items-center space-x-1 text-cyan-400 hover:text-cyan-300 font-bold transition-colors">
            <span>Create Account (Name, Phone & Gender)</span>
            <span>➜</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
