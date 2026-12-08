"use client";

import { useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { LogIn, Mail, Lock, Sparkles, AlertCircle, ArrowRight } from "lucide-react";

export default function AuthModal({
  onCancel,
  defaultMode = "signin",
}: {
  onCancel?: () => void;
  defaultMode?: "signin" | "signup";
}) {
  const { loginWithGoogle, loginWithEmail, signupWithEmail, loading } = useAuth();
  const [isLogin, setIsLogin] = useState(defaultMode !== "signup");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      if (isLogin) {
        await loginWithEmail(email, password);
      } else {
        await signupWithEmail(email, password);
      }
      onCancel?.();
    } catch (err) {
      const errObj = err as Error;
      setError(errObj.message || "Authentication failed. Please check your credentials.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    setIsSubmitting(true);
    try {
      await loginWithGoogle();
      onCancel?.();
    } catch (err) {
      const errObj = err as Error;
      setError(errObj.message || "Google sign-in popup was closed or blocked.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/85 backdrop-blur-2xl z-[100] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#090b14] border border-white/15 rounded-3xl p-8 sm:p-10 shadow-2xl relative overflow-hidden">
        <div className="pointer-events-none absolute -top-24 -right-24 w-56 h-56 rounded-full bg-violet-600/20 blur-3xl" />
        <div className="relative z-10">
          <div className="flex items-center justify-between gap-4 mb-6">
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-violet-500/25 to-cyan-500/25 border border-violet-400/30 flex items-center justify-center">
                <Sparkles className="w-5 h-5 text-violet-300" />
              </div>
              <div>
                <h2 className="text-xl font-bold tracking-tight text-white">
                  {isLogin ? "Welcome back" : "Create account"}
                </h2>
                <p className="text-white/50 text-xs mt-0.5">Sign in required to access Al-Research-Assistant &amp; Meet Rooms</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 p-1 rounded-xl bg-white/[0.04] border border-white/10 mb-6 text-xs font-medium">
            <button
              type="button"
              onClick={() => {
                setIsLogin(true);
                setError(null);
              }}
              className={`py-2 rounded-lg transition-all ${
                isLogin ? "bg-white text-black font-semibold shadow-sm" : "text-white/60 hover:text-white"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setIsLogin(false);
                setError(null);
              }}
              className={`py-2 rounded-lg transition-all ${
                !isLogin ? "bg-white text-black font-semibold shadow-sm" : "text-white/60 hover:text-white"
              }`}
            >
              Sign Up
            </button>
          </div>

          {error && (
            <div className="mb-5 p-3.5 bg-red-500/10 border border-red-500/30 rounded-xl flex items-start gap-2.5 text-red-300 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <p className="leading-relaxed">{error}</p>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4 mb-6">
            <div className="relative">
              <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/40" />
              <input
                type="email"
                required
                placeholder="Email address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-black/40 border border-white/15 focus:border-blue-500 rounded-xl pl-11 pr-4 py-3.5 text-sm text-white outline-none placeholder:text-white/30"
              />
            </div>

            <div className="relative">
              <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/40" />
              <input
                type="password"
                required
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-black/40 border border-white/15 focus:border-blue-500 rounded-xl pl-11 pr-4 py-3.5 text-sm text-white outline-none placeholder:text-white/30"
              />
            </div>

            <button
              type="submit"
              disabled={loading || isSubmitting}
              className="w-full flex items-center justify-center gap-2 py-3.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl transition-all font-semibold text-xs uppercase tracking-wider disabled:opacity-50"
            >
              {isSubmitting ? "Signing in..." : isLogin ? "Sign In" : "Register"} <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="flex items-center gap-3 py-2 mb-5 text-white/30">
            <div className="h-px bg-white/10 flex-1" />
            <span className="text-[10px] uppercase tracking-widest">OR</span>
            <div className="h-px bg-white/10 flex-1" />
          </div>

          <div className="space-y-3">
            <button
              type="button"
              onClick={handleGoogle}
              disabled={loading || isSubmitting}
              className="w-full flex items-center justify-center gap-2.5 py-3.5 bg-white/10 hover:bg-white/15 border border-white/15 rounded-xl transition-all font-semibold text-xs text-white"
            >
              <LogIn className="w-4 h-4" /> Continue with Google
            </button>

            <button
              type="button"
              onClick={() => {
                setIsLogin(!isLogin);
                setError(null);
              }}
              className="w-full py-2 text-xs text-white/50 hover:text-white"
            >
              {isLogin ? "Need an account? Create one" : "Already have an account? Sign in"}
            </button>
          </div>

          {onCancel && (
            <div className="mt-4 pt-4 border-t border-white/10 text-center">
              <button
                type="button"
                onClick={onCancel}
                className="text-xs text-white/45 hover:text-white transition-colors"
              >
                Back to Home
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
