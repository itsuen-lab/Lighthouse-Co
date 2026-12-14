/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { initializeApp, getApps, getApp, FirebaseApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, Auth } from "firebase/auth";
import { getFirestore, Firestore, doc, getDocFromServer } from "firebase/firestore";
import firebaseAppletConfig from "../firebase-applet-config.json";

interface FirebaseAppletConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
  measurementId?: string;
  firestoreDatabaseId?: string;
}

export const firebaseConfig: FirebaseAppletConfig = firebaseAppletConfig as FirebaseAppletConfig;

let appInstance: FirebaseApp;
let dbInstance: Firestore;
let authInstance: Auth;

try {
  appInstance = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
  dbInstance = firebaseConfig.firestoreDatabaseId
    ? getFirestore(appInstance, firebaseConfig.firestoreDatabaseId)
    : getFirestore(appInstance);
  authInstance = getAuth(appInstance);
} catch (error) {
  console.warn("Firebase initial setup caught (re-trying safely):", error);
  appInstance = initializeApp(firebaseConfig);
  dbInstance = firebaseConfig.firestoreDatabaseId
    ? getFirestore(appInstance, firebaseConfig.firestoreDatabaseId)
    : getFirestore(appInstance);
  authInstance = getAuth(appInstance);
}

export const app = appInstance!;
export const db = dbInstance!;
export const auth = authInstance!;
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

async function testConnection() {
  if (!db) return;
  try {
    await getDocFromServer(doc(db, "test", "connection"));
  } catch (error) {
    if (error instanceof Error && error.message.includes("the client is offline")) {
      console.error("Please check your Firebase configuration.");
    }
  }
}
testConnection();

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid ?? null,
      email: auth?.currentUser?.email ?? null,
      emailVerified: auth?.currentUser?.emailVerified ?? null,
      isAnonymous: auth?.currentUser?.isAnonymous ?? null,
      tenantId: auth?.currentUser?.tenantId ?? null,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function formatFirestoreErrorForUser(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    const msg = parsed.error || raw;
    if (msg.includes("Missing or insufficient permissions") || msg.includes("permission-denied")) {
      if (!auth?.currentUser) {
        return "Google 관리자(itsuen@gmail.com) 로그인이 되어 있지 않습니다. [Google 연결] 후 저장해 주세요.";
      }
      const email = auth.currentUser.email || "(이메일 없음)";
      if (email.toLowerCase() !== "itsuen@gmail.com") {
        return `현재 계정(${email})에는 쓰기 권한이 없습니다. itsuen@gmail.com 계정으로 다시 로그인해 주세요.`;
      }
      return `Firestore 쓰기 권한이 거부되었습니다 (${email}). Firebase Console Firestore 규칙을 확인해 주세요.`;
    }
    if (msg.includes("Quota exceeded")) {
      return "Firestore 일일 무료 할당량이 초과되었습니다.";
    }
    return msg;
  } catch {
    if (raw.includes("Missing or insufficient permissions") || raw.includes("permission-denied")) {
      if (!auth?.currentUser) {
        return "Google 관리자(itsuen@gmail.com) 로그인이 되어 있지 않습니다. [Google 연결] 후 저장해 주세요.";
      }
      return `Firestore 접근 권한이 거부되었습니다 (${auth.currentUser.email || "미인증"}).`;
    }
    return raw;
  }
}
