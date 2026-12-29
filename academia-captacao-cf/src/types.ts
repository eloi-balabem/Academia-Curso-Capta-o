export interface Env {
  DB: D1Database;
  MEDIA_BUCKET: R2Bucket;
  ASSETS?: Fetcher;
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  SUPABASE_JWT_SECRET?: string;
  /** Segredo opcional dos tokens curtos de mídia; sem ele, usa o JWT secret. */
  MEDIA_TOKEN_SECRET?: string;
  ENVIRONMENT?: string;
  ALLOWED_ORIGINS?: string;
}

export type UserRole = 'student' | 'admin';

export interface AppUser {
  id: string;
  supabase_user_id: string;
  email: string;
  full_name: string;
  role: UserRole;
  phone?: string | null;
  is_blocked?: number;
  email_reminders?: number;
  created_at: string;
  updated_at: string;
}

export interface JwtClaims {
  sub: string;
  email?: string;
  exp?: number;
  iat?: number;
  aud?: string | string[];
  iss?: string;
  role?: string;
  user_metadata?: Record<string, unknown>;
}
