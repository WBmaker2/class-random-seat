"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Auth, getRedirectResult, onAuthStateChanged, User } from "firebase/auth";
import { CloudOperationToken, createCloudOperationGuard } from "@/lib/cloud-operation";
import { getFirebaseAuth, hasFirebaseConfig } from "@/lib/firebase/client";

type UseCloudAuthOptions = {
  onConnected?: () => void;
  onError?: (message: string) => void;
};

export function useCloudAuth({ onConnected, onError }: UseCloudAuthOptions = {}) {
  const [auth, setAuth] = useState<Auth | null>(null);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(hasFirebaseConfig);
  const operationGuardRef = useRef(createCloudOperationGuard());
  const onConnectedEvent = useEffectEvent(() => onConnected?.());
  const onErrorEvent = useEffectEvent((message: string) => onError?.(message));

  useEffect(() => {
    if (!hasFirebaseConfig) {
      return undefined;
    }

    let active = true;
    const operationGuard = createCloudOperationGuard();
    operationGuardRef.current = operationGuard;
    const nextAuth = getFirebaseAuth();
    if (!nextAuth) {
      void Promise.resolve().then(() => {
        if (active) {
          setAuthLoading(false);
        }
      });

      return () => {
        active = false;
        operationGuard.dispose();
      };
    }

    void Promise.resolve().then(() => {
      if (active) {
        setAuth(nextAuth);
      }
    });
    void getRedirectResult(nextAuth)
      .then((result) => {
        if (active && result?.user) {
          onConnectedEvent();
        }
      })
      .catch((error) => {
        if (active) {
          onErrorEvent(error instanceof Error ? error.message : "Sign-in failed.");
        }
      });

    const unsubscribe = onAuthStateChanged(nextAuth, (user) => {
      if (!active) {
        return;
      }

      operationGuard.setCurrentUser(user?.uid ?? null);
      setAuthUser(user);
      setAuthLoading(false);
    });

    return () => {
      active = false;
      operationGuard.dispose();
      unsubscribe();
    };
  }, []);

  return {
    auth,
    authLoading,
    authUser,
    beginCloudOperation: (uid: string) => operationGuardRef.current.begin(uid),
    invalidateCloudOperations: () => operationGuardRef.current.invalidate(),
    isCurrentCloudOperation: (token: CloudOperationToken) =>
      operationGuardRef.current.isCurrent(token),
  };
}
