import { getAuthToken } from "@/lib/syncService";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

export interface AdminDeviceSession {
  id: string;
  sessionId: string;
  deviceId: string | null;
  deviceName: string;
  deviceType: string;
  browser: string;
  os: string;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
}

export interface AdminUser {
  id: string;
  username: string;
  createdAt: string;
  lastSyncAt: string | null;
  isAdmin: boolean;
  isLocked: boolean;
  activeDeviceCount?: number;
  activeLanguage: string;
  vocabLearnedCount: number;
  grammarLearnedCount: number;
  kanjiLearnedCount: number;
  notebookCount: number;
}

export interface AdminUserDetail {
  maxDevices?: number;
  sessions?: AdminDeviceSession[];
  user: {
    id: string;
    username: string;
    createdAt: string;
    lastSyncAt: string | null;
    isAdmin: boolean;
    isLocked: boolean;
  };
  data: {
    curriculums: any[];
    notebooks: any[];
    progress: Record<string, { learned: boolean; learnedAt?: string; favorite?: boolean }>;
    grammarProgress: Record<string, { learned: boolean; learnedAt?: string; favorite?: boolean }>;
    kanjiProgress: Record<string, { learned: boolean; learnedAt?: string }>;
    curriculumHistory: any[];
    settings: any;
  };
}

export async function fetchAdminUsers(): Promise<AdminUser[]> {
  const token = getAuthToken();
  if (!token) throw new Error("Chưa đăng nhập.");

  const response = await fetch(`${API_URL}/api/admin/users`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || "Không thể tải danh sách người dùng.");
  }

  const result = await response.json();
  return result.users || [];
}

export async function fetchAdminUserDetail(userId: string): Promise<AdminUserDetail> {
  const token = getAuthToken();
  if (!token) throw new Error("Chưa đăng nhập.");

  const response = await fetch(`${API_URL}/api/admin/users/${userId}`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || "Không thể tải chi tiết người dùng.");
  }

  return response.json();
}

export async function toggleAdminUserLock(
  userId: string,
  isLocked: boolean
): Promise<{ id: string; username: string; isLocked: boolean }> {
  const token = getAuthToken();
  if (!token) throw new Error("Chưa đăng nhập.");

  const response = await fetch(`${API_URL}/api/admin/users/${userId}/lock`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ isLocked }),
  });

  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.error || "Không thể cập nhật trạng thái khóa tài khoản.");
  }

  return data.user;
}

export async function deleteAdminUser(
  userId: string
): Promise<{ id: string; username: string }> {
  const token = getAuthToken();
  if (!token) throw new Error("Chưa đăng nhập.");

  const response = await fetch(`${API_URL}/api/admin/users/${userId}`, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.error || "Không thể xóa tài khoản người dùng.");
  }

  return data.deletedUser;
}

export async function revokeAdminUserSession(
  userId: string,
  sessionId: string
): Promise<{ revokedSessionId: string }> {
  const token = getAuthToken();
  if (!token) throw new Error("Chưa đăng nhập.");

  const response = await fetch(
    `${API_URL}/api/admin/users/${encodeURIComponent(userId)}/sessions/${encodeURIComponent(sessionId)}`,
    {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );

  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.error || "Không thể đăng xuất thiết bị này.");
  }

  return { revokedSessionId: data.revokedSessionId };
}

export async function exportSystemFullDatabase(): Promise<{ success: boolean; data?: any; error?: string }> {
  const token = getAuthToken();
  if (!token) return { success: false, error: "Bạn phải đăng nhập quyền Admin." };

  try {
    const response = await fetch(`${API_URL}/api/admin/export-full-db`, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (!response.ok) {
      const errorData = await response.json();
      return { success: false, error: errorData.error || "Không thể xuất toàn bộ database hệ thống." };
    }

    const data = await response.json();
    return { success: true, data };
  } catch (err: any) {
    return { success: false, error: err?.message || "Lỗi khi kết nối xuất database" };
  }
}

export async function importSystemFullDatabase(
  dumpData: any,
  mode: "merge" | "replace" = "merge"
): Promise<{ success: boolean; message?: string; error?: string }> {
  const token = getAuthToken();
  if (!token) return { success: false, error: "Bạn phải đăng nhập quyền Admin." };

  try {
    const response = await fetch(`${API_URL}/api/admin/import-full-db`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ dump: dumpData, mode }),
    });

    const result = await response.json();
    if (!response.ok || !result.success) {
      return { success: false, error: result.error || "Không thể khôi phục database hệ thống." };
    }

    return { success: true, message: result.message };
  } catch (err: any) {
    return { success: false, error: err?.message || "Lỗi khi kết nối nhập database" };
  }
}

