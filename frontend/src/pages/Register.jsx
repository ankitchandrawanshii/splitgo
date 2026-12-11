import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useSignUp } from '@clerk/react';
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
    'Authentication failed. Please check your details and try again.'
  );
}

export default function Register() {
  const { signUp, fetchStatus } = useSignUp();
  const { login, syncWithBackend } = useAuth();
  const navigate = useNavigate();

  // Wizard step: 1 = Registration Form, 2 = OTP Verification
  const [step, setStep] = useState(1);
  const [authFlow, setAuthFlow] = useState('clerk'); // 'clerk' | 'splitgo_otp'
  const [verifyChannel, setVerifyChannel] = useState('phone'); // 'phone' | 'email'

  // Required SplitGo Registration Fields
  const [name, setName] = useState('');
  const [gender, setGender] = useState('female'); // 'female' | 'male'
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState(''); // Optional — phone-first registration
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [agreedTerms, setAgreedTerms] = useState(true);

  // OTP state
  const [otpCode, setOtpCode] = useState('');
  const [serverOtp, setServerOtp] = useState('');

  // UI feedback
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  const isBusy = loading || fetchStatus === 'fetching';

  const finalizeClerkAndRedirect = async () => {
    const { error: finErr } = await signUp.finalize({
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

  const startSplitGoPhoneOtpFallback = async (reasonMsg) => {
    setAuthFlow('splitgo_otp');
    setVerifyChannel('phone');
    setOtpCode('');
    setStep(2);
    try {
      const { data } = await api.post('/auth/send-otp', {
        identifier: phone.trim(),
        type: 'mobile',
      });
      if (data?.otp) setServerOtp(String(data.otp));
      setSuccess(
        `${reasonMsg ? reasonMsg + ' ' : ''}Verification OTP sent to ${formatPhoneE164(phone)}.`
      );
    } catch (err) {
      setError(err.response?.data?.message || 'Could not send phone OTP. Please make sure the backend server is running.');
    }
  };

  const triggerNextClerkVerificationStep = async () => {
    const unverified = signUp?.unverifiedFields || [];

    if (signUp?.status === 'complete') {
      await finalizeClerkAndRedirect();
      return;
    }

    if (unverified.includes('phone_number')) {
      const { error: smsErr } = await signUp.verifications.sendPhoneCode();
      if (smsErr) {
        // If Clerk SMS is not enabled for this country/plan, seamlessly switch to SplitGo Phone OTP
        await startSplitGoPhoneOtpFallback('Using SplitGo Phone OTP verification:');
        return;
      }
      setAuthFlow('clerk');
      setVerifyChannel('phone');
      setOtpCode('');
      setStep(2);
      setSuccess(`OTP sent to ${formatPhoneE164(phone)}. Enter the 6-digit SMS code.`);
      return;
    }

    if (unverified.includes('email_address')) {
      const { error: mailErr } = await signUp.verifications.sendEmailCode();
      if (mailErr) {
        setError(getClerkErrorMessage(mailErr));
        return;
      }
      setAuthFlow('clerk');
      setVerifyChannel('email');
      setOtpCode('');
      setStep(2);
      setSuccess(`OTP sent to ${email}. Enter the 6-digit email verification code.`);
      return;
    }

    if (signUp?.missingFields?.length > 0) {
      await startSplitGoPhoneOtpFallback('Completing via SplitGo Phone verification:');
    }
  };

  // Step 1: Register using Phone Number + Name + Gender (+ optional Email)
  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    const cleanName = name.trim();
    const e164Phone = formatPhoneE164(phone);
    const digitsCount = e164Phone.replace(/\D/g, '').length;

    if (!cleanName) return setError('Please enter your full name.');
    if (digitsCount < 10) return setError('Please enter a valid 10-digit mobile number.');
    if (password.length < 6) return setError('Password must be at least 6 characters.');
    if (!agreedTerms) return setError('Please agree to the Terms & Conditions.');

    const nameParts = cleanName.split(/\s+/);
    const firstName = nameParts[0];
    const lastName = nameParts.slice(1).join(' ');

    setLoading(true);
    try {
      if (signUp) {
        await signUp.reset();

        const payload = {
          phoneNumber: e164Phone,
          password,
          firstName,
          ...(lastName ? { lastName } : {}),
          legalAccepted: true,
          unsafeMetadata: {
            gender,
            phone: e164Phone,
            fullName: cleanName,
          },
        };

        if (email.trim()) {
          payload.emailAddress = email.trim();
        }

        const { error: signUpErr } = await signUp.password(payload);

        if (!signUpErr) {
          await triggerNextClerkVerificationStep();
          return;
        }

        const msg = getClerkErrorMessage(signUpErr);
        const lower = msg.toLowerCase();
        // If account already exists in Clerk, report directly; otherwise if Clerk config rejects phone-only / password policy / SMS region, continue with SplitGo Phone OTP
        if (lower.includes('taken') || lower.includes('already exists')) {
          setError(msg);
          return;
        }
        await startSplitGoPhoneOtpFallback('Using SplitGo Phone OTP verification:');
        return;
      }

      await startSplitGoPhoneOtpFallback('');
    } catch (err) {
      await startSplitGoPhoneOtpFallback('Using SplitGo Phone OTP verification:');
    } finally {
      setLoading(false);
    }
  };

  // Step 2: Verify OTP Code (Clerk or SplitGo Phone OTP)
  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    const code = otpCode.trim();
    if (!code) return setError('Please enter the 6-digit verification code.');

    setLoading(true);
    try {
      if (authFlow === 'splitgo_otp') {
        await api.post('/auth/verify-otp', {
          identifier: phone.trim(),
          otp: code,
          type: 'mobile',
        });

        const { data } = await api.post('/auth/register', {
          name: name.trim(),
          gender,
          phone: phone.trim(),
          email: email.trim(),
          password,
          role: 'rider',
          isPhoneVerified: true,
          isEmailVerified: Boolean(email.trim()),
        });

        login(data);
        navigate('/book');
        return;
      }

      const { error: verifyErr } =
        verifyChannel === 'phone'
          ? await signUp.verifications.verifyPhoneCode({ code })
          : await signUp.verifications.verifyEmailCode({ code });

      if (verifyErr) {
        setError(getClerkErrorMessage(verifyErr));
        return;
      }

      await triggerNextClerkVerificationStep();
    } catch (err) {
      setError(err.response?.data?.message || getClerkErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    setError('');
    setSuccess('');
    setLoading(true);
    try {
      if (authFlow === 'splitgo_otp') {
        const { data } = await api.post('/auth/send-otp', {
          identifier: phone.trim(),
          type: 'mobile',
        });
        if (data?.otp) setServerOtp(String(data.otp));
        setSuccess(`New OTP sent to ${formatPhoneE164(phone)}.`);
        return;
      }

      const { error: resendErr } =
        verifyChannel === 'phone'
          ? await signUp.verifications.sendPhoneCode()
          : await signUp.verifications.sendEmailCode();

      if (resendErr) {
        setError(getClerkErrorMessage(resendErr));
      } else {
        setSuccess(
          verifyChannel === 'phone'
            ? `New OTP sent to ${formatPhoneE164(phone)}`
            : `New OTP sent to ${email}`
        );
      }
    } catch (err) {
      setError(err.response?.data?.message || getClerkErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignUp = async () => {
    if (!signUp) return;
    setError('');
    const { error: ssoErr } = await signUp.sso({
      strategy: 'oauth_google',
      redirectUrl: '/book',
      redirectCallbackUrl: '/sso-callback',
      unsafeMetadata: { gender },
    });
    if (ssoErr) setError(getClerkErrorMessage(ssoErr));
  };

  return (
    <div className="min-h-screen relative flex items-center justify-center bg-[#070913] bg-cyber-mesh px-4 py-8 overflow-hidden font-sans text-slate-100">
      {/* Cyber Glow Orbs */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[520px] h-[520px] bg-cyan-500/10 rounded-full blur-[140px] pointer-events-none"></div>
      <div className="absolute bottom-10 right-10 w-[380px] h-[380px] bg-violet-600/10 rounded-full blur-[150px] pointer-events-none"></div>

      {/* Main Outer SplitGo Phone Container */}
      <div className="w-full max-w-[400px] bg-[#0c1222]/90 backdrop-blur-2xl border border-cyan-500/20 rounded-[38px] p-6 shadow-2xl relative z-10 space-y-5">
        {/* Back Link */}
        <div className="flex items-center justify-between pt-1">
          <Link to="/login" className="inline-flex items-center space-x-2 text-xs font-semibold text-slate-400 hover:text-cyan-300 transition-colors">
            <span>←</span>
            <span>Back to Sign In</span>
          </Link>
          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 rounded-full">
            Phone Signup
          </span>
        </div>

        {/* Inner Card Container */}
        <div className="bg-[#0e1628]/80 border border-slate-800/90 rounded-3xl p-6 shadow-xl space-y-4">
          <div>
            <h1 className="text-xl font-bold bg-gradient-to-r from-cyan-400 to-violet-400 bg-clip-text text-transparent tracking-tight">
              Create Account
            </h1>
            <p className="text-slate-400 text-xs mt-0.5">
              Register with your mobile number to share SplitGo rides.
            </p>
          </div>

          {error && (
            <div className="bg-rose-500/10 border border-rose-500/20 text-rose-400 p-3 rounded-xl text-xs space-y-1 leading-relaxed">
              <p>⚠️ {error}</p>
              {error.toLowerCase().includes('already') && (
                <Link to="/login" className="text-cyan-400 font-bold block underline">
                  Click here to Sign In →
                </Link>
              )}
            </div>
          )}

          {success && (
            <div className="bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 p-3 rounded-xl text-xs">
              <span>{success}</span>
            </div>
          )}

          {/* STEP 1: Custom SplitGo Registration Fields */}
          {step === 1 && (
            <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
              {/* Full Name */}
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-300">Full Name *</label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-500 pointer-events-none">
                    <svg className="w-4 h-4 text-cyan-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                    </svg>
                  </span>
                  <input
                    type="text"
                    placeholder="Ankit Chandrawanshi"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full bg-[#070b16] border border-slate-800 focus:border-cyan-400 text-slate-100 text-xs rounded-xl pl-10 pr-4 py-2.5 focus:outline-none transition-all placeholder:text-slate-600"
                    required
                  />
                </div>
              </div>

              {/* Gender Choice */}
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-300">Gender (For Women-Only Match) *</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setGender('female')}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold transition flex items-center justify-center space-x-1.5 ${
                      gender === 'female' ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300 shadow-md' : 'bg-[#070b16] border-slate-800 text-slate-400'
                    }`}
                  >
                    <span>👩 Female</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setGender('male')}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold transition flex items-center justify-center space-x-1.5 ${
                      gender === 'male' ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300 shadow-md' : 'bg-[#070b16] border-slate-800 text-slate-400'
                    }`}
                  >
                    <span>👨 Male</span>
                  </button>
                </div>
              </div>

              {/* Phone Number (Primary Required) */}
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-300">Contact / Mobile Number *</label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-500 pointer-events-none">
                    <svg className="w-4 h-4 text-cyan-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.94.725l.548 2.2a1 1 0 01-.321.988l-1.305.98a10.582 10.582 0 004.872 4.872l.98-1.305a1 1 0 01.988-.321l2.2.548a1 1 0 01.725.94V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                    </svg>
                  </span>
                  <input
                    type="tel"
                    placeholder="98765 43210 (or +91...)"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full bg-[#070b16] border border-slate-800 focus:border-cyan-400 text-slate-100 text-xs rounded-xl pl-10 pr-4 py-2.5 focus:outline-none transition-all placeholder:text-slate-600"
                    required
                  />
                </div>
              </div>

              {/* Email Address (Optional) */}
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-300">
                  Email Address <span className="text-slate-500">(Optional)</span>
                </label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-500 pointer-events-none">
                    <svg className="w-4 h-4 text-cyan-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                    </svg>
                  </span>
                  <input
                    type="email"
                    placeholder="name@example.com (optional)"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full bg-[#070b16] border border-slate-800 focus:border-cyan-400 text-slate-100 text-xs rounded-xl pl-10 pr-4 py-2.5 focus:outline-none transition-all placeholder:text-slate-600"
                  />
                </div>
              </div>

              {/* Password */}
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-300">Password *</label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-500 pointer-events-none">
                    <svg className="w-4 h-4 text-cyan-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                    </svg>
                  </span>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Minimum 6 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full bg-[#070b16] border border-slate-800 focus:border-cyan-400 text-slate-100 text-xs rounded-xl pl-10 pr-10 py-2.5 focus:outline-none transition-all placeholder:text-slate-600"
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

              {/* Terms Checkbox */}
              <div className="flex items-start space-x-2 pt-1">
                <input
                  type="checkbox"
                  id="terms"
                  checked={agreedTerms}
                  onChange={(e) => setAgreedTerms(e.target.checked)}
                  className="mt-0.5 rounded accent-cyan-400 border-slate-800 bg-[#070b16]"
                />
                <label htmlFor="terms" className="text-[11px] text-slate-400 leading-tight">
                  I agree to the <span className="text-cyan-400 hover:underline cursor-pointer">Terms & Conditions</span> and <span className="text-cyan-400 hover:underline cursor-pointer">Privacy Policy</span>.
                </label>
              </div>

              <div id="clerk-captcha" />

              {/* Register Button */}
              <button
                type="submit"
                disabled={isBusy}
                className="w-full bg-gradient-to-r from-cyan-500 via-teal-400 to-violet-500 hover:from-cyan-400 hover:to-violet-600 text-slate-950 font-black py-3 rounded-xl shadow-lg shadow-cyan-500/20 active:scale-[0.99] transition-all text-xs flex items-center justify-center space-x-1.5 mt-2 uppercase tracking-wider disabled:opacity-60"
              >
                <span>{isBusy ? 'Creating Account...' : 'Register with Phone'}</span>
                <span>📲</span>
              </button>

              <div className="relative flex py-1.5 items-center">
                <div className="flex-grow border-t border-slate-800"></div>
                <span className="flex-shrink mx-3 text-[10px] uppercase tracking-wider text-slate-500">or</span>
                <div className="flex-grow border-t border-slate-800"></div>
              </div>

              <button
                type="button"
                onClick={handleGoogleSignUp}
                disabled={isBusy}
                className="w-full bg-[#070b16] hover:bg-slate-900 border border-slate-800 text-slate-200 font-bold py-2.5 rounded-xl text-xs transition flex items-center justify-center space-x-2"
              >
                <span>Continue with Google</span>
              </button>
            </form>
          )}

          {/* STEP 2: OTP Verification */}
          {step === 2 && (
            <div className="space-y-4 pt-1">
              <p className="text-xs text-slate-300">
                {verifyChannel === 'phone' ? (
                  <>
                    Enter the 6-digit SMS OTP sent to <strong className="text-cyan-400">{formatPhoneE164(phone)}</strong>:
                  </>
                ) : (
                  <>
                    Enter the 6-digit OTP sent to <strong className="text-cyan-400">{email}</strong>:
                  </>
                )}
              </p>

              {serverOtp && (
                <div className="bg-gradient-to-r from-cyan-500/20 via-teal-500/10 to-transparent border border-cyan-400/40 rounded-2xl p-3.5 flex items-center justify-between shadow-lg">
                  <div className="flex items-center space-x-2.5">
                    <span className="text-xl">📲</span>
                    <div className="text-left">
                      <h5 className="text-[11px] font-bold text-cyan-300">Mobile SMS Received</h5>
                      <p className="text-[10px] text-slate-300">
                        OTP Code: <strong className="text-emerald-400 font-mono text-xs">{serverOtp}</strong>
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOtpCode(serverOtp)}
                    className="bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black px-3 py-1.5 rounded-xl text-[10px] transition shadow-md shrink-0 active:scale-95"
                  >
                    Auto-Fill ✨
                  </button>
                </div>
              )}

              <form onSubmit={handleVerifyOtp} className="space-y-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-300">6-Digit OTP Code</label>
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

                <div className="flex space-x-2">
                  <button
                    type="button"
                    onClick={handleResendOtp}
                    disabled={isBusy}
                    className="flex-1 bg-slate-900 border border-slate-800 hover:bg-slate-800 text-cyan-400 font-bold py-2.5 rounded-xl text-xs transition"
                  >
                    {isBusy ? 'Sending...' : '📲 Resend OTP'}
                  </button>
                  <button
                    type="submit"
                    disabled={isBusy}
                    className="flex-1 bg-gradient-to-r from-cyan-500 to-teal-400 text-slate-950 font-black py-2.5 rounded-xl text-xs uppercase tracking-wider"
                  >
                    {isBusy ? 'Verifying...' : 'Verify & Launch 🚀'}
                  </button>
                </div>
              </form>

              <button
                type="button"
                onClick={() => setStep(1)}
                className="w-full text-center text-xs text-slate-500 hover:text-white pt-1"
              >
                ← Edit Information
              </button>
            </div>
          )}
        </div>

        {/* Footer info */}
        <div className="text-center text-[11px] text-slate-500 pb-1">
          Persistent login session — stays signed in across reloads.
        </div>
      </div>
    </div>
  );
}
