const delay = (ms: number) => new Promise((res) => setTimeout(res, ms));

const MOCK_USERS = [
  { id: 1, name: "أحمد منصور", email: "patient@tahur.com", password: "123456", role: "PATIENT" as const },
  { id: 2, name: "د. محمد الأحمدي", email: "doctor@tahur.com", password: "123456", role: "DOCTOR" as const, specialty: "طب القلب", rating: 4.8 },
];

export const mockLogin = async (email: string, password: string) => {
  await delay(800);
  const user = MOCK_USERS.find((u) => u.email === email && u.password === password);
  if (!user) throw new Error("بيانات غير صحيحة");
  const { password: _p, ...safe } = user;
  return { user: safe, token: `mock-jwt-${user.id}-${Date.now()}` };
};

export const mockRequestAppointment = async (specialty: string) => {
  await delay(600);
  return { appointment_id: Math.floor(Math.random() * 900) + 100, status: "REQUESTED" as const, specialty };
};

export const mockCreatePaymentSession = async (appointmentId: number) => {
  await delay(400);
  return { payment_url: `/fake-checkout/${appointmentId}` };
};

export const mockConfirmPayment = async (appointmentId: number, status: "succeeded" | "failed") => {
  await delay(1500);
  if (status === "failed") throw new Error("فشل الدفع");
  return {
    status: "processed",
    room_id: Math.floor(Math.random() * 900) + 100,
    appointment_id: appointmentId,
  };
};

export const mockUploadFile = async (file: File, _roomId: number) => {
  await delay(1200);
  return {
    file_url: `/uploads/mock-${Date.now()}-${file.name}`,
    file_name: file.name,
    file_size: `${(file.size / 1024).toFixed(1)} KB`,
  };
};
