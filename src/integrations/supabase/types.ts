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
      access_request_payment_history: {
        Row: {
          created_at: string
          duration_days: number | null
          id: string
          is_trial: boolean
          payment_amount: number
          payment_method_id: string | null
          payment_method_name: string | null
          payment_transaction_id: string | null
          plan_name: string
          reviewed_at: string | null
          reviewed_by: string | null
          selected_plan_id: string
          status: string
          user_id: string
        }
        Insert: {
          created_at?: string
          duration_days?: number | null
          id?: string
          is_trial?: boolean
          payment_amount?: number
          payment_method_id?: string | null
          payment_method_name?: string | null
          payment_transaction_id?: string | null
          plan_name: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          selected_plan_id: string
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          duration_days?: number | null
          id?: string
          is_trial?: boolean
          payment_amount?: number
          payment_method_id?: string | null
          payment_method_name?: string | null
          payment_transaction_id?: string | null
          plan_name?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          selected_plan_id?: string
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          entity: string
          entity_id: string | null
          id: string
          payload: Json | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          entity: string
          entity_id?: string | null
          id?: string
          payload?: Json | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          entity?: string
          entity_id?: string | null
          id?: string
          payload?: Json | null
        }
        Relationships: []
      }
      break_logs: {
        Row: {
          created_at: string
          duration_minutes: number | null
          id: string
          in_time: string | null
          out_time: string
          reason: Database["public"]["Enums"]["break_reason"]
          remarks: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          duration_minutes?: number | null
          id?: string
          in_time?: string | null
          out_time?: string
          reason: Database["public"]["Enums"]["break_reason"]
          remarks?: string | null
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          duration_minutes?: number | null
          id?: string
          in_time?: string | null
          out_time?: string
          reason?: Database["public"]["Enums"]["break_reason"]
          remarks?: string | null
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      companies: {
        Row: {
          address: string | null
          admin_user_id: string | null
          company_code: string | null
          contact_email: string | null
          contact_phone: string | null
          created_at: string
          default_auto_lunch: boolean
          default_duty_end: string
          default_duty_start: string
          default_lunch_minutes: number
          default_max_concurrent_out: number
          default_max_daily_break_minutes: number
          expires_at: string | null
          id: string
          manager_user_id: string | null
          name: string
          plan_id: string | null
          seat_limit: number
          slug: string | null
          status: string
          stripe_payment_intent: string | null
          stripe_session_id: string | null
          whatsapp_no: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          admin_user_id?: string | null
          company_code?: string | null
          contact_email?: string | null
          contact_phone?: string | null
          created_at?: string
          default_auto_lunch?: boolean
          default_duty_end?: string
          default_duty_start?: string
          default_lunch_minutes?: number
          default_max_concurrent_out?: number
          default_max_daily_break_minutes?: number
          expires_at?: string | null
          id?: string
          manager_user_id?: string | null
          name: string
          plan_id?: string | null
          seat_limit?: number
          slug?: string | null
          status?: string
          stripe_payment_intent?: string | null
          stripe_session_id?: string | null
          whatsapp_no?: string | null
        }
        Update: {
          address?: string | null
          admin_user_id?: string | null
          company_code?: string | null
          contact_email?: string | null
          contact_phone?: string | null
          created_at?: string
          default_auto_lunch?: boolean
          default_duty_end?: string
          default_duty_start?: string
          default_lunch_minutes?: number
          default_max_concurrent_out?: number
          default_max_daily_break_minutes?: number
          expires_at?: string | null
          id?: string
          manager_user_id?: string | null
          name?: string
          plan_id?: string | null
          seat_limit?: number
          slug?: string | null
          status?: string
          stripe_payment_intent?: string | null
          stripe_session_id?: string | null
          whatsapp_no?: string | null
        }
        Relationships: []
      }
      company_departments: {
        Row: {
          company_id: string
          created_at: string
          id: string
          lunch_minutes: number | null
          max_concurrent_out: number
          max_daily_break_minutes: number | null
          name: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          id?: string
          lunch_minutes?: number | null
          max_concurrent_out?: number
          max_daily_break_minutes?: number | null
          name: string
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          lunch_minutes?: number | null
          max_concurrent_out?: number
          max_daily_break_minutes?: number | null
          name?: string
        }
        Relationships: []
      }
      company_user_rules: {
        Row: {
          auto_lunch_enabled: boolean
          company_id: string
          duty_end: string
          duty_start: string
          id: string
          max_concurrent_out: number
          max_daily_break_minutes: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auto_lunch_enabled?: boolean
          company_id: string
          duty_end?: string
          duty_start?: string
          id?: string
          max_concurrent_out?: number
          max_daily_break_minutes?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          auto_lunch_enabled?: boolean
          company_id?: string
          duty_end?: string
          duty_start?: string
          id?: string
          max_concurrent_out?: number
          max_daily_break_minutes?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      coupons: {
        Row: {
          active: boolean
          code: string
          created_at: string
          discount_type: string
          ends_at: string | null
          id: string
          plan_ids: string[]
          starts_at: string | null
          usage_limit: number | null
          used_count: number
          value: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          discount_type: string
          ends_at?: string | null
          id?: string
          plan_ids?: string[]
          starts_at?: string | null
          usage_limit?: number | null
          value: number
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          discount_type?: string
          ends_at?: string | null
          id?: string
          plan_ids?: string[]
          starts_at?: string | null
          usage_limit?: number | null
          value?: number
        }
        Relationships: []
      }
      corporate_inquiries: {
        Row: {
          company_name: string
          contact_name: string
          created_at: string
          email: string
          expected_users: string
          id: string
          message: string
          status: string
          updated_at: string
          whatsapp: string
        }
        Insert: {
          company_name: string
          contact_name: string
          created_at?: string
          email: string
          expected_users: string
          id?: string
          message: string
          status?: string
          updated_at?: string
          whatsapp: string
        }
        Update: {
          company_name?: string
          contact_name?: string
          created_at?: string
          email?: string
          expected_users?: string
          id?: string
          message?: string
          status?: string
          updated_at?: string
          whatsapp?: string
        }
        Relationships: []
      }
      corporate_purchase_requests: {
        Row: {
          amount_qar: number
          company_id: string | null
          created_at: string
          id: string
          manager_email: string
          manager_gender: string | null
          manager_name: string
          manager_whatsapp: string
          payment_method_id: string | null
          payment_method_name: string | null
          payment_provider: string
          plan_id: string
          reviewed_at: string | null
          reviewed_by: string | null
          seat_count: number
          status: string
          stripe_payment_intent: string | null
          stripe_session_id: string | null
          transaction_id: string | null
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          amount_qar?: number
          company_id?: string | null
          created_at?: string
          id?: string
          manager_email: string
          manager_gender?: string | null
          manager_name: string
          manager_whatsapp: string
          payment_method_id?: string | null
          payment_method_name?: string | null
          payment_provider?: string
          plan_id: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          seat_count: number
          status?: string
          stripe_payment_intent?: string | null
          stripe_session_id?: string | null
          transaction_id?: string | null
          unit_price: number
        }
        Update: {
          amount_qar?: number
          company_id?: string | null
          created_at?: string
          id?: string
          manager_email?: string
          manager_gender?: string | null
          manager_name?: string
          manager_whatsapp?: string
          payment_method_id?: string | null
          payment_method_name?: string | null
          payment_provider?: string
          plan_id?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          seat_count?: number
          status?: string
          stripe_payment_intent?: string | null
          stripe_session_id?: string | null
          transaction_id?: string | null
          unit_price?: number
        }
        Relationships: []
      }
      departments: {
        Row: {
          company_id: string | null
          created_at: string
          id: string
          monthly_report_email: boolean
          monthly_report_recipients: string | null
          monthly_report_subject: string | null
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          created_at?: string
          id?: string
          monthly_report_email?: boolean
          monthly_report_recipients?: string | null
          monthly_report_subject?: string | null
          name: string
          updated_at?: string
        }
        Update: {
          company_id?: string | null
          created_at?: string
          id?: string
          monthly_report_email?: boolean
          monthly_report_recipients?: string | null
          monthly_report_subject?: string | null
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      dept_chat_settings: {
        Row: {
          department: string
          enabled: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          department: string
          enabled?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          department?: string
          enabled?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      email_send_log: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          message_id: string | null
          metadata: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email?: string
          status?: string
          template_name?: string
        }
        Relationships: []
      }
      email_send_state: {
        Row: {
          auth_email_ttl_minutes: number
          batch_size: number
          id: number
          retry_after_until: string | null
          send_delay_ms: number
          transactional_email_ttl_minutes: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Update: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Relationships: []
      }
      email_unsubscribe_tokens: {
        Row: {
          created_at: string
          email: string
          id: string
          token: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          token: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          token?: string
          used_at?: string | null
        }
        Relationships: []
      }
      festivals: {
        Row: {
          active: boolean
          country: string
          created_at: string
          created_by: string | null
          dates: string[]
          emoji: string
          flag: string
          greeting: string
          id: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          country?: string
          created_at?: string
          created_by?: string | null
          dates?: string[]
          emoji?: string
          flag?: string
          greeting?: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          country?: string
          created_at?: string
          created_by?: string | null
          dates?: string[]
          emoji?: string
          flag?: string
          greeting?: string
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      leave_requests: {
        Row: {
          adjusted_duty_minutes: number
          company_id: string
          created_at: string
          end_at: string
          id: string
          reason: string | null
          request_type: string
          reviewed_at: string | null
          reviewed_by: string | null
          start_at: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          adjusted_duty_minutes?: number
          company_id: string
          created_at?: string
          end_at: string
          id?: string
          reason?: string | null
          request_type?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          start_at: string
          status?: string
          user_id: string
        }
        Update: {
          adjusted_duty_minutes?: number
          company_id?: string
          created_at?: string
          end_at?: string
          id?: string
          reason?: string | null
          request_type?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          start_at?: string
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      login_events: {
        Row: {
          browser: string | null
          created_at: string
          device: string | null
          id: string
          ip: string | null
          os: string | null
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          browser?: string | null
          created_at?: string
          device?: string | null
          id?: string
          ip?: string | null
          os?: string | null
          user_agent?: string | null
          user_id: string
        }
        Update: {
          browser?: string | null
          created_at?: string
          device?: string | null
          id?: string
          ip?: string | null
          os?: string | null
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      message_hidden: {
        Row: {
          hidden_at: string
          message_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          hidden_at?: string
          message_id: string
          user_id: string
        }
        Update: {
          hidden_at?: string
          message_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "message_hidden_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          content: string
          created_at: string
          delivered_at: string | null
          id: string
          read_at: string | null
          recipient_id: string
          reply_to_id: string | null
          sender_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          delivered_at?: string | null
          id?: string
          read_at?: string | null
          recipient_id: string
          reply_to_id?: string | null
          sender_id: string
        }
        Update: {
          content?: string
          created_at?: string
          delivered_at?: string | null
          id?: string
          read_at?: string | null
          recipient_id?: string
          reply_to_id?: string | null
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_reply_to_id_fkey"
            columns: ["reply_to_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_reads: {
        Row: {
          notification_id: string
          read_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          notification_id: string
          read_at?: string
          user_id: string
        }
        Update: {
          notification_id?: string
          read_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_reads_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          created_at: string
          created_by: string | null
          department: string | null
          id: string
          message: string
          priority: string
          scope: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          department?: string | null
          id?: string
          message: string
          priority?: string
          scope?: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          department?: string | null
          id?: string
          message?: string
          priority?: string
          scope?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      payment_methods: {
        Row: {
          account: string
          active: boolean
          created_at: string
          id: string
          name: string
          note: string
          payee_name: string
          qr_path: string
        }
        ComputedFields: never
        Insert: {
          account?: string
          active?: boolean
          created_at?: string
          id?: string
          name: string
          note?: string
          payee_name?: string
          qr_path?: string
        }
        Update: {
          account?: string
          active?: boolean
          created_at?: string
          id?: string
          name?: string
          note?: string
          payee_name?: string
          qr_path?: string
        }
        Relationships: []
      }
      payment_requests: {
        Row: {
          admin_note: string | null
          amount_qar: number
          coupon_code: string | null
          created_at: string
          discount_qar: number
          duration_days: number
          id: string
          original_amount_qar: number | null
          payment_method: string
          payment_method_name: string | null
          plan_id: string
          plan_name: string
          reviewed_at: string | null
          reviewed_by: string | null
          screenshot_url: string | null
          status: string
          transaction_id: string
          user_email: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          admin_note?: string | null
          amount_qar?: number
          coupon_code?: string | null
          created_at?: string
          discount_qar?: number
          duration_days?: number
          id?: string
          original_amount_qar?: number | null
          payment_method: string
          payment_method_name?: string | null
          plan_id: string
          plan_name?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          screenshot_url?: string | null
          status?: string
          transaction_id: string
          user_email?: string
          user_id: string
        }
        Update: {
          admin_note?: string | null
          amount_qar?: number
          coupon_code?: string | null
          created_at?: string
          discount_qar?: number
          duration_days?: number
          id?: string
          original_amount_qar?: number | null
          payment_method?: string
          payment_method_name?: string | null
          plan_id?: string
          plan_name?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          screenshot_url?: string | null
          status?: string
          transaction_id?: string
          user_email?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_requests_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "subscription_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_requests_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_settings: {
        Row: {
          id: string
          ooredoo_number: string
          ooredoo_qr_url: string
          updated_at: string
          upi_id: string
          upi_note: string | null
          upi_qr_url: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          ooredoo_number?: string
          ooredoo_qr_url?: string
          updated_at?: string
          upi_id?: string
          upi_note?: string | null
          upi_qr_url?: string
        }
        Update: {
          id?: string
          ooredoo_number?: string
          ooredoo_qr_url?: string
          updated_at?: string
          upi_id?: string
          upi_note?: string | null
          upi_qr_url?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          birth_date: string | null
          company_id: string | null
          coupon_code: string | null
          created_at: string
          department: string | null
          email: string
          full_name: string
          gender: string | null
          id: string
          is_trial: boolean
          is_online: boolean
          last_seen_at: string | null
          mobile: string | null
          notif_enabled: boolean
          payment_amount: number
          payment_method_id: string | null
          payment_method_name: string | null
          payment_transaction_id: string | null
          profile_image: string | null
          requested_is_trial: boolean
          requested_plan_id: string | null
          selected_plan_duration_days: number | null
          selected_plan_id: string | null
          selected_plan_name: string | null
          sgc_id: string | null
          status: Database["public"]["Enums"]["user_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          birth_date?: string | null
          company_id?: string | null
          coupon_code?: string | null
          created_at?: string | null
          department?: string | null
          email: string
          full_name: string
          gender?: string | null
          id: string
          is_trial?: boolean
          is_online?: boolean
          last_seen_at?: string | null
          mobile?: string | null
          notif_enabled?: boolean
          payment_amount?: number
          payment_method_id?: string | null
          payment_method_name?: string | null
          payment_transaction_id?: string | null
          profile_image?: string | null
          requested_is_trial?: boolean
          requested_plan_id?: string | null
          selected_plan_duration_days?: number | null
          selected_plan_id?: string | null
          selected_plan_name?: string | null
          sgc_id?: string | null
          status?: Database["public"]["Enums"]["user_status"]
          updated_at?: string
        }
        Update: {
          birth_date?: string | null
          company_id?: string | null
          coupon_code?: string | null
          created_at?: string | null
          department?: string | null
          email?: string | null
          full_name?: string | null
          gender?: string | null
          id?: string
          is_trial?: boolean
          is_online?: boolean
          last_seen_at?: string | null
          mobile?: string | null
          notif_enabled?: boolean
          payment_amount?: number
          payment_method_id?: string | null
          payment_method_name?: string | null
          payment_transaction_id?: string | null
          profile_image?: string | null
          requested_is_trial?: boolean
          requested_plan_id?: string | null
          selected_plan_duration_days?: number | null
          selected_plan_id?: string | null
          selected_plan_name?: string | null
          sgc_id?: string | null
          status?: Database["public"]["Enums"]["user_status"]
          updated_at?: string
        }
        Relationships: []
      }
      registration_settings: {
        Row: {
          enabled: boolean
          id: boolean
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          id?: boolean
        }
        Update: {
          enabled?: boolean
          id?: boolean
        }
        Relationships: []
      }
      reminders: {
        Row: {
          created_at: string
          done: boolean
          id: string
          notes: string | null
          remind_at: string
          snoozed_until: string | null
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          done?: boolean
          id?: string
          notes?: string | null
          remind_at: string
          snoozed_until?: string | null
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          done?: boolean
          id?: string
          notes?: string | null
          remind_at?: string
          snoozed_until?: string | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      subscription_plans: {
        Row: {
          badge_text: string | null
          description: string
          duration_days: number
          features: NonNullable<Json>
          id: string
          is_active: boolean
          name: string
          price_qar: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          badge_text?: string | null
          description?: string
          duration_days: number
          features?: NonNullable<Json>
          id: string
          is_active?: boolean
          name: string
          price_qar: number
          updated_at?: string
        }
        Update: {
          badge_text?: string | null
          description?: string
          duration_days?: number
          features?: NonNullable<Json>
          id?: string
          is_active?: boolean
          name?: string
          price_qar?: number
          updated_at?: string
        }
        Relationships: []
      }
      subscription_trials: {
        Row: {
          expires_at: string
          started_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          expires_at?: string
          started_at?: string
          user_id: string
        }
        Update: {
          expires_at?: string
          started_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscription_trials_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      suppressed_emails: {
        Row: {
          created_at: string
          email: string
          id: string
          metadata: Json | null
          reason: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          metadata?: Json | null
          reason: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          metadata?: Json | null
          reason?: string
        }
        Relationships: []
      }
      user_departments: {
        Row: {
          created_at: string
          department: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          department: string
          id?: string
          user_id: string
        }
        Update: {
          created_at?: string
          department?: string
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      user_permissions: {
        Row: {
          access_level: Database["public"]["Enums"]["permission_level"]
          created_at: string
          granted_by: string | null
          id: string
          permission: Database["public"]["Enums"]["app_permission"]
          scope: Database["public"]["Enums"]["permission_scope"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          access_level?: Database["public"]["Enums"]["permission_level"]
          created_at?: string
          granted_by?: string | null
          id?: string
          permission: Database["public"]["Enums"]["app_permission"]
          scope?: Database["public"]["Enums"]["permission_scope"]
          updated_at?: string
          user_id: string
        }
        Update: {
          access_level?: Database["public"]["Enums"]["permission_level"]
          created_at?: string
          granted_by?: string | null
          id?: string
          permission?: Database["public"]["Enums"]["app_permission"]
          scope?: Database["public"]["Enums"]["permission_scope"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      user_subscriptions: {
        Row: {
          expires_at: string | null
          plan_id: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          expires_at?: string | null
          plan_id?: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          expires_at?: string | null
          plan_id?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_subscriptions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_subscription_plan_snapshots: {
        Row: { captured_at: string; plan_features: Json; plan_id: string; plan_name: string; user_id: string }
        Insert: { captured_at?: string; plan_features?: Json; plan_id: string; plan_name: string; user_id: string }
        Update: { captured_at?: string; plan_features?: Json; plan_id?: string; plan_name?: string; user_id?: string }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      auto_add_lunch_breaks: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      auto_close_stale_breaks: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      cleanup_old_audit_logs: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      cleanup_old_break_logs: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      cleanup_old_login_events: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      cleanup_old_messages: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      get_email_by_sgc: { Args: { _sgc: string }; Returns: string }
      get_registration_enabled: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      has_app_access: { Args: Record<PropertyKey, never>; Returns: boolean }
      has_edit_permission: {
        Args: {
          _perm: Database["public"]["Enums"]["app_permission"]
          _user_id: string
        }
        Returns: boolean
      }
      has_global_permission: {
        Args: {
          _perm: Database["public"]["Enums"]["app_permission"]
          _user_id: string
        }
        Returns: boolean
      }
      has_permission: {
        Args: {
          _perm: Database["public"]["Enums"]["app_permission"]
          _user_id: string
        }
        Returns: boolean
      }
      list_common_activity: {
        Args: { _since: string }
        Returns: {
          created_at: string
          duration_minutes: number | null
          id: string
          in_time: string | null
          out_time: string
          reason: Database["public"]["Enums"]["break_reason"]
          remarks: string | null
          status: string
          user_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "break_logs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      list_department_report_recipients: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          monthly_report_recipients: string
        }[]
      }
      list_department_report_settings: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          monthly_report_email: boolean
          monthly_report_subject: string
        }[]
      }
      list_departments_public: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          name: string
        }[]
      }
      list_directory: {
        Args: Record<PropertyKey, never>
        Returns: {
          birth_date: string
          department: string
          full_name: string
          id: string
          is_online: boolean
          last_seen_at: string
          profile_image: string
          status: Database["public"]["Enums"]["user_status"]
        }[]
      }
      list_unlimited_users: {
        Args: Record<PropertyKey, never>
        Returns: {
          user_id: string
        }[]
      }
      list_visible_user_ids: {
        Args: Record<PropertyKey, never>
        Returns: {
          user_id: string
        }[]
      }
      preview_coupon: {
        Args: { _code: string; _plan_id: string }
        Returns: Json
      }
      validate_coupon_code: {
        Args: { _code: string; _plan_amount: number }
        Returns: Json
      }
      registration_identity_taken: {
        Args: { _mobile: string; _sgc: string }
        Returns: {
          mobile_taken: boolean
          sgc_taken: boolean
        }[]
      }
      review_payment_request: {
        Args: { _decision: string; _note?: string; _request_id: string }
        Returns: {
          admin_note: string | null
          amount_qar: number
          coupon_code: string | null
          created_at: string
          discount_qar: number
          duration_days: number
          id: string
          original_amount_qar: number | null
          payment_method: string
          payment_method_name: string | null
          plan_id: string
          plan_name: string
          reviewed_at: string | null
          reviewed_by: string | null
          screenshot_url: string | null
          status: string
          transaction_id: string
          user_email: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "payment_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_offline: { Args: Record<PropertyKey, never>; Returns: undefined }
      set_online: { Args: Record<PropertyKey, never>; Returns: undefined }
      set_registration_enabled: {
        Args: { _enabled: boolean }
        Returns: boolean
      }
      set_unlimited_subscription: {
        Args: { _enabled: boolean; _user_id: string }
        Returns: undefined
      }
      admin_manage_user_subscription: {
        Args: { _user_id: string; _action: string; _extend_days?: number | null; _new_expires_at?: string | null; _plan_id?: string | null; _force_revoke?: boolean }
        Returns: Database["public"]["Tables"]["user_subscriptions"]["Row"]
      }
      admin_edit_user_plan_and_date: {
        Args: { _user_id: string; _plan_id: string; _plan_name: string; _expires_at: string | null }
        Returns: Database["public"]["Tables"]["user_subscriptions"]["Row"]
      }
      admin_review_access_request: {
        Args: { _user_id: string; _decision: string }
        Returns: Database["public"]["Tables"]["profiles"]["Row"]
      }
      touch_last_seen: { Args: Record<PropertyKey, never>; Returns: undefined }
    }
    Enums: {
      app_permission:
        | "view_reports"
        | "view_monthly"
        | "view_monitoring"
        | "view_pending"
        | "manage_staff"
        | "view_audit"
        | "send_notifications"
        | "manage_chat_settings"
        | "cross_department"
      app_role: "admin" | "company_admin" | "manager" | "staff" | "supervisor"
      break_reason:
        | "Break"
        | "Lunch"
        | "Prayer"
        | "Shopping"
        | "Meeting"
        | "Other"
      permission_level: "view" | "edit"
      permission_scope: "department" | "global"
      user_status: "pending" | "approved" | "rejected"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_permission: [
        "view_reports",
        "view_monthly",
        "view_monitoring",
        "view_pending",
        "manage_staff",
        "view_audit",
        "send_notifications",
        "manage_chat_settings",
        "cross_department",
      ],
      app_role: ["admin", "company_admin", "manager", "staff", "supervisor"],
      break_reason: [
        "Break",
        "Lunch",
        "Prayer",
        "Shopping",
        "Meeting",
        "Other",
      ],
      permission_level: ["view", "edit"],
      permission_scope: ["department", "global"],
      user_status: ["pending", "approved", "rejected"],
    },
  },
} as const
