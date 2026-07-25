export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      account_sessions: {
        Row: {
          created_at: string
          expires_at: string
          owner_id: string
          revoked_at: string | null
          token_hash: string
        }
        Insert: {
          created_at?: string
          expires_at: string
          owner_id: string
          revoked_at?: string | null
          token_hash: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          owner_id?: string
          revoked_at?: string | null
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "owner_sessions_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      items: {
        Row: {
          brand: string | null
          color: string | null
          condition: string | null
          currency: string
          description: string
          external_id: string
          first_seen_at: string
          id: string
          images: Json
          market: string
          media_cache_allowed: boolean
          metadata: Json
          price: number
          provider: string
          published_at: string
          seller_country: string | null
          seller_name: string | null
          size: string | null
          title: string
          url: string
        }
        Insert: {
          brand?: string | null
          color?: string | null
          condition?: string | null
          currency?: string
          description?: string
          external_id: string
          first_seen_at?: string
          id?: string
          images?: Json
          market: string
          media_cache_allowed?: boolean
          metadata?: Json
          price: number
          provider: string
          published_at: string
          seller_country?: string | null
          seller_name?: string | null
          size?: string | null
          title: string
          url: string
        }
        Update: {
          brand?: string | null
          color?: string | null
          condition?: string | null
          currency?: string
          description?: string
          external_id?: string
          first_seen_at?: string
          id?: string
          images?: Json
          market?: string
          media_cache_allowed?: boolean
          metadata?: Json
          price?: number
          provider?: string
          published_at?: string
          seller_country?: string | null
          seller_name?: string | null
          size?: string | null
          title?: string
          url?: string
        }
        Relationships: []
      }
      item_tombstones: {
        Row: {
          external_id: string
          forgotten_at: string
          market: string
          provider: string
        }
        Insert: {
          external_id: string
          forgotten_at?: string
          market: string
          provider: string
        }
        Update: {
          external_id?: string
          forgotten_at?: string
          market?: string
          provider?: string
        }
        Relationships: []
      }
      notification_outbox: {
        Row: {
          attempts: number
          created_at: string
          dedupe_key: string
          id: string
          last_error: string | null
          lease_until: string | null
          next_attempt_at: string
          owner_id: string
          payload: Json
          sent_at: string | null
          status: string
        }
        Insert: {
          attempts?: number
          created_at?: string
          dedupe_key: string
          id?: string
          last_error?: string | null
          lease_until?: string | null
          next_attempt_at?: string
          owner_id: string
          payload: Json
          sent_at?: string | null
          status?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          dedupe_key?: string
          id?: string
          last_error?: string | null
          lease_until?: string | null
          next_attempt_at?: string
          owner_id?: string
          payload?: Json
          sent_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_outbox_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      poll_runs: {
        Row: {
          completed_at: string
          error: string | null
          id: number
          item_count: number
          latency_ms: number
          new_count: number
          owner_id: string
          search_id: string
          started_at: string
          success: boolean
        }
        Insert: {
          completed_at: string
          error?: string | null
          id?: never
          item_count?: number
          latency_ms: number
          new_count?: number
          owner_id: string
          search_id: string
          started_at: string
          success: boolean
        }
        Update: {
          completed_at?: string
          error?: string | null
          id?: never
          item_count?: number
          latency_ms?: number
          new_count?: number
          owner_id?: string
          search_id?: string
          started_at?: string
          success?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "poll_runs_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "poll_runs_search_id_fkey"
            columns: ["search_id"]
            isOneToOne: false
            referencedRelation: "saved_searches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "poll_runs_search_owner_fkey"
            columns: ["search_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "saved_searches"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          email: string
          id: string
          is_admin: boolean
        }
        Insert: {
          created_at?: string
          email: string
          id: string
          is_admin?: boolean
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          is_admin?: boolean
        }
        Relationships: []
      }
      provider_filter_cache: {
        Row: {
          definitions: Json
          fetched_at: string
          market: string
          provider: string
        }
        Insert: {
          definitions: Json
          fetched_at?: string
          market: string
          provider: string
        }
        Update: {
          definitions?: Json
          fetched_at?: string
          market?: string
          provider?: string
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          expiration_time: number | null
          id: string
          last_seen_at: string
          owner_id: string
          p256dh: string
          revoked_at: string | null
          user_agent: string | null
        }
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          expiration_time?: number | null
          id?: string
          last_seen_at?: string
          owner_id: string
          p256dh: string
          revoked_at?: string | null
          user_agent?: string | null
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          expiration_time?: number | null
          id?: string
          last_seen_at?: string
          owner_id?: string
          p256dh?: string
          revoked_at?: string | null
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_searches: {
        Row: {
          archived: boolean
          baseline_at: string | null
          color: string
          created_at: string
          enabled: boolean
          exclude_terms: string[]
          failure_count: number
          filters: Json
          id: string
          include_mode: string
          include_terms: string[]
          last_error: string | null
          last_polled_at: string | null
          lease_until: string | null
          market: string
          name: string
          next_poll_at: string
          owner_id: string
          provider: string
          query: string
          updated_at: string
        }
        Insert: {
          archived?: boolean
          baseline_at?: string | null
          color?: string
          created_at?: string
          enabled?: boolean
          exclude_terms?: string[]
          failure_count?: number
          filters?: Json
          id?: string
          include_mode?: string
          include_terms?: string[]
          last_error?: string | null
          last_polled_at?: string | null
          lease_until?: string | null
          market?: string
          name: string
          next_poll_at?: string
          owner_id: string
          provider?: string
          query?: string
          updated_at?: string
        }
        Update: {
          archived?: boolean
          baseline_at?: string | null
          color?: string
          created_at?: string
          enabled?: boolean
          exclude_terms?: string[]
          failure_count?: number
          filters?: Json
          id?: string
          include_mode?: string
          include_terms?: string[]
          last_error?: string | null
          last_polled_at?: string | null
          lease_until?: string | null
          market?: string
          name?: string
          next_poll_at?: string
          owner_id?: string
          provider?: string
          query?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_searches_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      search_matches: {
        Row: {
          first_seen_at: string
          id: string
          is_baseline: boolean
          is_new: boolean
          is_read: boolean
          item_id: string
          owner_id: string
          search_id: string
        }
        Insert: {
          first_seen_at?: string
          id?: string
          is_baseline?: boolean
          is_new?: boolean
          is_read?: boolean
          item_id: string
          owner_id: string
          search_id: string
        }
        Update: {
          first_seen_at?: string
          id?: string
          is_baseline?: boolean
          is_new?: boolean
          is_read?: boolean
          item_id?: string
          owner_id?: string
          search_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "search_matches_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "search_matches_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "search_matches_search_id_fkey"
            columns: ["search_id"]
            isOneToOne: false
            referencedRelation: "saved_searches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "search_matches_search_owner_fkey"
            columns: ["search_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "saved_searches"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      user_settings: {
        Row: {
          burst_detail_limit: number
          feed_retention_days: number
          locale: string
          offline_item_limit: number
          owner_id: string
          push_destination: string
          timezone: string
          updated_at: string
        }
        Insert: {
          burst_detail_limit?: number
          feed_retention_days?: number
          locale?: string
          offline_item_limit?: number
          owner_id: string
          push_destination?: string
          timezone?: string
          updated_at?: string
        }
        Update: {
          burst_detail_limit?: number
          feed_retention_days?: number
          locale?: string
          offline_item_limit?: number
          owner_id?: string
          push_destination?: string
          timezone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_settings_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      claim_due_searches: {
        Args: { claim_limit?: number; lease_seconds?: number }
        Returns: {
          archived: boolean
          baseline_at: string | null
          color: string
          created_at: string
          enabled: boolean
          exclude_terms: string[]
          failure_count: number
          filters: Json
          id: string
          include_mode: string
          include_terms: string[]
          last_error: string | null
          last_polled_at: string | null
          lease_until: string | null
          market: string
          name: string
          next_poll_at: string
          owner_id: string
          provider: string
          query: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "saved_searches"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_notification_jobs: {
        Args: { claim_limit?: number }
        Returns: {
          attempts: number
          created_at: string
          dedupe_key: string
          id: string
          last_error: string | null
          lease_until: string | null
          next_attempt_at: string
          owner_id: string
          payload: Json
          sent_at: string | null
          status: string
        }[]
        SetofOptions: {
          from: "*"
          to: "notification_outbox"
          isOneToOne: false
          isSetofReturn: true
        }
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
