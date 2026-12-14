/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from "react";
import { Lock, Eye, EyeOff, X, AlertCircle, ArrowRight, Loader2, ShieldCheck } from "lucide-react";
import { signInWithPopup } from "firebase/auth";
import { auth, googleProvider } from "../firebase.ts";

interface AdminAuthModalProps {
  isOpen: boolean;
  onSuccess: () => void;
  onClose: () => void;
  currentPasswordHash: string;
}

export const AdminAuthModal: React.FC<AdminAuthModalProps> = ({
  isOpen,
  onSuccess,
  onClose,
  currentPasswordHash,
}) => {
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);

  if (!isOpen) return null;

  const MASTER_PASSWORD = "Diddlsah211!!@@";

  const handleGoogleLogin = async () => {
    setError(null);
    setIsGoogleLoading(true);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const email = result.user?.email || "";
      if (email && email.toLowerCase() !== "itsuen@gmail.com") {
        setError(
          `로그인된 계정(${email})은 허용된 관리자 이메일(itsuen@gmail.com)과 다릅니다. 관리자 권한이 설정된 계정으로 로그인해 주세요.`
        );
        return;
      }
      onSuccess();
    } catch (err: any) {
      const code = err?.code || "";
      if (code === "auth/popup-closed-by-user") {
        setError("Google 로그인 창이 닫혔습니다.");
      } else if (code === "auth/popup-blocked") {
        setError("브라우저에서 Google 로그인 팝업이 차단되었습니다. 팝업 차단을 허용한 뒤 다시 시도해 주세요.");
      } else if (code === "auth/unauthorized-domain") {
        const host = typeof window !== "undefined" ? window.location.hostname : "";
        setError(
          `현재 도메인(${host})이 Firebase 승인된 도메인에 등록되지 않았습니다. Firebase Console > Authentication > 설정 > 승인된 도메인에 추가하거나 아래 비밀번호로 접속하세요.`
        );
      } else {
        setError(`Google 로그인 실패 (${code || "error"}): ${err?.message || String(err)}`);
      }
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const handleSubmitPassword = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = password.trim();
    const expected = (currentPasswordHash || MASTER_PASSWORD).trim();

    if (trimmed === MASTER_PASSWORD || trimmed === expected) {
      setError(null);
      setPassword("");
      onSuccess();
    } else {
      setError("비밀번호가 일치하지 않습니다. 다시 입력해 주세요.");
    }
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 220,
        background: "rgba(0, 0, 0, 0.88)",
        backdropFilter: "blur(16px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "20px",
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: "420px",
          background: "#141414",
          border: "1px solid rgba(255, 255, 255, 0.2)",
          padding: "36px 32px",
          color: "#f1f1ee",
          boxShadow: "0 25px 60px rgba(0, 0, 0, 0.8)",
          position: "relative",
        }}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="닫기"
          style={{
            position: "absolute",
            top: "16px",
            right: "16px",
            background: "transparent",
            border: 0,
            color: "#888",
            cursor: "pointer",
            padding: "4px",
          }}
        >
          <X size={18} />
        </button>

        <div style={{ textAlign: "center", marginBottom: "24px" }}>
          <div
            style={{
              width: "48px",
              height: "48px",
              borderRadius: "50%",
              background: "rgba(255, 255, 255, 0.08)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              margin: "0 auto 16px",
              border: "1px solid rgba(255, 255, 255, 0.15)",
            }}
          >
            <Lock size={20} color="#f59e0b" />
          </div>
          <h2
            style={{
              fontSize: "18px",
              fontWeight: 500,
              letterSpacing: "-0.02em",
              margin: "0 0 6px",
            }}
          >
            LIGHTHOUSE 관리자 인증
          </h2>
          <p style={{ fontSize: "12px", color: "#888", margin: 0, lineHeight: 1.5 }}>
            클라우드 Firestore 실시간 저장을 위해
            <br />
            관리자 Google 계정 또는 비밀번호로 인증하세요.
          </p>
        </div>

        {error && (
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: "8px",
              background: "rgba(239, 68, 68, 0.15)",
              border: "1px solid rgba(239, 68, 68, 0.3)",
              color: "#fca5a5",
              fontSize: "12px",
              padding: "10px 14px",
              marginBottom: "18px",
              lineHeight: 1.5,
            }}
          >
            <AlertCircle size={15} style={{ flexShrink: 0, marginTop: "2px" }} />
            <span>{error}</span>
          </div>
        )}

        {/* Primary Google Cloud Admin Login */}
        <button
          type="button"
          disabled={isGoogleLoading}
          onClick={handleGoogleLogin}
          style={{
            width: "100%",
            background: "#f59e0b",
            color: "#000000",
            border: 0,
            padding: "12px 16px",
            fontSize: "13px",
            fontWeight: 800,
            letterSpacing: "0.02em",
            cursor: isGoogleLoading ? "wait" : "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "8px",
            marginBottom: "18px",
          }}
        >
          {isGoogleLoading ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
          <span>{isGoogleLoading ? "Google 인증 중..." : "Google 관리자 로그인 (클라우드 저장용)"}</span>
        </button>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "12px",
            marginBottom: "18px",
            color: "#666",
            fontSize: "11px",
          }}
        >
          <div style={{ flex: 1, height: "1px", background: "rgba(255,255,255,0.1)" }} />
          <span>또는 비밀번호 입력</span>
          <div style={{ flex: 1, height: "1px", background: "rgba(255,255,255,0.1)" }} />
        </div>

        <form onSubmit={handleSubmitPassword}>
          <div style={{ marginBottom: "16px" }}>
            <label
              style={{
                display: "block",
                fontSize: "11px",
                fontWeight: 600,
                letterSpacing: "0.08em",
                color: "#aaa",
                marginBottom: "8px",
              }}
            >
              관리자 비밀번호
            </label>
            <div style={{ position: "relative" }}>
              <input
                type={showPassword ? "text" : "password"}
                placeholder="비밀번호 입력"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError(null);
                }}
                style={{
                  width: "100%",
                  background: "#080808",
                  border: "1px solid rgba(255, 255, 255, 0.25)",
                  color: "#fff",
                  padding: "12px 42px 12px 14px",
                  fontSize: "14px",
                  outline: "none",
                  boxSizing: "border-box",
                }}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                style={{
                  position: "absolute",
                  right: "12px",
                  top: "50%",
                  transform: "translateY(-50%)",
                  background: "transparent",
                  border: 0,
                  color: "#777",
                  cursor: "pointer",
                  padding: 0,
                }}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            style={{
              width: "100%",
              background: "#ffffff",
              color: "#000000",
              border: 0,
              padding: "12px",
              fontSize: "13px",
              fontWeight: 800,
              letterSpacing: "0.08em",
              cursor: "pointer",
              transition: "opacity 0.2s",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "8px",
            }}
          >
            <span>비밀번호로 접속하기</span>
            <ArrowRight size={15} />
          </button>
        </form>
      </div>
    </div>
  );
};
