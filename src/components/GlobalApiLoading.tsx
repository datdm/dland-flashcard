"use client";

import { useEffect, useState } from "react";
import FullScreenLoading from "./FullScreenLoading";

/**
 * Thanh loading thống nhất cho mọi request API (`/api/*`) và sự kiện đồng bộ
 * (`sync-loading-start` / `sync-loading-stop`). Hiển thị ngay khi kết nối & tải dữ liệu,
 * và tự thêm nút tải lại trang bên cạnh số giây nếu chờ quá 5 giây.
 * Thêm header `X-Silent-Loading: 1` vào request để bỏ qua (request nền).
 */
export default function GlobalApiLoading() {
  const [pending, setPending] = useState(0);
  const [syncLoading, setSyncLoading] = useState(false);

  useEffect(() => {
    const originalFetch = window.fetch;
    let syncSafetyTimer: ReturnType<typeof setTimeout> | null = null;

    const isTracked = (input: RequestInfo | URL, init?: RequestInit): boolean => {
      try {
        const headers = new Headers(
          init?.headers ?? (input instanceof Request ? input.headers : undefined)
        );
        if (headers.has("x-silent-loading")) return false;

        const rawUrl =
          typeof input === "string"
            ? input
            : input instanceof URL
              ? input.href
              : input.url;
        const url = new URL(rawUrl, window.location.origin);
        if (
          url.pathname.startsWith("/api/chat") ||
          url.pathname.startsWith("/api/translate") ||
          url.pathname.startsWith("/api/practice/generate") ||
          url.pathname.startsWith("/api/curriculum/activities")
        ) {
          return false;
        }
        return url.pathname.startsWith("/api/") || url.pathname.includes("/api/");
      } catch {
        return false;
      }
    };

    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      if (!isTracked(input, init)) return originalFetch(input, init);

      setPending((n) => n + 1);
      try {
        return await originalFetch(input, init);
      } finally {
        setPending((n) => Math.max(0, n - 1));
      }
    };

    const handleSyncStart = () => {
      setSyncLoading(true);
      if (syncSafetyTimer) clearTimeout(syncSafetyTimer);
      syncSafetyTimer = setTimeout(() => {
        setSyncLoading(false);
      }, 30000);
    };

    const handleSyncStop = () => {
      if (syncSafetyTimer) clearTimeout(syncSafetyTimer);
      setSyncLoading(false);
    };

    window.addEventListener("sync-loading-start", handleSyncStart);
    window.addEventListener("sync-loading-stop", handleSyncStop);

    return () => {
      window.fetch = originalFetch;
      if (syncSafetyTimer) clearTimeout(syncSafetyTimer);
      window.removeEventListener("sync-loading-start", handleSyncStart);
      window.removeEventListener("sync-loading-stop", handleSyncStop);
    };
  }, []);

  return (
    <FullScreenLoading
      show={pending > 0 || syncLoading}
      delayMs={150}
      reloadAfterMs={5000}
      title="Đang kết nối & tải dữ liệu..."
      subtitle="Hệ thống đang kết nối và tải dữ liệu từ máy chủ."
    />
  );
}
