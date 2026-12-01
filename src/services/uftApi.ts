// ═══════════════════════════════════════════════════════════════════════
// UFT API Service Layer — Dynasty OS reads UFT platform via secure API
// NEVER writes directly to UFT's database
// ═══════════════════════════════════════════════════════════════════════

import { supabase } from '@/integrations/supabase/client';

// Calls go through the uft-admin-proxy server function, which checks the
// signed-in user is owner/admin and holds the marketplace key server-side.
async function uftCall(endpoint: string, opts: { query?: Record<string, string | undefined>; body?: unknown } = {}): Promise<any> {
  const { data, error } = await supabase.functions.invoke('uft-admin-proxy', {
    body: { endpoint, query: opts.query ?? {}, body: opts.body },
  });
  if (error) throw new Error(error.message || `Marketplace request failed (${endpoint})`);
  return data;
}

export interface UFTPlatformMetrics {
  total_vendors: number;
  total_bookings: number;
  total_revenue: number;
  this_month_revenue: number;
  total_ambassadors: number;
  conversion_rate: number;
  top_vendor_categories: { category: string; count: number }[];
}

export interface UFTVendorSummary {
  id: string;
  business_name: string;
  vendor_type: string;
  city: string;
  state: string;
  rating: number;
  review_count: number;
  bookings_count: number;
  total_revenue: number;
  status: string;
  cover_photo: string | null;
}

export interface UFTAmbassador {
  rank: number;
  name: string;
  tier: string;
  total_sales: number;
  total_earned: number;
  commission_rate: number;
  status: string;
  ref_code: string;
}

export interface UFTPayoutRequest {
  id: string;
  ambassador_id: string;
  ambassador_name: string;
  ref_code: string;
  amount: number;
  method: string;
  account: string;
  status: string;
  notes?: string | null;
  requested_at: string;
  paid_at?: string | null;
}

export interface UFTPayoutResponse {
  requests: UFTPayoutRequest[];
  stats?: {
    total_pending: number;
    total_pending_amount: number;
    paid_this_month: number;
    average_payout: number;
  };
}

export interface UFTVerificationItem {
  id: string;
  vendor_type: 'venue' | 'staff' | 'rental';
  name: string;
  cover_photo: string | null;
  city: string;
  state: string;
  submitted_at: string;
  status: string;
  documents: {
    id_doc?: string | null;
    business_license?: string | null;
    insurance?: string | null;
  };
}

export interface UFTVendorListItem {
  id: string;
  name: string;
  business_name?: string | null;
  vendor_type: 'venue' | 'staff' | 'rental';
  city: string;
  state: string;
  rating: number;
  review_count: number;
  bookings_count: number;
  status: string;
  verified: boolean;
  cover_photo: string | null;
}

export interface UFTVendorListResponse {
  vendors: UFTVendorListItem[];
  total: number;
}

export async function getUFTPlatformMetrics(): Promise<UFTPlatformMetrics> {
  return uftCall('ut-get-platform-metrics');
}


export async function getUFTVendorSummary(vendorId: string): Promise<UFTVendorSummary> {
  return uftCall('ut-get-vendor-summary', { query: { vendor_id: vendorId } });
}


export async function getUFTAmbassadorLeaderboard(): Promise<UFTAmbassador[]> {
  const data = await uftCall('ut-get-ambassador-leaderboard');
  return data?.leaderboard || [];
}


// ─────────────────────────────────────────────────────────────────────
// Payout management
// ─────────────────────────────────────────────────────────────────────
export async function getUFTPayoutRequests(status?: string): Promise<UFTPayoutResponse> {
  return uftCall('ut-get-payout-requests', { query: { status } });
}


export async function updateUFTPayoutStatus(payoutId: string, status: string, notes?: string) {
  return uftCall('ut-update-payout-status', { body: { payout_id: payoutId, status, notes } });
}


// ─────────────────────────────────────────────────────────────────────
// Vendor verification
// ─────────────────────────────────────────────────────────────────────
export async function getUFTVerificationQueue(type?: string): Promise<{ items: UFTVerificationItem[] }> {
  return uftCall('ut-get-verification-queue', { query: { type } });
}


export async function updateUFTVendorVerification(
  vendorId: string,
  vendorType: string,
  status: string,
  reason?: string,
) {
  return uftCall('ut-update-vendor-verification', { body: { vendor_id: vendorId, vendor_type: vendorType, status, reason } });
}


// ─────────────────────────────────────────────────────────────────────
// Vendor list and management
// ─────────────────────────────────────────────────────────────────────
export async function getUFTVendorsList(
  type?: string,
  limit = 50,
  offset = 0,
): Promise<UFTVendorListResponse> {
  return uftCall('ut-get-vendors-list', { query: { limit: String(limit), offset: String(offset), type } });
}


export async function updateUFTVendorStatus(vendorId: string, vendorType: string, status: string) {
  return uftCall('ut-update-vendor-status', { body: { vendor_id: vendorId, vendor_type: vendorType, status } });
}


// ─────────────────────────────────────────────────────────────────────
// Transportation referrals (TopTier integration)
// ─────────────────────────────────────────────────────────────────────
export interface UFTTransportReferral {
  id: string;
  created_at: string;
  vehicle_type: string;
  city: string;
  booking_amount: number;
  uft_fee_10pct: number;
  status: 'pending' | 'confirmed' | 'completed' | 'cancelled' | string;
}

export interface UFTTransportReferralsResponse {
  success: boolean;
  referrals: UFTTransportReferral[];
}

export async function getUFTTransportReferrals(
  status?: string,
): Promise<UFTTransportReferralsResponse> {
  return uftCall('ut-get-transport-referrals', { query: { status } });
}

