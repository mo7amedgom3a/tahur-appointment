const API_BASE = "http://localhost:8000";

function getHeaders(token?: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  
  // Extract token from store parameter or fallback to sessionStorage
  const activeToken = token || sessionStorage.getItem("tahur-store") 
    ? JSON.parse(sessionStorage.getItem("tahur-store") || "{}").state?.token 
    : null;
    
  if (activeToken) {
    headers["Authorization"] = `Bearer ${activeToken}`;
  }
  
  return headers;
}

export async function loginApi(email: string, password: str) {
  const response = await fetch(`${API_BASE}/auth/login`, {
    method: "POST",
    headers: getHeaders(),
    body: JSON.stringify({ email, password }),
  });
  
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.detail || "بيانات غير صحيحة، حاول مجدداً");
  }
  
  return response.json();
}

export async function getMeApi() {
  const response = await fetch(`${API_BASE}/auth/me`, {
    method: "GET",
    headers: getHeaders(),
  });
  
  if (!response.ok) {
    throw new Error("Failed to restore session");
  }
  
  return response.json();
}

export async function requestAppointmentApi(specialty: string) {
  const response = await fetch(`${API_BASE}/appointments/request`, {
    method: "POST",
    headers: getHeaders(),
    body: JSON.stringify({ specialty }),
  });
  
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.detail || "حدث خطأ في طلب الاستشارة");
  }
  
  return response.json();
}

export async function getAppointmentApi(id: number) {
  const response = await fetch(`${API_BASE}/appointments/${id}`, {
    method: "GET",
    headers: getHeaders(),
  });
  
  if (!response.ok) {
    throw new Error("Failed to fetch appointment");
  }
  
  return response.json();
}

export async function createPaymentSessionApi(appointmentId: number) {
  const response = await fetch(`${API_BASE}/payments/create-session`, {
    method: "POST",
    headers: getHeaders(),
    body: JSON.stringify({ appointment_id: appointmentId }),
  });
  
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.detail || "فشل إنشاء جلسة الدفع");
  }
  
  return response.json();
}

export async function confirmPaymentApi(appointmentId: number, status: "succeeded" | "failed") {
  const response = await fetch(`${API_BASE}/webhooks/payment`, {
    method: "POST",
    headers: getHeaders(),
    body: JSON.stringify({ appointment_id: appointmentId, status }),
  });
  
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.detail || "فشل إرسال تأكيد الدفع");
  }
  
  return response.json();
}

export async function uploadFileApi(file: File, roomId: number) {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("room_id", String(roomId));
  
  const headers = getHeaders();
  // Fetch automatically handles boundary settings when Content-Type is omitted in multipart
  delete headers["Content-Type"];

  const response = await fetch(`${API_BASE}/uploads`, {
    method: "POST",
    headers,
    body: formData,
  });
  
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.detail || "فشل رفع الملف");
  }
  
  return response.json();
}

export async function closeRoomApi(roomId: number) {
  const response = await fetch(`${API_BASE}/rooms/${roomId}/close`, {
    method: "POST",
    headers: getHeaders(),
  });
  
  if (!response.ok) {
    throw new Error("Failed to close consultation room");
  }
  
  return response.json();
}
