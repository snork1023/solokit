export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          display_name: string | null;
          avatar_url: string | null;
          account_setup_completed: boolean;
          onboarding_completed: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          display_name?: string | null;
          avatar_url?: string | null;
          account_setup_completed?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          display_name?: string | null;
          avatar_url?: string | null;
          account_setup_completed?: boolean;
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
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

export type Profile = Database["public"]["Tables"]["profiles"]["Row"];
