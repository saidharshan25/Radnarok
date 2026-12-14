export type SquadStatus = 'pending_payment' | 'confirmed' | 'cancelled' | 'disqualified';

export interface AdminPlayer {
  id: string;
  squad_id: string;
  player_name: string | null;
  player_phone: string | null;
  player_email: string | null;
  role: 'player' | 'substitute';
  verified: boolean;
}

export interface AdminSquad {
  id: string;
  squad_code: string;
  squad_name: string;
  captain_name: string;
  captain_phone: string;
  captain_email: string;
  captain_whatsapp: string;
  status: SquadStatus;
  admin_notes: string | null;
  captain_auth_user_id?: string | null;
  manual_payment_claimed_at?: string | null;
  manual_payment_status?: 'none' | 'under_review' | 'rejected' | 'confirmed';
  is_test?: boolean;
  created_at: string;
  players?: AdminPlayer[];
}

export interface AdminPayment {
  id: string;
  squad_id: string;
  razorpay_order_id: string | null;
  razorpay_payment_id: string | null;
  utr?: string | null;
  payer_note?: string | null;
  payment_method?: string | null;
  amount: number;
  amount_received?: number | null;
  status: string;
  submitted_at?: string | null;
  confirmed_by?: string | null;
  confirmed_at?: string | null;
  reject_reason?: string | null;
  verified_at: string | null;
  created_at: string;
}

export interface AdminOrphanPayment {
  id: string;
  razorpay_order_id: string | null;
  razorpay_payment_id: string;
  amount: number;
  currency: string;
  source: 'checkout' | 'webhook' | 'payment_page' | 'upi_qr';
  reason: string;
  squad_code: string | null;
  squad_id: string | null;
  payer_email: string | null;
  payer_phone: string | null;
  resolved: boolean;
  resolution_note: string | null;
  resolved_at: string | null;
  created_at: string;
}

export interface AdminMatch {
  id: string;
  round: string;
  match_order: number;
  status: 'scheduled' | 'live' | 'completed';
  squad_a: string | null;
  squad_b: string | null;
  winner: string | null;
  squad_a_kills: number;
  squad_b_kills: number;
  scheduled_at: string | null;
  room_id: string | null;
  room_password: string | null;
  stream_url: string | null;
}

export interface AdminAnnouncement {
  id: string;
  title: string;
  body: string;
  tag: 'INFO' | 'URGENT' | 'MATCH' | 'RESULT';
  pinned: boolean;
  created_at: string;
}

export interface AdminSettings {
  id: number;
  registration_open: boolean;
  max_squads: number;
  stream_url: string | null;
  registration_deadline: string | null;
  tournament_start_at: string | null;
  match_timings: string | null;
  updated_at?: string | null;
}

export interface SaveSettingsResult {
  ok: boolean;
  warning?: string | null;
  error?: string;
}
