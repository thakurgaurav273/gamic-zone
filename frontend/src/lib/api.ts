import { guestTokensHeader, saveGuestToken } from './guestAccess';
import { getCustomerToken, signOutCustomer } from './customerAuth';
import { playerVenue, setStaffVenue, staffVenue } from './venue';
import type { VenuePhoto, VenueProfile } from './venueProfile';

export const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001/api';

/** An API error with a machine-readable code, e.g. `email_unverified`. */
export class ApiError extends Error {
  constructor(message: string, public status: number, public code: string, public body: Record<string, any> = {}) {
    super(message);
  }
}

async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const url = `${API_BASE_URL}${endpoint}`;
  const token = localStorage.getItem('authToken');
  const guestTokens = guestTokensHeader();
  const customerToken = getCustomerToken();
  const venue = playerVenue();
  const staffVenueId = token ? staffVenue()?.id : null;

  const headers: HeadersInit = {
    // Uploads (FormData) set their own multipart boundary.
    ...(!(options.body instanceof FormData) && { 'Content-Type': 'application/json' }),
    ...(token && { Authorization: `Bearer ${token}` }),
    // Proves this device made the booking it is acting on (no customer accounts needed).
    ...(guestTokens && { 'X-Guest-Tokens': guestTokens }),
    // Signed-in customer (phone + OTP): lets them see and act on bookings made on any device.
    ...(customerToken && { 'X-Customer-Token': customerToken }),
    // Venue picked from a QR code / link (players) and the venue staff signed in to.
    ...(venue && { 'X-Venue': venue }),
    ...(staffVenueId && { 'X-Tenant': staffVenueId }),
    ...options.headers,
  };

  let response: Response;
  try {
    response = await fetch(url, {
      ...options,
      headers,
    });
  } catch (e: any) {
    throw new Error(`Network error. Please check your connection and try again.`);
  }

  if (!response.ok) {
    let errorMessage = `HTTP error! status: ${response.status}`;
    let errorCode: string | undefined;
    let errorBody: Record<string, any> = {};
    try {
      const error = await response.json();
      errorBody = error ?? {};
      errorMessage = error.error || error.message || errorMessage;
      errorCode = error.code;
    } catch {
      errorMessage = response.statusText || errorMessage;
    }

    if (errorCode && errorCode !== 'customer_auth_required') {
      // Errors the screen can act on (e.g. "email_unverified"): keep the code and extra fields.
      throw new ApiError(errorMessage, response.status, errorCode, errorBody);
    }

    if (response.status === 401 && errorCode === 'customer_auth_required') {
      signOutCustomer();
      throw new Error(errorMessage);
    }

    if (response.status === 401) {
      localStorage.removeItem('authToken');
      throw new Error(errorMessage || 'Unauthorized. Please sign in again.');
    }

    if (response.status === 403) {
      throw new Error(errorMessage || 'Forbidden. You do not have permission to perform this action.');
    }

    throw new Error(errorMessage);
  }

  return response.json();
}

export interface StaffUser {
  id: string;
  username: string;
  email: string | null;
  pendingEmail: string | null;
  role: 'admin' | 'staff' | 'chef';
  name: string;
  branchId: string | null;
}
export interface Venue {
  id: string;
  name: string;
  slug: string;
  status?: string;
}
export interface AuthResult {
  token: string;
  user: StaffUser;
  venue: Venue | null;
}
export interface TeamMember {
  userId: string;
  name: string;
  username: string;
  email: string | null;
  role: 'admin' | 'staff' | 'chef';
  joinedAt: string;
  isYou: boolean;
}
export interface PendingInvite {
  id: string;
  email: string;
  role: 'admin' | 'staff' | 'chef';
  createdAt: string;
  expiresAt: string;
}

const post = <T,>(endpoint: string, body: unknown) =>
  apiRequest<T>(endpoint, { method: 'POST', body: JSON.stringify(body) });

/** Keeps the sign-in and its venue together. */
function signedIn(data: AuthResult) {
  if (data.token) localStorage.setItem('authToken', data.token);
  setStaffVenue(data.venue ? { id: data.venue.id, name: data.venue.name, slug: data.venue.slug } : null);
  return data;
}

