"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import * as syncService from "@/lib/syncService";

export type User = syncService.User;

interface AuthModalConfig {
  isOpen: boolean;
  reason?: string;
  onSuccess?: () => void;
}

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  authModalConfig: AuthModalConfig;
  openAuthModal: (reason?: string, onSuccess?: () => void) => void;
  closeAuthModal: () => void;
  login: (
    username: string,
    password: string,
    options?: { forceLogin?: boolean; evictSessionIds?: string[] }
  ) => Promise<syncService.LoginResult>;
  register: (username: string, password: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => void;
  syncDataNow: () => Promise<void>;
  updateProfile: (
    payload: syncService.UpdateProfilePayload
  ) => Promise<{ success: boolean; user?: User; message?: string; error?: string }>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(() => {
    if (typeof window !== "undefined") {
      return syncService.getUser();
    }
    return null;
  });
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      return syncService.checkAuthStatus();
    }
    return false;
  });
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [authModalConfig, setAuthModalConfig] = useState<AuthModalConfig>({
    isOpen: false,
  });

  const isInitialMount = useRef(true);

  // Validate session against server
  const validateSessionAndSync = useCallback(async (initial = false) => {
    if (typeof window === "undefined") return;
    const token = syncService.getAuthToken();

    if (!token) {
      // Ensure logged-out sessions never display leftover personal data from a previous account
      if (syncService.getDataOwner() || syncService.detectLocalData()) {
        syncService.clearDataOwner();
        syncService.clearLocalData({ keepLanguage: true });
      }
      setUser(null);
      setIsAuthenticated(false);
      setIsLoading(false);
      return;
    }

    if (initial) {
      setIsLoading(true);
    }

    // Safety timeout: Ensure initial isLoading is released within 3s max
    const safetyTimeout = setTimeout(() => {
      setIsLoading(false);
    }, 3000);

    try {
      const { valid, user: verifiedUser } = await syncService.validateSession();
      if (valid && verifiedUser) {
        setUser(verifiedUser);
        setIsAuthenticated(true);
        // Verify localStorage belongs strictly to this logged-in account; if not, wipe & download fresh
        if (syncService.getDataOwner() !== verifiedUser.id) {
          try {
            await syncService.downloadFromServer();
          } catch (syncErr) {
            console.error("Failed to sync account data on owner mismatch:", syncErr);
          }
        }
      } else {
        // Token was invalid or expired
        setUser(null);
        setIsAuthenticated(false);
      }
    } catch (err) {
      console.error("Auth validation error:", err);
      // Fallback: check local storage if offline
      const localUser = syncService.getUser();
      if (localUser && syncService.checkAuthStatus()) {
        setUser(localUser);
        setIsAuthenticated(true);
      } else {
        setUser(null);
        setIsAuthenticated(false);
      }
    } finally {
      clearTimeout(safetyTimeout);
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      validateSessionAndSync(true);
    }

    const handleStorageChange = () => {
      const token = syncService.getAuthToken();
      const currentUser = syncService.getUser();
      if (token && currentUser) {
        setUser(currentUser);
        setIsAuthenticated(true);
      } else {
        setUser(null);
        setIsAuthenticated(false);
      }
    };

    const handleSessionExpired = (event: Event) => {
      const customEvent = event as CustomEvent<{ message?: string }>;
      setUser(null);
      setIsAuthenticated(false);
      if (customEvent?.detail?.message) {
        setAuthModalConfig({
          isOpen: true,
          reason: customEvent.detail.message,
        });
      }
    };

    // Verify session when user returns to the tab (throttled to avoid redundant calls on rapid focus switches)
    let lastCheckAt = Date.now();
    const checkActiveSession = () => {
      if (!syncService.checkAuthStatus()) return;
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - lastCheckAt < 30_000) return;
      lastCheckAt = now;
      void syncService.validateSession();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        checkActiveSession();
      }
    };

    window.addEventListener("storage", handleStorageChange);
    window.addEventListener("auth-state-changed", handleStorageChange);
    window.addEventListener("auth-session-expired", handleSessionExpired);
    window.addEventListener("focus", checkActiveSession);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.removeEventListener("storage", handleStorageChange);
      window.removeEventListener("auth-state-changed", handleStorageChange);
      window.removeEventListener("auth-session-expired", handleSessionExpired);
      window.removeEventListener("focus", checkActiveSession);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [validateSessionAndSync]);

  const openAuthModal = useCallback((reason?: string, onSuccess?: () => void) => {
    setAuthModalConfig({
      isOpen: true,
      reason,
      onSuccess,
    });
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModalConfig((prev) => ({
      ...prev,
      isOpen: false,
    }));
  }, []);

  const syncDataNow = useCallback(async () => {
    if (syncService.checkAuthStatus()) {
      await syncService.downloadFromServer();
    }
  }, []);

  const login = useCallback(
    async (
      username: string,
      password: string,
      options?: { forceLogin?: boolean; evictSessionIds?: string[] }
    ) => {
      const result = await syncService.login(username, password, options);
      if (result.success) {
        const currentUser = syncService.getUser();
        setUser(currentUser);
        setIsAuthenticated(true);

        // Download strictly this user's data from database (previous user's local data was already cleared)
        try {
          await syncService.downloadFromServer();
        } catch (err) {
          console.error("Download after login error:", err);
        }

        window.dispatchEvent(new Event("auth-state-changed"));
      }
      return result;
    },
    []
  );

  const register = useCallback(async (username: string, password: string) => {
    const result = await syncService.register(username, password);
    if (result.success) {
      const currentUser = syncService.getUser();
      setUser(currentUser);
      setIsAuthenticated(true);
      // Do NOT upload previous device localStorage into a freshly registered account;
      // syncService.register() already wiped stale user data so the new user starts completely clean.
      window.dispatchEvent(new Event("auth-state-changed"));
    }
    return result;
  }, []);

  const logout = useCallback(() => {
    syncService.logout();
    setUser(null);
    setIsAuthenticated(false);
    setAuthModalConfig({ isOpen: false });
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("user-logged-out"));
      window.dispatchEvent(new Event("auth-state-changed"));
      // Full clean navigation to "/" so all page states, forms, and DOM inputs are completely cleared
      window.location.replace("/");
    }
  }, []);

  const updateProfile = useCallback(async (payload: syncService.UpdateProfilePayload) => {
    const result = await syncService.updateUserProfile(payload);
    if (result.success && result.user) {
      setUser(result.user);
    }
    return result;
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated,
        isLoading,
        authModalConfig,
        openAuthModal,
        closeAuthModal,
        login,
        register,
        logout,
        syncDataNow,
        updateProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
