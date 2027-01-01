export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          display_name: string | null;
          personalization_enabled: boolean;
          analytics_cookies_allowed: boolean;
          account_setup_completed: boolean;
          onboarding_completed: boolean;
          terms_version: string | null;
          terms_accepted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          display_name?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          display_name?: string | null;
          personalization_enabled?: boolean;
          analytics_cookies_allowed?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      guides: {
        Row: {
          id: string;
          slug: string;
          title: string;
          category: string;
          content: string;
          created_at: string;
        };
        Insert: {
          slug: string;
          title: string;
          category: string;
          content: string;
          id?: string;
          created_at?: string;
        };
        Update: {
          slug?: string;
          title?: string;
          category?: string;
          content?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      system_status: {
        Row: {
          id: string;
          status: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          status: string;
          updated_at?: string;
        };
        Update: {
          status?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      list_account_sessions: {
        Args: Record<string, never>;
        Returns: Array<{
          id: string;
          created_at: string;
          refreshed_at: string | null;
          user_agent: string | null;
          is_current: boolean;
        }>;
      };
      revoke_account_session: {
        Args: { target_session_id: string };
        Returns: boolean;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

export type Profile = Database["public"]["Tables"]["profiles"]["Row"];