export const authAPI = {
  /** Username or email. */
  login: async (identifier: string, password: string) =>
    signedIn(await post<AuthResult>('/auth/login', { username: identifier, password })),

  signupStatus: () => apiRequest<{ open: boolean; emailEnabled: boolean }>('/auth/signup'),
  signup: (data: { venueName: string; name: string; email: string; password: string }) =>
    post<{ email: string; verificationSent: boolean }>('/auth/signup', data),
  verifyEmail: async (token: string) => signedIn(await post<AuthResult>('/auth/verify-email', { token })),
  resendVerification: (email: string) => post<{ sent: boolean }>('/auth/resend-verification', { email }),

  forgotPassword: (email: string) => post<{ sent: boolean }>('/auth/forgot-password', { email }),
  resetPassword: async (token: string, password: string) =>
    signedIn(await post<AuthResult>('/auth/reset-password', { token, password })),
  changePassword: async (currentPassword: string, newPassword: string) =>
    signedIn(await post<AuthResult>('/auth/password', { currentPassword, newPassword })),

  getProfile: () => apiRequest<StaffUser & { venue: Venue | null; venueCount: number }>('/auth/profile'),
  updateProfile: (data: { name?: string; email?: string }) =>
    apiRequest<{ user: StaffUser; confirmationSentTo: string | null }>('/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  confirmEmail: (token: string) => post<{ user: StaffUser; email: string }>('/auth/confirm-email', { token }),

  team: () => apiRequest<{ members: TeamMember[]; invites: PendingInvite[] }>('/auth/team'),
  invite: (email: string, role: TeamMember['role']) => post<{ invite: PendingInvite }>('/auth/invites', { email, role }),
  resendInvite: (id: string) => post<{ invite: PendingInvite }>(`/auth/invites/${id}/resend`, {}),
  revokeInvite: (id: string) => apiRequest<{ revoked: boolean }>(`/auth/invites/${id}`, { method: 'DELETE' }),
  setRole: (userId: string, role: TeamMember['role']) =>
    apiRequest<{ role: string }>(`/auth/team/${userId}`, { method: 'PATCH', body: JSON.stringify({ role }) }),
  removeMember: (userId: string) => apiRequest<{ removed: boolean }>(`/auth/team/${userId}`, { method: 'DELETE' }),

  getInvite: (token: string) =>
    apiRequest<{ venueName: string; email: string; role: TeamMember['role']; hasAccount: boolean }>(
      `/auth/invite?token=${encodeURIComponent(token)}`
    ),
  acceptInvite: async (token: string, data: { name?: string; password: string }) =>
    signedIn(await post<AuthResult>('/auth/invite/accept', { token, ...data })),

  logout: () => {
    localStorage.removeItem('authToken');
    setStaffVenue(null);
    sessionStorage.removeItem('currentSession');
  },
};

export interface VenueDetails extends VenueProfile {
  name: string;
  slug: string;
  address: string | null;
  branchId: string | null;
  timezone?: string;
  currency?: string;
}

export type VenueProfileInput = Partial<Omit<VenueProfile, 'photos'>> & { name?: string; address?: string };

export const venueAPI = {
  get: () => apiRequest<VenueDetails>('/venue'),
  update: (data: VenueProfileInput) =>
    apiRequest<Omit<VenueDetails, 'branchId'>>('/venue', { method: 'PATCH', body: JSON.stringify(data) }),
  uploadPhoto: (file: Blob, caption?: string) => {
    const form = new FormData();
    form.append('photo', file, 'photo.jpg');
    if (caption) form.append('caption', caption);
    return apiRequest<VenuePhoto>('/venue/photos', { method: 'POST', body: form });
  },
  reorderPhotos: (ids: string[]) =>
    apiRequest<{ photos: VenuePhoto[] }>('/venue/photos/order', { method: 'PATCH', body: JSON.stringify({ ids }) }),
  captionPhoto: (id: string, caption: string) =>
    apiRequest<{ photos: VenuePhoto[] }>(`/venue/photos/${id}`, { method: 'PATCH', body: JSON.stringify({ caption }) }),
  deletePhoto: (id: string) => apiRequest<{ photos: VenuePhoto[] }>(`/venue/photos/${id}`, { method: 'DELETE' }),
};

export interface QuoteLine {
  label: string;
  amount: number;
}

export interface PriceQuote {
  amount: number;
  minutes: number;
  players: number;
  lines: QuoteLine[];
  offer: { kind: 'happy_hour' | 'long_session'; label: string; percent: number } | null;
  peak: boolean;
}

export interface PlayerRate {
  players: number;
  rate: number;
}

export const activitiesAPI = {
  /** Server-side prices for several durations at once (what the booking will be charged). */
  quote: (id: string, q: { minutes: number[]; players?: number; unitId?: string | null; start?: string }) => {
    const params = new URLSearchParams({ minutes: q.minutes.join(',') });
    if (q.players && q.players > 1) params.set('players', String(q.players));
    if (q.unitId) params.set('unitId', q.unitId);
    if (q.start) params.set('start', q.start);
    return apiRequest<{ players: number; unitId: string | null; quotes: PriceQuote[] }>(`/activities/${id}/quote?${params}`);
  },

  getAll: async (enabledOnly = false) => {
    return apiRequest<any[]>(`/activities?enabled=${enabledOnly}`);
  },

  getById: async (id: string) => {
    return apiRequest<any>(`/activities/${id}`);
  },

  delete: async (id: string) => {
    return apiRequest<any>(`/activities/${id}`, {
      method: 'DELETE',
    });
  },

  deleteUnit: async (unitId: string) => {
    return apiRequest<any>(`/activities/units/${unitId}`, {
      method: 'DELETE',
    });
  },
};

export const sessionsAPI = {
  create: async (sessionData: any) => {
    const session = await apiRequest<any>('/sessions', {
      method: 'POST',
      body: JSON.stringify(sessionData),
    });
    saveGuestToken(session?.id, session?.accessToken);
    return session;
  },

  getById: async (id: string) => {
    return apiRequest<any>(`/sessions/${id}`);
  },

  /** Customer is at the venue: start the held session's clock now. */
  checkIn: async (id: string) => {
    return apiRequest<{ success: boolean; alreadyStarted: boolean; startTime: string | null; endTime: string | null }>(
      `/sessions/${id}/check-in`,
      { method: 'POST' },
    );
  },

  getActive: async () => {
    return apiRequest<any[]>('/sessions');
  },

  getAll: async (limit = 100, offset = 0, status?: string) => {
    const params = new URLSearchParams({
      limit: limit.toString(),
      offset: offset.toString(),
    });
    if (status) {
      params.append('status', status);
    }
    return apiRequest<{ sessions: any[]; total: number; limit: number; offset: number }>(`/sessions/history?${params.toString()}`);
  },

  extend: async (id: string, additionalMinutes: number) => {
    return apiRequest<any>(`/sessions/${id}/extend`, {
      method: 'POST',
      body: JSON.stringify({ additionalMinutes }),
    });
  },

  /** Counter: record how the session was paid (cash, UPI or card). */
  settle: async (id: string, method: 'cash' | 'upi' | 'card') =>
    apiRequest<{ id: string; paymentStatus: string; method: string; amount: number }>(`/sessions/${id}/settle`, {
      method: 'POST',
      body: JSON.stringify({ method }),
    }),

  end: async (id: string) => {
    return apiRequest<any>(`/sessions/${id}/end`, {
      method: 'POST',
    });
  },

  pause: async (id: string, reason?: string, pausedBy: 'customer' | 'admin' = 'customer') => {
    return apiRequest<any>(`/sessions/${id}/pause`, {
      method: 'POST',
      body: JSON.stringify({ reason, pausedBy }),
    });
  },

  resume: async (id: string, resumedBy: 'customer' | 'admin' = 'customer') => {
    return apiRequest<any>(`/sessions/${id}/resume`, {
      method: 'POST',
      body: JSON.stringify({ resumedBy }),
    });
  },

  getByPhone: async (phone: string) => {
    return apiRequest<any[]>(`/sessions/phone/${phone}`);
  },

  createChallenge: async (challengeData: any) => {
    const session = await apiRequest<any>('/sessions/challenge', {
      method: 'POST',
      body: JSON.stringify(challengeData),
    });
    saveGuestToken(session?.id, session?.accessToken);
    return session;
  },

  voteWinner: async (sessionId: string, winnerName: string, voterName: string) => {
    return apiRequest<any>(`/sessions/${sessionId}/vote-winner`, {
      method: 'POST',
      body: JSON.stringify({ winnerName, voterName }),
    });
  },

  selectWinner: async (sessionId: string, winnerName: string, selectedBy: 'admin' = 'admin') => {
    return apiRequest<any>(`/sessions/${sessionId}/select-winner`, {
      method: 'POST',
      body: JSON.stringify({ winnerName, selectedBy }),
    });
  },

  delete: async (id: string) => {
    return apiRequest<any>(`/sessions/${id}`, {
      method: 'DELETE',
    });
  },
};

export const ordersAPI = {
  getMenuItems: async (params?: { available?: boolean; page?: number; limit?: number; search?: string; category?: string }) => {
    const queryParams = new URLSearchParams();
    if (params?.available !== undefined) queryParams.append('available', params.available.toString());
    if (params?.page) queryParams.append('page', params.page.toString());
    if (params?.limit) queryParams.append('limit', params.limit.toString());
    if (params?.search) queryParams.append('search', params.search);
    if (params?.category) queryParams.append('category', params.category);

    return apiRequest<{
      items: any[];
      total: number;
      page: number;
      limit: number;
      totalPages: number;
    }>(`/orders/menu?${queryParams.toString()}`);
  },

  createMenuItem: async (itemData: any) => {
    return apiRequest<any>('/orders/menu', {
      method: 'POST',
      body: JSON.stringify(itemData),
    });
  },

  updateMenuItem: async (id: string, itemData: any) => {
    return apiRequest<any>(`/orders/menu/${id}`, {
      method: 'PUT',
      body: JSON.stringify(itemData),
    });
  },

  deleteMenuItem: async (id: string) => {
    return apiRequest<any>(`/orders/menu/${id}`, {
      method: 'DELETE',
    });
  },

  getCategories: async () => {
    return apiRequest<any[]>('/orders/menu/categories');
  },

  createCategory: async (categoryData: any) => {
    return apiRequest<any>('/orders/menu/categories', {
      method: 'POST',
      body: JSON.stringify(categoryData),
    });
  },

  updateCategory: async (id: string, categoryData: any) => {
    return apiRequest<any>(`/orders/menu/categories/${id}`, {
      method: 'PUT',
      body: JSON.stringify(categoryData),
    });
  },

  deleteCategory: async (id: string) => {
    return apiRequest<any>(`/orders/menu/categories/${id}`, {
      method: 'DELETE',
    });
  },

  create: async (orderData: any) => {
    const order = await apiRequest<any>('/orders', {
      method: 'POST',
      body: JSON.stringify(orderData),
    });
    saveGuestToken(order?.id, order?.accessToken);
    return order;
  },

  getById: async (id: string) => {
    return apiRequest<any>(`/orders/${id}`);
  },

  getByPhone: async (phone: string) => {
    return apiRequest<any[]>(`/orders/phone/${phone}`);
  },

  getAll: async (limit = 100, offset = 0) => {
    return apiRequest<any[]>(`/orders?limit=${limit}&offset=${offset}`);
  },

  getPending: async () => {
    return apiRequest<any[]>('/orders/pending');
  },
  getPendingOrders: async () => {
    return apiRequest<any[]>('/orders/pending');
  },
  updateOrderStatus: async (orderId: string, data: { status?: string; estimatedReadyTime?: string }) => {
    return apiRequest<any>(`/orders/${orderId}/status`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },
};

export const queueAPI = {
  getQueue: async (service?: string) => {
    const query = service && service !== 'all' ? `?service=${service}` : '';
    return apiRequest<{ queue: any[]; stats: any }>(`/queue${query}`);
  },

  getStations: async (type?: string) => {
    const query = type && type !== 'all' ? `?type=${type}` : '';
    return apiRequest<{ stations: any[] }>(`/queue/stations${query}`);
  },

  getStats: async () => {
    return apiRequest<any>('/queue/stats');
  },

  // Approval methods
  getPendingApprovals: async () => {
    return apiRequest<any[]>('/queue/approvals');
  },

  approveCashPayment: async (reservationId: string, unitId?: string) => {
    return apiRequest<any>('/queue/approve', {
      method: 'POST',
      body: JSON.stringify({ reservationId, unitId }),
    });
  },

  rejectCashPayment: async (reservationId: string) => {
    return apiRequest<any>('/queue/reject', {
      method: 'POST',
      body: JSON.stringify({ reservationId }),
    });
  },

  // Waiting queue methods
  getWaitingQueue: async (activityId?: string) => {
    const query = activityId ? `?activityId=${activityId}` : '';
    return apiRequest<any[]>(`/queue/waiting${query}`);
  },

  processQueue: async (activityId: string) => {
    return apiRequest<any>('/queue/process', {
      method: 'POST',
      body: JSON.stringify({ activityId }),
    });
  },

  getQueueStatus: async (reservationId: string) => {
    return apiRequest<any>(`/queue/status/${reservationId}`);
  },

  assign: async (entryId: string, type: 'reservation' | 'order' | 'session', unitId?: string) => {
    return apiRequest<any>('/queue/assign', {
      method: 'POST',
      body: JSON.stringify({ entryId, type, unitId }),
    });
  },

  remove: async (entryId: string, type: 'reservation' | 'order' | 'session') => {
    return apiRequest<any>('/queue/remove', {
      method: 'POST',
      body: JSON.stringify({ entryId, type }),
    });
  },
};

export const revenueAPI = {
  getData: async (params?: {
    startDate?: string;
    endDate?: string;
    page?: number;
    limit?: number;
  }) => {
    const queryParams = new URLSearchParams();
    if (params?.startDate) queryParams.append('startDate', params.startDate);
    if (params?.endDate) queryParams.append('endDate', params.endDate);
    if (params?.page) queryParams.append('page', params.page.toString());
    if (params?.limit) queryParams.append('limit', params.limit.toString());

    const query = queryParams.toString();
    return apiRequest<any>(`/revenue${query ? `?${query}` : ''}`);
  },
  exportData: async (startDate?: string, endDate?: string) => {
    const token = localStorage.getItem('authToken');
    const queryParams = new URLSearchParams();
    if (startDate) queryParams.append('startDate', startDate);
    if (endDate) queryParams.append('endDate', endDate);

    const query = queryParams.toString();
    const response = await fetch(`${API_BASE_URL}/revenue/export${query ? `?${query}` : ''}`, {
      headers: {
        ...(token && { Authorization: `Bearer ${token}` }),
      },
    });
    if (!response.ok) throw new Error('Export failed');
    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const dateRange = startDate && endDate
      ? `${startDate}-to-${endDate}`
      : new Date().toISOString().split('T')[0];
    a.download = `revenue-export-${dateRange}.csv`;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  },
};

/**
 * A session by its id. Older saved bookings hold the booking (reservation) id instead: when that isn't a
 * session, find the session the booking became.
 */
export async function loadSessionOrBooking(id: string): Promise<any> {
  try {
    return await sessionsAPI.getById(id);
  } catch (err: any) {
    if (!/not found|404/i.test(err?.message || '')) throw err;
    const reservation = await reservationsAPI.getById(id).catch(() => null);
    if (reservation?.sessionId) return sessionsAPI.getById(reservation.sessionId);
    throw err;
  }
}

export const reservationsAPI = {
  create: async (reservationData: any) => {
    const reservation = await apiRequest<any>('/reservations', {
      method: 'POST',
      body: JSON.stringify(reservationData),
    });
    saveGuestToken(reservation?.id, reservation?.accessToken);
    return reservation;
  },

  getById: async (id: string) => {
    return apiRequest<any>(`/reservations/${id}`);
  },

  confirm: async (reservationId: string, paymentId: string, unitId?: string) => {
    return apiRequest<any>(`/reservations/${reservationId}/confirm`, {
      method: 'POST',
      body: JSON.stringify({ reservationId, paymentId, unitId }),
    });
  },

  joinQueue: async (data: {
    activityId: string;
    duration: number;
    players?: number;
    customerName: string;
    customerPhone: string;
    customerEmail?: string;
    qrContext?: any;
    paymentId?: string;
    paymentStatus?: 'paid' | 'offline';
  }) => {
    const result = await apiRequest<any>('/reservations/join-queue', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    saveGuestToken(result?.reservationId, result?.accessToken);
    return result;
  },

  exitQueue: async (reservationId: string) => {
    return apiRequest<any>('/reservations/exit-queue', {
      method: 'POST',
      body: JSON.stringify({ reservationId }),
    });
  },
};

export const paymentsAPI = {
  createOrder: async (paymentData: any) => {
    return apiRequest<any>('/payments/create-order', {
      method: 'POST',
      body: JSON.stringify(paymentData),
    });
  },

  verify: async (verificationData: any) => {
    return apiRequest<any>('/payments/verify', {
      method: 'POST',
      body: JSON.stringify(verificationData),
    });
  },

  markOffline: async (paymentData: any) => {
    return apiRequest<any>('/payments/offline', {
      method: 'POST',
      body: JSON.stringify(paymentData),
    });
  },
};

export const inventoryAPI = {
  getCategories: async () => {
    return apiRequest<any[]>('/inventory/categories');
  },
  createCategory: async (categoryData: any) => {
    return apiRequest<any>('/inventory/categories', {
      method: 'POST',
      body: JSON.stringify(categoryData),
    });
  },
  updateCategory: async (id: string, categoryData: any) => {
    return apiRequest<any>(`/inventory/categories/${id}`, {
      method: 'PUT',
      body: JSON.stringify(categoryData),
    });
  },
  deleteCategory: async (id: string) => {
    return apiRequest<any>(`/inventory/categories/${id}`, {
      method: 'DELETE',
    });
  },
  getStats: async (params?: {
    categoryId?: string;
    type?: string;
    status?: string;
    search?: string;
  }) => {
    const queryParams = new URLSearchParams();
    if (params?.categoryId) queryParams.append('categoryId', params.categoryId);
    if (params?.type) queryParams.append('type', params.type);
    if (params?.status) queryParams.append('status', params.status);
    if (params?.search) queryParams.append('search', params.search);

    const query = queryParams.toString();
    return apiRequest<{
      totalItems: number;
      equipment: number;
      consumables: number;
      lowStock: number;
    }>(`/inventory/stats${query ? `?${query}` : ''}`);
  },
  getItems: async (params?: {
    categoryId?: string;
    type?: string;
    status?: string;
    lowStock?: boolean;
    search?: string;
    page?: number;
    limit?: number;
  }) => {
    const queryParams = new URLSearchParams();
    if (params?.categoryId) queryParams.append('categoryId', params.categoryId);
    if (params?.type) queryParams.append('type', params.type);
    if (params?.status) queryParams.append('status', params.status);
    if (params?.lowStock) queryParams.append('lowStock', 'true');
    if (params?.search) queryParams.append('search', params.search);
    if (params?.page) queryParams.append('page', params.page.toString());
    if (params?.limit) queryParams.append('limit', params.limit.toString());

    const query = queryParams.toString();
    return apiRequest<any>(`/inventory/items${query ? `?${query}` : ''}`);
  },
  getItemById: async (id: string) => {
    return apiRequest<any>(`/inventory/items/${id}`);
  },
  createItem: async (itemData: any) => {
    return apiRequest<any>('/inventory/items', {
      method: 'POST',
      body: JSON.stringify(itemData),
    });
  },
  updateItem: async (id: string, itemData: any) => {
    return apiRequest<any>(`/inventory/items/${id}`, {
      method: 'PUT',
      body: JSON.stringify(itemData),
    });
  },
  deleteItem: async (id: string) => {
    return apiRequest<any>(`/inventory/items/${id}`, {
      method: 'DELETE',
    });
  },
  bulkDeleteItems: async (ids: string[]) => {
    return apiRequest<any>('/inventory/items/bulk-delete', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    });
  },
  exportItems: async () => {
    const token = localStorage.getItem('authToken');
    const response = await fetch(`${API_BASE_URL}/inventory/items/export/csv`, {
      headers: {
        ...(token && { Authorization: `Bearer ${token}` }),
      },
    });
    if (!response.ok) throw new Error('Export failed');
    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `inventory-export-${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  },
  importItems: async (file: File) => {
    const token = localStorage.getItem('authToken');
    const formData = new FormData();
    formData.append('file', file);
    const response = await fetch(`${API_BASE_URL}/inventory/items/import/csv`, {
      method: 'POST',
      headers: {
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: formData,
    });
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || error.message || 'Import failed');
    }
    return response.json();
  },

  getAssignments: async (params?: {
    serviceInstanceId?: string;
    inventoryItemId?: string;
    active?: boolean;
  }) => {
    const queryParams = new URLSearchParams();
    if (params?.serviceInstanceId) queryParams.append('serviceInstanceId', params.serviceInstanceId);
    if (params?.inventoryItemId) queryParams.append('inventoryItemId', params.inventoryItemId);
    if (params?.active !== undefined) queryParams.append('active', params.active.toString());

    const query = queryParams.toString();
    return apiRequest<any[]>(`/inventory/assignments${query ? `?${query}` : ''}`);
  },
  assignEquipment: async (assignmentData: any) => {
    return apiRequest<any>('/inventory/assignments', {
      method: 'POST',
      body: JSON.stringify(assignmentData),
    });
  },
  unassignEquipment: async (id: string) => {
    return apiRequest<any>(`/inventory/assignments/${id}/unassign`, {
      method: 'PUT',
    });
  },

  getMaintenanceLogs: async (params?: {
    inventoryItemId?: string;
    serviceInstanceId?: string;
    status?: string;
    type?: string;
    page?: number;
    limit?: number;
  }) => {
    const queryParams = new URLSearchParams();
    if (params?.inventoryItemId) queryParams.append('inventoryItemId', params.inventoryItemId);
    if (params?.serviceInstanceId) queryParams.append('serviceInstanceId', params.serviceInstanceId);
    if (params?.status) queryParams.append('status', params.status);
    if (params?.type) queryParams.append('type', params.type);
    if (params?.page) queryParams.append('page', params.page.toString());
    if (params?.limit) queryParams.append('limit', params.limit.toString());

    const query = queryParams.toString();
    return apiRequest<any>(`/inventory/maintenance${query ? `?${query}` : ''}`);
  },
  createMaintenanceLog: async (logData: any) => {
    return apiRequest<any>('/inventory/maintenance', {
      method: 'POST',
      body: JSON.stringify(logData),
    });
  },
  updateMaintenanceLog: async (id: string, logData: any) => {
    return apiRequest<any>(`/inventory/maintenance/${id}`, {
      method: 'PUT',
      body: JSON.stringify(logData),
    });
  },

  getStockTransactions: async (params?: {
    inventoryItemId?: string;
    type?: string;
    reason?: string;
    startDate?: string;
    endDate?: string;
    page?: number;
    limit?: number;
  }) => {
    const queryParams = new URLSearchParams();
    if (params?.inventoryItemId) queryParams.append('inventoryItemId', params.inventoryItemId);
    if (params?.type) queryParams.append('type', params.type);
    if (params?.reason) queryParams.append('reason', params.reason);
    if (params?.startDate) queryParams.append('startDate', params.startDate);
    if (params?.endDate) queryParams.append('endDate', params.endDate);
    if (params?.page) queryParams.append('page', params.page.toString());
    if (params?.limit) queryParams.append('limit', params.limit.toString());

    const query = queryParams.toString();
    return apiRequest<any>(`/inventory/transactions${query ? `?${query}` : ''}`);
  },
  createStockTransaction: async (transactionData: any) => {
    return apiRequest<any>('/inventory/transactions', {
      method: 'POST',
      body: JSON.stringify(transactionData),
    });
  },

  getServiceInstanceDetails: async (id: string) => {
    return apiRequest<any>(`/inventory/service-instances/${id}`);
  },
  updateServiceInstance: async (id: string, instanceData: any) => {
    return apiRequest<any>(`/inventory/service-instances/${id}`, {
      method: 'PUT',
      body: JSON.stringify(instanceData),
    });
  },
};

// Customer accounts (phone + OTP)
export interface CustomerBookingItem {
  kind: 'session' | 'reservation' | 'order';
  id: string;
  title: string;
  unitName: string | null;
  status: string;
  amount: number;
  paymentStatus: string;
  startTime: string | null;
  endTime: string | null;
  durationMinutes: number | null;
  createdAt: string;
}

export interface CustomerAccount {
  id: string;
  phone: string | null;
  email: string | null;
  name: string | null;
}

export const customerAPI = {
  signInOptions: async () => apiRequest<{ email: boolean; phone: boolean }>('/customer/auth/options'),
  requestEmailCode: async (email: string) =>
    apiRequest<{ sent: boolean; email: string; expiresInSeconds: number }>('/customer/auth/email/request', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),
  verifyEmailCode: async (email: string, code: string, name?: string) =>
    apiRequest<{ token: string; customer: CustomerAccount }>('/customer/auth/email/verify', {
      method: 'POST',
      body: JSON.stringify({ email, code, name }),
    }),
  requestOtp: async (phone: string) =>
    apiRequest<{ sent: boolean; phone: string; devMode: boolean; expiresInSeconds: number }>('/customer/auth/request-otp', {
      method: 'POST',
      body: JSON.stringify({ phone }),
    }),
  verifyOtp: async (phone: string, code: string, name?: string) =>
    apiRequest<{ token: string; customer: CustomerAccount }>('/customer/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ phone, code, name }),
    }),
  me: async () => apiRequest<{ customer: CustomerAccount }>('/customer/me'),
  updateName: async (name: string) =>
    apiRequest<{ customer: CustomerAccount }>('/customer/me', {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }),
  bookings: async () => apiRequest<{ items: CustomerBookingItem[] }>('/customer/bookings'),
};
