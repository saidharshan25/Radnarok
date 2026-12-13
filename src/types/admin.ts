export type SquadStatus = 'pending_payment' | 'confirmed' | 'cancelled' | 'disqualified';

export interface AdminPlayer {
  id: string;
  squad_id: string;
  ign: string;
  ff_uid: string;
  role: 'player' | 'substitute';
  proof_url?: string | null;
  proof_signed_url?: string | null;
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
  amount: number;
  status: string;
  verified_at: string | null;
  created_at: string;
}

export interface AdminOrphanPayment {
  id: string;
  razorpay_order_id: string | null;
  razorpay_payment_id: string;
  amount: number;
  currency: string;
  source: 'checkout' | 'webhook' | 'payment_page';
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
  use_manual_payment?: boolean;
}
