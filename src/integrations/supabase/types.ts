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
    PostgrestVersion: "14.17"
  }
  private: {
    Tables: {
      erp_auth_secrets: {
        Row: {
          created_at: string
          extra: NonNullable<Json>
          login_email: string | null
          password_hash: string | null
          subject_id: string
          subject_type: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          extra?: NonNullable<Json>
          login_email?: string | null
          password_hash?: string | null
          subject_id: string
          subject_type: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          extra?: NonNullable<Json>
          login_email?: string | null
          password_hash?: string | null
          subject_id?: string
          subject_type?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      chart_of_accounts: {
        Row: {
          account_category: string | null
          account_type: string
          balance: number
          code: string
          cost_center: string | null
          created_at: string
          is_active: boolean
          is_hidden: boolean
          is_locked: boolean
          is_system_account: boolean
          main_section: string
          name: string
          name_en: string | null
          nature: string
          notes: string | null
          opening_balance: number
          parent_code: string | null
          schema_version: string
          statement: string | null
          system_role: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          account_category?: string | null
          account_type?: string
          balance?: number
          code: string
          cost_center?: string | null
          created_at?: string
          is_active?: boolean
          is_hidden?: boolean
          is_locked?: boolean
          is_system_account?: boolean
          main_section: string
          name: string
          name_en?: string | null
          nature?: string
          notes?: string | null
          opening_balance?: number
          parent_code?: string | null
          schema_version?: string
          statement?: string | null
          system_role?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          account_category?: string | null
          account_type?: string
          balance?: number
          code?: string
          cost_center?: string | null
          created_at?: string
          is_active?: boolean
          is_hidden?: boolean
          is_locked?: boolean
          is_system_account?: boolean
          main_section?: string
          name?: string
          name_en?: string | null
          nature?: string
          notes?: string | null
          opening_balance?: number
          parent_code?: string | null
          schema_version?: string
          statement?: string | null
          system_role?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chart_of_accounts_parent_fk"
            columns: ["workspace_id", "parent_code"]
            isOneToOne: false
            referencedRelation: "chart_of_accounts"
            referencedColumns: ["workspace_id", "code"]
          },
        ]
      }
      employee_chat_conversations: {
        Row: {
          created_at: string
          id: string
          last_message: string | null
          last_message_at: string | null
          participant_a: string
          participant_b: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          last_message?: string | null
          last_message_at?: string | null
          participant_a: string
          participant_b: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          last_message?: string | null
          last_message_at?: string | null
          participant_a?: string
          participant_b?: string
          workspace_id?: string
        }
        Relationships: []
      }
      employee_chat_messages: {
        Row: {
          content: string
          conversation_id: string
          created_at: string
          id: string
          read_at: string | null
          sender_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          conversation_id: string
          created_at?: string
          id?: string
          read_at?: string | null
          sender_id: string
          workspace_id: string
        }
        Update: {
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          read_at?: string | null
          sender_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_chat_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "employee_chat_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      erp_access_sessions: {
        Row: {
          created_at: string
          device_id: string | null
          employee_id: string | null
          expires_at: string
          id: string
          refresh_token_hash: string
          revoked_at: string | null
          role: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          device_id?: string | null
          employee_id?: string | null
          expires_at: string
          id?: string
          refresh_token_hash: string
          revoked_at?: string | null
          role: string
        }
        Update: {
          created_at?: string
          device_id?: string | null
          employee_id?: string | null
          expires_at?: string
          id?: string
          refresh_token_hash?: string
          revoked_at?: string | null
          role?: string
        }
        Relationships: []
      }
      erp_accounting_audit: {
        Row: {
          action: string | null
          after: Json | null
          at: string
          by: string | null
          created_at: string
          entity: string | null
          entity_id: string | null
          id: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          action?: string | null
          after?: Json | null
          at?: string
          by?: string | null
          created_at?: string
          entity?: string | null
          entity_id?: string | null
          id: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          action?: string | null
          after?: Json | null
          at?: string
          by?: string | null
          created_at?: string
          entity?: string | null
          entity_id?: string | null
          id?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_accounting_governance: {
        Row: {
          base_currency: string | null
          created_at: string
          settings: NonNullable<Json>
          updated_at: string
          vat_rate: number | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          base_currency?: string | null
          created_at?: string
          settings?: NonNullable<Json>
          updated_at?: string
          vat_rate?: number | null
          workspace_id: string
        }
        Update: {
          base_currency?: string | null
          created_at?: string
          settings?: NonNullable<Json>
          updated_at?: string
          vat_rate?: number | null
          workspace_id?: string
        }
        Relationships: []
      }
      erp_activity_branches: {
        Row: {
          code: string
          created_at: string
          deleted_at: string | null
          id: string
          is_active: boolean
          location: string | null
          metadata: NonNullable<Json>
          name: string
          notes: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          deleted_at?: string | null
          id: string
          is_active?: boolean
          location?: string | null
          metadata?: NonNullable<Json>
          name: string
          notes?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          code?: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          is_active?: boolean
          location?: string | null
          metadata?: NonNullable<Json>
          name?: string
          notes?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_ai_learning: {
        Row: {
          created_at: string
          examples: NonNullable<Json>
          extra: NonNullable<Json>
          facts: NonNullable<Json>
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          examples?: NonNullable<Json>
          extra?: NonNullable<Json>
          facts?: NonNullable<Json>
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          examples?: NonNullable<Json>
          extra?: NonNullable<Json>
          facts?: NonNullable<Json>
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_assets: {
        Row: {
          category: string | null
          created_at: string
          deleted_at: string | null
          depreciation_amount: number | null
          depreciation_display: string | null
          extra: NonNullable<Json>
          id: string
          name: string | null
          purchase_date: string | null
          status: string | null
          updated_at: string
          value_amount: number | null
          value_display: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string
          deleted_at?: string | null
          depreciation_amount?: number | null
          depreciation_display?: string | null
          extra?: NonNullable<Json>
          id: string
          name?: string | null
          purchase_date?: string | null
          status?: string | null
          updated_at?: string
          value_amount?: number | null
          value_display?: string | null
          workspace_id: string
        }
        Update: {
          category?: string | null
          created_at?: string
          deleted_at?: string | null
          depreciation_amount?: number | null
          depreciation_display?: string | null
          extra?: NonNullable<Json>
          id?: string
          name?: string | null
          purchase_date?: string | null
          status?: string | null
          updated_at?: string
          value_amount?: number | null
          value_display?: string | null
          workspace_id?: string
        }
        Relationships: []
      }
      erp_attendance: {
        Row: {
          check_in: string | null
          check_out: string | null
          created_at: string
          deleted_at: string | null
          employee_id: string
          extra: NonNullable<Json>
          id: string
          locations: NonNullable<Json>
          session_date: string
          status: string | null
          updated_at: string
          work_location_id: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          check_in?: string | null
          check_out?: string | null
          created_at?: string
          deleted_at?: string | null
          employee_id: string
          extra?: NonNullable<Json>
          id: string
          locations?: NonNullable<Json>
          session_date: string
          status?: string | null
          updated_at?: string
          work_location_id?: string | null
          workspace_id: string
        }
        Update: {
          check_in?: string | null
          check_out?: string | null
          created_at?: string
          deleted_at?: string | null
          employee_id?: string
          extra?: NonNullable<Json>
          id?: string
          locations?: NonNullable<Json>
          session_date?: string
          status?: string | null
          updated_at?: string
          work_location_id?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_attendance_location_fk"
            columns: ["workspace_id", "work_location_id"]
            isOneToOne: false
            referencedRelation: "erp_work_locations"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "erp_attendance_workspace_id_employee_id_fkey"
            columns: ["workspace_id", "employee_id"]
            isOneToOne: false
            referencedRelation: "erp_employees"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_attendance_presence: {
        Row: {
          created_at: string
          deleted_at: string | null
          employee_id: string
          extra: NonNullable<Json>
          heartbeat_at: string
          id: string
          session_id: string | null
          updated_at: string
          work_location_id: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          employee_id: string
          extra?: NonNullable<Json>
          heartbeat_at?: string
          id: string
          session_id?: string | null
          updated_at?: string
          work_location_id?: string | null
          workspace_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          employee_id?: string
          extra?: NonNullable<Json>
          heartbeat_at?: string
          id?: string
          session_id?: string | null
          updated_at?: string
          work_location_id?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_attendance_presence_location_fk"
            columns: ["workspace_id", "work_location_id"]
            isOneToOne: false
            referencedRelation: "erp_work_locations"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "erp_attendance_presence_workspace_id_employee_id_fkey"
            columns: ["workspace_id", "employee_id"]
            isOneToOne: false
            referencedRelation: "erp_employees"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_brands: {
        Row: {
          created_at: string
          deleted_at: string | null
          description: string | null
          id: string
          name: string
          parent_id: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          id: string
          name: string
          parent_id?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          id?: string
          name?: string
          parent_id?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_brands_workspace_id_parent_id_fkey"
            columns: ["workspace_id", "parent_id"]
            isOneToOne: false
            referencedRelation: "erp_brands"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_categories: {
        Row: {
          allow_subcategory: boolean
          code: string | null
          created_at: string
          deleted_at: string | null
          extra: NonNullable<Json>
          id: string
          name: string
          parent_id: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          allow_subcategory?: boolean
          code?: string | null
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id: string
          name: string
          parent_id?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          allow_subcategory?: boolean
          code?: string | null
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id?: string
          name?: string
          parent_id?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_categories_workspace_id_parent_id_fkey"
            columns: ["workspace_id", "parent_id"]
            isOneToOne: false
            referencedRelation: "erp_categories"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_checkout_commits: {
        Row: {
          created_at: string
          idempotency_key: string
          invoice_id: string
          response: NonNullable<Json>
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          idempotency_key: string
          invoice_id: string
          response: NonNullable<Json>
          workspace_id: string
        }
        Update: {
          created_at?: string
          idempotency_key?: string
          invoice_id?: string
          response?: NonNullable<Json>
          workspace_id?: string
        }
        Relationships: []
      }
      erp_checks: {
        Row: {
          created_at: string
          deleted_at: string | null
          extra: NonNullable<Json>
          id: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_company_profile: {
        Row: {
          created_at: string
          extra: NonNullable<Json>
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          extra?: NonNullable<Json>
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          extra?: NonNullable<Json>
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_complaints: {
        Row: {
          actions_taken: string | null
          assigned_to: string | null
          attachments: NonNullable<Json>
          closure_notes: string | null
          created_at: string
          customer_contact_at: string | null
          customer_name: string | null
          customer_ref: string | null
          deleted_at: string | null
          department: string | null
          details: string | null
          extra: NonNullable<Json>
          id: string
          priority: string | null
          problem_type: string | null
          resolution_plan: string | null
          satisfaction_score: number | null
          status: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          actions_taken?: string | null
          assigned_to?: string | null
          attachments?: NonNullable<Json>
          closure_notes?: string | null
          created_at?: string
          customer_contact_at?: string | null
          customer_name?: string | null
          customer_ref?: string | null
          deleted_at?: string | null
          department?: string | null
          details?: string | null
          extra?: NonNullable<Json>
          id: string
          priority?: string | null
          problem_type?: string | null
          resolution_plan?: string | null
          satisfaction_score?: number | null
          status?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          actions_taken?: string | null
          assigned_to?: string | null
          attachments?: NonNullable<Json>
          closure_notes?: string | null
          created_at?: string
          customer_contact_at?: string | null
          customer_name?: string | null
          customer_ref?: string | null
          deleted_at?: string | null
          department?: string | null
          details?: string | null
          extra?: NonNullable<Json>
          id?: string
          priority?: string | null
          problem_type?: string | null
          resolution_plan?: string | null
          satisfaction_score?: number | null
          status?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_container_plans: {
        Row: {
          baseline_containers: number | null
          created_at: string
          deleted_at: string | null
          extra: NonNullable<Json>
          id: string
          lines: NonNullable<Json>
          mode: string | null
          notes: string | null
          result: NonNullable<Json>
          shipment_id: string | null
          shipment_name: string | null
          strategy: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          baseline_containers?: number | null
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id: string
          lines?: NonNullable<Json>
          mode?: string | null
          notes?: string | null
          result?: NonNullable<Json>
          shipment_id?: string | null
          shipment_name?: string | null
          strategy?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          baseline_containers?: number | null
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id?: string
          lines?: NonNullable<Json>
          mode?: string | null
          notes?: string | null
          result?: NonNullable<Json>
          shipment_id?: string | null
          shipment_name?: string | null
          strategy?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_container_shipment_lines: {
        Row: {
          id: string
          name: string | null
          product_id: string | null
          qty: number
          shipment_id: string
          sku: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          id: string
          name?: string | null
          product_id?: string | null
          qty?: number
          shipment_id: string
          sku?: string | null
          workspace_id: string
        }
        Update: {
          id?: string
          name?: string | null
          product_id?: string | null
          qty?: number
          shipment_id?: string
          sku?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_container_shipment_lines_workspace_id_shipment_id_fkey"
            columns: ["workspace_id", "shipment_id"]
            isOneToOne: false
            referencedRelation: "erp_container_shipments"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_container_shipments: {
        Row: {
          created_at: string
          deleted_at: string | null
          extra: NonNullable<Json>
          id: string
          last_plan_id: string | null
          name: string | null
          notes: string | null
          purchase_invoice_id: string | null
          source: string | null
          supplier_id: string | null
          supplier_name: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id: string
          last_plan_id?: string | null
          name?: string | null
          notes?: string | null
          purchase_invoice_id?: string | null
          source?: string | null
          supplier_id?: string | null
          supplier_name?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id?: string
          last_plan_id?: string | null
          name?: string | null
          notes?: string | null
          purchase_invoice_id?: string | null
          source?: string | null
          supplier_id?: string | null
          supplier_name?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_container_types: {
        Row: {
          created_at: string
          deleted_at: string | null
          door_height_mm: number | null
          door_width_mm: number | null
          extra: NonNullable<Json>
          id: string
          inner_height_mm: number | null
          inner_length_mm: number | null
          inner_width_mm: number | null
          is_active: boolean
          max_gross_weight_kg: number | null
          max_payload_kg: number | null
          name: string | null
          name_en: string | null
          rated_cbm: number | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          door_height_mm?: number | null
          door_width_mm?: number | null
          extra?: NonNullable<Json>
          id: string
          inner_height_mm?: number | null
          inner_length_mm?: number | null
          inner_width_mm?: number | null
          is_active?: boolean
          max_gross_weight_kg?: number | null
          max_payload_kg?: number | null
          name?: string | null
          name_en?: string | null
          rated_cbm?: number | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          door_height_mm?: number | null
          door_width_mm?: number | null
          extra?: NonNullable<Json>
          id?: string
          inner_height_mm?: number | null
          inner_length_mm?: number | null
          inner_width_mm?: number | null
          is_active?: boolean
          max_gross_weight_kg?: number | null
          max_payload_kg?: number | null
          name?: string | null
          name_en?: string | null
          rated_cbm?: number | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_contract_alert_log: {
        Row: {
          employee_id: string | null
          extra: NonNullable<Json>
          id: string
          sent_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          employee_id?: string | null
          extra?: NonNullable<Json>
          id: string
          sent_at?: string
          workspace_id: string
        }
        Update: {
          employee_id?: string | null
          extra?: NonNullable<Json>
          id?: string
          sent_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_contracts: {
        Row: {
          clauses: string | null
          created_at: string
          created_on: string | null
          deleted_at: string | null
          extra: NonNullable<Json>
          first_party: string | null
          id: string
          linked_ref: string | null
          party_name: string | null
          signatures: NonNullable<Json>
          status: string | null
          title: string | null
          type: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          clauses?: string | null
          created_at?: string
          created_on?: string | null
          deleted_at?: string | null
          extra?: NonNullable<Json>
          first_party?: string | null
          id: string
          linked_ref?: string | null
          party_name?: string | null
          signatures?: NonNullable<Json>
          status?: string | null
          title?: string | null
          type?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          clauses?: string | null
          created_at?: string
          created_on?: string | null
          deleted_at?: string | null
          extra?: NonNullable<Json>
          first_party?: string | null
          id?: string
          linked_ref?: string | null
          party_name?: string | null
          signatures?: NonNullable<Json>
          status?: string | null
          title?: string | null
          type?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_currency_rates: {
        Row: {
          buy: number | null
          central: number | null
          code: string
          created_at: string
          deleted_at: string | null
          extra: NonNullable<Json>
          last_update: string | null
          name: string | null
          sell: number | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          buy?: number | null
          central?: number | null
          code: string
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          last_update?: string | null
          name?: string | null
          sell?: number | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          buy?: number | null
          central?: number | null
          code?: string
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          last_update?: string | null
          name?: string | null
          sell?: number | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_customs: {
        Row: {
          amount: number | null
          created_at: string
          declaration_no: string | null
          deleted_at: string | null
          extra: NonNullable<Json>
          id: string
          notes: string | null
          shipment_id: string | null
          status: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          created_at?: string
          declaration_no?: string | null
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id: string
          notes?: string | null
          shipment_id?: string | null
          status?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          amount?: number | null
          created_at?: string
          declaration_no?: string | null
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id?: string
          notes?: string | null
          shipment_id?: string | null
          status?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_cutover_control: {
        Row: {
          frozen_at: string | null
          frozen_reason: string | null
          kv_writes_frozen: boolean
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          frozen_at?: string | null
          frozen_reason?: string | null
          kv_writes_frozen?: boolean
          updated_at?: string
          workspace_id: string
        }
        Update: {
          frozen_at?: string | null
          frozen_reason?: string | null
          kv_writes_frozen?: boolean
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_departments: {
        Row: {
          created_at: string
          deleted_at: string | null
          extra: NonNullable<Json>
          id: string
          name: string
          parent_id: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id: string
          name: string
          parent_id?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id?: string
          name?: string
          parent_id?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_departments_workspace_id_parent_id_fkey"
            columns: ["workspace_id", "parent_id"]
            isOneToOne: false
            referencedRelation: "erp_departments"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_device_challenges: {
        Row: {
          action: string
          consumed_at: string | null
          employee_id: string
          expires_at: string
          id: string
          nonce: string
          public_key_thumbprint: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          consumed_at?: string | null
          employee_id: string
          expires_at: string
          id?: string
          nonce: string
          public_key_thumbprint?: string | null
        }
        Update: {
          action?: string
          consumed_at?: string | null
          employee_id?: string
          expires_at?: string
          id?: string
          nonce?: string
          public_key_thumbprint?: string | null
        }
        Relationships: []
      }
      erp_dispatch: {
        Row: {
          approval_date: string | null
          bay_name: string | null
          column_name: string | null
          created_at: string
          deleted_at: string | null
          doc_date: string | null
          extra: NonNullable<Json>
          id: string
          invoice_id: string | null
          items_count: number | null
          prepared_by: string | null
          room_name: string | null
          shelf_name: string | null
          status: string | null
          updated_at: string
          warehouse_name: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          approval_date?: string | null
          bay_name?: string | null
          column_name?: string | null
          created_at?: string
          deleted_at?: string | null
          doc_date?: string | null
          extra?: NonNullable<Json>
          id: string
          invoice_id?: string | null
          items_count?: number | null
          prepared_by?: string | null
          room_name?: string | null
          shelf_name?: string | null
          status?: string | null
          updated_at?: string
          warehouse_name?: string | null
          workspace_id: string
        }
        Update: {
          approval_date?: string | null
          bay_name?: string | null
          column_name?: string | null
          created_at?: string
          deleted_at?: string | null
          doc_date?: string | null
          extra?: NonNullable<Json>
          id?: string
          invoice_id?: string | null
          items_count?: number | null
          prepared_by?: string | null
          room_name?: string | null
          shelf_name?: string | null
          status?: string | null
          updated_at?: string
          warehouse_name?: string | null
          workspace_id?: string
        }
        Relationships: []
      }
      erp_employee_devices: {
        Row: {
          android_version: string | null
          device_model: string | null
          employee_id: string
          first_ip: string | null
          id: string
          key_id: string
          last_ip: string | null
          last_login_at: string | null
          public_key: string
          registered_at: string
          status: string
        }
        ComputedFields: never
        Insert: {
          android_version?: string | null
          device_model?: string | null
          employee_id: string
          first_ip?: string | null
          id?: string
          key_id: string
          last_ip?: string | null
          last_login_at?: string | null
          public_key: string
          registered_at?: string
          status?: string
        }
        Update: {
          android_version?: string | null
          device_model?: string | null
          employee_id?: string
          first_ip?: string | null
          id?: string
          key_id?: string
          last_ip?: string | null
          last_login_at?: string | null
          public_key?: string
          registered_at?: string
          status?: string
        }
        Relationships: []
      }
      erp_employees: {
        Row: {
          activity_branch_id: string | null
          address: string | null
          annual_leave_days: number | null
          assigned_warehouse_id: string | null
          bank_account_holder: string | null
          bank_account_number: string | null
          bank_branch: string | null
          bank_name: string | null
          bank_swift: string | null
          birth_date: string | null
          blood_type: string | null
          children_count: string | null
          contract_end: string | null
          created_at: string
          custom_fields: NonNullable<Json>
          default_attendance_location_id: string | null
          deleted_at: string | null
          department: string | null
          department_id: string | null
          district: string | null
          driving_license: string | null
          education: string | null
          email1: string | null
          email2: string | null
          emergency_name: string | null
          emergency_phone: string | null
          extra: NonNullable<Json>
          facebook: string | null
          family_members: NonNullable<Json>
          floating_attendance: boolean
          gender: string | null
          governorate: string | null
          guardian_name: string | null
          guardian_phone: string | null
          has_dependents: boolean | null
          iban: string | null
          id: string
          imo: string | null
          instagram: string | null
          insurance_date: string | null
          insurance_number: string | null
          insurance_status: string | null
          join_date: string | null
          login_email: string | null
          marital_status: string | null
          military_status: string | null
          name: string
          national_id: string | null
          notes: string | null
          overtime_after_hour: number | null
          overtime_month_days: number | null
          overtime_shift_hours: number | null
          phone: string | null
          phone2: string | null
          phone3: string | null
          position: string | null
          primary_work_location_id: string | null
          salary_amount: number | null
          salary_code: string | null
          salary_display: string | null
          shift_id: string | null
          short_name: string | null
          spouse_name: string | null
          status: string | null
          tax_status: string | null
          telegram: string | null
          title: string | null
          twitter: string | null
          updated_at: string
          updated_at_ms: number | null
          viber: string | null
          wechat: string | null
          whatsapp: string | null
          work_location_ids: NonNullable<Json>
          workspace_id: string
          youtube: string | null
        }
        ComputedFields: never
        Insert: {
          activity_branch_id?: string | null
          address?: string | null
          annual_leave_days?: number | null
          assigned_warehouse_id?: string | null
          bank_account_holder?: string | null
          bank_account_number?: string | null
          bank_branch?: string | null
          bank_name?: string | null
          bank_swift?: string | null
          birth_date?: string | null
          blood_type?: string | null
          children_count?: string | null
          contract_end?: string | null
          created_at?: string
          custom_fields?: NonNullable<Json>
          default_attendance_location_id?: string | null
          deleted_at?: string | null
          department?: string | null
          department_id?: string | null
          district?: string | null
          driving_license?: string | null
          education?: string | null
          email1?: string | null
          email2?: string | null
          emergency_name?: string | null
          emergency_phone?: string | null
          extra?: NonNullable<Json>
          facebook?: string | null
          family_members?: NonNullable<Json>
          floating_attendance?: boolean
          gender?: string | null
          governorate?: string | null
          guardian_name?: string | null
          guardian_phone?: string | null
          has_dependents?: boolean | null
          iban?: string | null
          id: string
          imo?: string | null
          instagram?: string | null
          insurance_date?: string | null
          insurance_number?: string | null
          insurance_status?: string | null
          join_date?: string | null
          login_email?: string | null
          marital_status?: string | null
          military_status?: string | null
          name: string
          national_id?: string | null
          notes?: string | null
          overtime_after_hour?: number | null
          overtime_month_days?: number | null
          overtime_shift_hours?: number | null
          phone?: string | null
          phone2?: string | null
          phone3?: string | null
          position?: string | null
          primary_work_location_id?: string | null
          salary_amount?: number | null
          salary_code?: string | null
          salary_display?: string | null
          shift_id?: string | null
          short_name?: string | null
          spouse_name?: string | null
          status?: string | null
          tax_status?: string | null
          telegram?: string | null
          title?: string | null
          twitter?: string | null
          updated_at?: string
          updated_at_ms?: number | null
          viber?: string | null
          wechat?: string | null
          whatsapp?: string | null
          work_location_ids?: NonNullable<Json>
          workspace_id: string
          youtube?: string | null
        }
        Update: {
          activity_branch_id?: string | null
          address?: string | null
          annual_leave_days?: number | null
          assigned_warehouse_id?: string | null
          bank_account_holder?: string | null
          bank_account_number?: string | null
          bank_branch?: string | null
          bank_name?: string | null
          bank_swift?: string | null
          birth_date?: string | null
          blood_type?: string | null
          children_count?: string | null
          contract_end?: string | null
          created_at?: string
          custom_fields?: NonNullable<Json>
          default_attendance_location_id?: string | null
          deleted_at?: string | null
          department?: string | null
          department_id?: string | null
          district?: string | null
          driving_license?: string | null
          education?: string | null
          email1?: string | null
          email2?: string | null
          emergency_name?: string | null
          emergency_phone?: string | null
          extra?: NonNullable<Json>
          facebook?: string | null
          family_members?: NonNullable<Json>
          floating_attendance?: boolean
          gender?: string | null
          governorate?: string | null
          guardian_name?: string | null
          guardian_phone?: string | null
          has_dependents?: boolean | null
          iban?: string | null
          id?: string
          imo?: string | null
          instagram?: string | null
          insurance_date?: string | null
          insurance_number?: string | null
          insurance_status?: string | null
          join_date?: string | null
          login_email?: string | null
          marital_status?: string | null
          military_status?: string | null
          name?: string
          national_id?: string | null
          notes?: string | null
          overtime_after_hour?: number | null
          overtime_month_days?: number | null
          overtime_shift_hours?: number | null
          phone?: string | null
          phone2?: string | null
          phone3?: string | null
          position?: string | null
          primary_work_location_id?: string | null
          salary_amount?: number | null
          salary_code?: string | null
          salary_display?: string | null
          shift_id?: string | null
          short_name?: string | null
          spouse_name?: string | null
          status?: string | null
          tax_status?: string | null
          telegram?: string | null
          title?: string | null
          twitter?: string | null
          updated_at?: string
          updated_at_ms?: number | null
          viber?: string | null
          wechat?: string | null
          whatsapp?: string | null
          work_location_ids?: NonNullable<Json>
          workspace_id?: string
          youtube?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "erp_employees_primary_loc_fk"
            columns: ["workspace_id", "primary_work_location_id"]
            isOneToOne: false
            referencedRelation: "erp_work_locations"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "erp_employees_workspace_id_activity_branch_id_fkey"
            columns: ["workspace_id", "activity_branch_id"]
            isOneToOne: false
            referencedRelation: "erp_activity_branches"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "erp_employees_workspace_id_department_id_fkey"
            columns: ["workspace_id", "department_id"]
            isOneToOne: false
            referencedRelation: "erp_departments"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_expenses: {
        Row: {
          amount: number
          amount_display: string | null
          category: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          description: string | null
          doc_date: string | null
          extra: NonNullable<Json>
          id: string
          pay_via: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          amount_display?: string | null
          category?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          description?: string | null
          doc_date?: string | null
          extra?: NonNullable<Json>
          id: string
          pay_via?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          amount?: number
          amount_display?: string | null
          category?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          description?: string | null
          doc_date?: string | null
          extra?: NonNullable<Json>
          id?: string
          pay_via?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_goods_receipt_lines: {
        Row: {
          cost_price: number | null
          created_at: string
          deleted_at: string | null
          extra: NonNullable<Json>
          id: string
          name: string | null
          product_id: string | null
          qty: number
          receipt_id: string
          sku: string | null
          unit_cost: number | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          cost_price?: number | null
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id: string
          name?: string | null
          product_id?: string | null
          qty?: number
          receipt_id: string
          sku?: string | null
          unit_cost?: number | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          cost_price?: number | null
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id?: string
          name?: string | null
          product_id?: string | null
          qty?: number
          receipt_id?: string
          sku?: string | null
          unit_cost?: number | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_goods_receipt_lines_workspace_id_receipt_id_fkey"
            columns: ["workspace_id", "receipt_id"]
            isOneToOne: false
            referencedRelation: "erp_goods_receipts"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_goods_receipts: {
        Row: {
          created_at: string
          deleted_at: string | null
          extra: NonNullable<Json>
          id: string
          purchase_invoice_id: string | null
          received_on: string | null
          status: string | null
          updated_at: string
          warehouse_manager: string | null
          warehouse_name: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id: string
          purchase_invoice_id?: string | null
          received_on?: string | null
          status?: string | null
          updated_at?: string
          warehouse_manager?: string | null
          warehouse_name?: string | null
          workspace_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id?: string
          purchase_invoice_id?: string | null
          received_on?: string | null
          status?: string | null
          updated_at?: string
          warehouse_manager?: string | null
          warehouse_name?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_goods_receipts_pinv_fk"
            columns: ["workspace_id", "purchase_invoice_id"]
            isOneToOne: false
            referencedRelation: "erp_purchase_invoices"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_google_payroll_live: {
        Row: {
          created_at: string
          extra: NonNullable<Json>
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          extra?: NonNullable<Json>
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          extra?: NonNullable<Json>
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_google_payroll_runs: {
        Row: {
          created_at: string
          deleted_at: string | null
          extra: NonNullable<Json>
          id: string
          period_key: string
          status: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id: string
          period_key: string
          status?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id?: string
          period_key?: string
          status?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_google_payroll_settings: {
        Row: {
          created_at: string
          extra: NonNullable<Json>
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          extra?: NonNullable<Json>
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          extra?: NonNullable<Json>
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_google_payroll_snapshots: {
        Row: {
          at: string | null
          created_at: string
          deleted_at: string | null
          extra: NonNullable<Json>
          id: string
          period_key: string | null
          reason: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          at?: string | null
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id: string
          period_key?: string | null
          reason?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          at?: string | null
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id?: string
          period_key?: string | null
          reason?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_hr_kpi_reviews: {
        Row: {
          created_at: string
          deleted_at: string | null
          employee_id: string | null
          extra: NonNullable<Json>
          id: string
          period_key: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          employee_id?: string | null
          extra?: NonNullable<Json>
          id: string
          period_key?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          employee_id?: string | null
          extra?: NonNullable<Json>
          id?: string
          period_key?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_hr_kpi_reviews_workspace_id_employee_id_fkey"
            columns: ["workspace_id", "employee_id"]
            isOneToOne: false
            referencedRelation: "erp_employees"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_hr_policy: {
        Row: {
          created_at: string
          settings: NonNullable<Json>
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          settings?: NonNullable<Json>
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          settings?: NonNullable<Json>
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_hr_staff_accounts: {
        Row: {
          access_scope: NonNullable<Json>
          created_at: string
          deleted_at: string | null
          extra: NonNullable<Json>
          id: string
          login_email: string | null
          name: string
          permissions: NonNullable<Json>
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          access_scope?: NonNullable<Json>
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id: string
          login_email?: string | null
          name: string
          permissions?: NonNullable<Json>
          updated_at?: string
          workspace_id: string
        }
        Update: {
          access_scope?: NonNullable<Json>
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id?: string
          login_email?: string | null
          name?: string
          permissions?: NonNullable<Json>
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_hr_task_assignees: {
        Row: {
          employee_id: string
          role: string | null
          task_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          employee_id: string
          role?: string | null
          task_id: string
          workspace_id: string
        }
        Update: {
          employee_id?: string
          role?: string | null
          task_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_hr_task_assignees_workspace_id_task_id_fkey"
            columns: ["workspace_id", "task_id"]
            isOneToOne: false
            referencedRelation: "erp_hr_tasks"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_hr_task_categories: {
        Row: {
          active: boolean
          behavior: string | null
          created_at: string
          deleted_at: string | null
          id: string
          name: string
          parent_id: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          behavior?: string | null
          created_at?: string
          deleted_at?: string | null
          id: string
          name: string
          parent_id?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          active?: boolean
          behavior?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          name?: string
          parent_id?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_hr_task_categories_workspace_id_parent_id_fkey"
            columns: ["workspace_id", "parent_id"]
            isOneToOne: false
            referencedRelation: "erp_hr_task_categories"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_hr_task_notifications: {
        Row: {
          body: string | null
          created_at: string
          employee_id: string | null
          id: string
          kind: string | null
          read_at: string | null
          task_id: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          employee_id?: string | null
          id: string
          kind?: string | null
          read_at?: string | null
          task_id?: string | null
          workspace_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          employee_id?: string | null
          id?: string
          kind?: string | null
          read_at?: string | null
          task_id?: string | null
          workspace_id?: string
        }
        Relationships: []
      }
      erp_hr_tasks: {
        Row: {
          activity_notes: NonNullable<Json>
          approval: NonNullable<Json>
          arrivals: NonNullable<Json>
          assigned_by: string | null
          assignee_id: string | null
          assignee_ids: NonNullable<Json>
          assignee_name: string | null
          branch_id: string | null
          category_id: string | null
          checklist: NonNullable<Json>
          code: string | null
          completed_at: string | null
          created_at: string
          deleted_at: string | null
          details: string | null
          due_date: string | null
          extra: NonNullable<Json>
          id: string
          invoice_id: string | null
          invoice_prep_snapshot: NonNullable<Json>
          location_id: string | null
          members: NonNullable<Json>
          priority: string | null
          received_at: string | null
          started_at: string | null
          status: string | null
          task_category: string | null
          task_type: string | null
          title: string | null
          transfer_lines: NonNullable<Json>
          updated_at: string
          warehouse_id: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          activity_notes?: NonNullable<Json>
          approval?: NonNullable<Json>
          arrivals?: NonNullable<Json>
          assigned_by?: string | null
          assignee_id?: string | null
          assignee_ids?: NonNullable<Json>
          assignee_name?: string | null
          branch_id?: string | null
          category_id?: string | null
          checklist?: NonNullable<Json>
          code?: string | null
          completed_at?: string | null
          created_at?: string
          deleted_at?: string | null
          details?: string | null
          due_date?: string | null
          extra?: NonNullable<Json>
          id: string
          invoice_id?: string | null
          invoice_prep_snapshot?: NonNullable<Json>
          location_id?: string | null
          members?: NonNullable<Json>
          priority?: string | null
          received_at?: string | null
          started_at?: string | null
          status?: string | null
          task_category?: string | null
          task_type?: string | null
          title?: string | null
          transfer_lines?: NonNullable<Json>
          updated_at?: string
          warehouse_id?: string | null
          workspace_id: string
        }
        Update: {
          activity_notes?: NonNullable<Json>
          approval?: NonNullable<Json>
          arrivals?: NonNullable<Json>
          assigned_by?: string | null
          assignee_id?: string | null
          assignee_ids?: NonNullable<Json>
          assignee_name?: string | null
          branch_id?: string | null
          category_id?: string | null
          checklist?: NonNullable<Json>
          code?: string | null
          completed_at?: string | null
          created_at?: string
          deleted_at?: string | null
          details?: string | null
          due_date?: string | null
          extra?: NonNullable<Json>
          id?: string
          invoice_id?: string | null
          invoice_prep_snapshot?: NonNullable<Json>
          location_id?: string | null
          members?: NonNullable<Json>
          priority?: string | null
          received_at?: string | null
          started_at?: string | null
          status?: string | null
          task_category?: string | null
          task_type?: string | null
          title?: string | null
          transfer_lines?: NonNullable<Json>
          updated_at?: string
          warehouse_id?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_hr_tasks_workspace_id_assignee_id_fkey"
            columns: ["workspace_id", "assignee_id"]
            isOneToOne: false
            referencedRelation: "erp_employees"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_hr_time_allowances: {
        Row: {
          created_at: string
          deleted_at: string | null
          employee_id: string | null
          extra: NonNullable<Json>
          id: string
          minutes: number | null
          reason: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          employee_id?: string | null
          extra?: NonNullable<Json>
          id: string
          minutes?: number | null
          reason?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          employee_id?: string | null
          extra?: NonNullable<Json>
          id?: string
          minutes?: number | null
          reason?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_installments: {
        Row: {
          amount: number | null
          created_at: string
          deleted_at: string | null
          due_date: string | null
          extra: NonNullable<Json>
          id: string
          invoice_id: string | null
          paid_amount: number
          party_id: string | null
          status: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          created_at?: string
          deleted_at?: string | null
          due_date?: string | null
          extra?: NonNullable<Json>
          id: string
          invoice_id?: string | null
          paid_amount?: number
          party_id?: string | null
          status?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          amount?: number | null
          created_at?: string
          deleted_at?: string | null
          due_date?: string | null
          extra?: NonNullable<Json>
          id?: string
          invoice_id?: string | null
          paid_amount?: number
          party_id?: string | null
          status?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_invoice_lines: {
        Row: {
          color_id: string | null
          cost_price: number | null
          created_at: string
          deleted_at: string | null
          discount: number
          extra: NonNullable<Json>
          id: string
          invoice_id: string
          line_no: number
          line_total: number
          name: string | null
          product_id: string | null
          qty: number
          side: string | null
          sku: string | null
          unit: string | null
          unit_price: number
          updated_at: string
          warehouse: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          color_id?: string | null
          cost_price?: number | null
          created_at?: string
          deleted_at?: string | null
          discount?: number
          extra?: NonNullable<Json>
          id: string
          invoice_id: string
          line_no?: number
          line_total?: number
          name?: string | null
          product_id?: string | null
          qty?: number
          side?: string | null
          sku?: string | null
          unit?: string | null
          unit_price?: number
          updated_at?: string
          warehouse?: string | null
          workspace_id: string
        }
        Update: {
          color_id?: string | null
          cost_price?: number | null
          created_at?: string
          deleted_at?: string | null
          discount?: number
          extra?: NonNullable<Json>
          id?: string
          invoice_id?: string
          line_no?: number
          line_total?: number
          name?: string | null
          product_id?: string | null
          qty?: number
          side?: string | null
          sku?: string | null
          unit?: string | null
          unit_price?: number
          updated_at?: string
          warehouse?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_invoice_lines_workspace_id_invoice_id_fkey"
            columns: ["workspace_id", "invoice_id"]
            isOneToOne: false
            referencedRelation: "erp_invoices"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "erp_invoice_lines_workspace_id_product_id_fkey"
            columns: ["workspace_id", "product_id"]
            isOneToOne: false
            referencedRelation: "erp_products"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_invoices: {
        Row: {
          amount_display: string | null
          branch: string | null
          change_amount: number | null
          channel: string
          confirmed: boolean
          created_at: string
          credit_amount: number
          deleted_at: string | null
          discount: number
          discount_pct: number | null
          doc_date: string | null
          doc_kind: string
          extra: NonNullable<Json>
          id: string
          is_return: boolean
          original_invoice_id: string | null
          overpay_amount: number
          paid_amount: number
          party_id: string | null
          party_name: string | null
          payment_method: string | null
          preparation_status: string | null
          preparation_task_id: string | null
          salesperson: string | null
          status: string | null
          subtotal: number
          tax: number
          tendered_amount: number | null
          total: number
          type: string | null
          updated_at: string
          warehouse: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_display?: string | null
          branch?: string | null
          change_amount?: number | null
          channel: string
          confirmed?: boolean
          created_at?: string
          credit_amount?: number
          deleted_at?: string | null
          discount?: number
          discount_pct?: number | null
          doc_date?: string | null
          doc_kind?: string
          extra?: NonNullable<Json>
          id: string
          is_return?: boolean
          original_invoice_id?: string | null
          overpay_amount?: number
          paid_amount?: number
          party_id?: string | null
          party_name?: string | null
          payment_method?: string | null
          preparation_status?: string | null
          preparation_task_id?: string | null
          salesperson?: string | null
          status?: string | null
          subtotal?: number
          tax?: number
          tendered_amount?: number | null
          total?: number
          type?: string | null
          updated_at?: string
          warehouse?: string | null
          workspace_id: string
        }
        Update: {
          amount_display?: string | null
          branch?: string | null
          change_amount?: number | null
          channel?: string
          confirmed?: boolean
          created_at?: string
          credit_amount?: number
          deleted_at?: string | null
          discount?: number
          discount_pct?: number | null
          doc_date?: string | null
          doc_kind?: string
          extra?: NonNullable<Json>
          id?: string
          is_return?: boolean
          original_invoice_id?: string | null
          overpay_amount?: number
          paid_amount?: number
          party_id?: string | null
          party_name?: string | null
          payment_method?: string | null
          preparation_status?: string | null
          preparation_task_id?: string | null
          salesperson?: string | null
          status?: string | null
          subtotal?: number
          tax?: number
          tendered_amount?: number | null
          total?: number
          type?: string | null
          updated_at?: string
          warehouse?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_invoices_workspace_id_original_invoice_id_fkey"
            columns: ["workspace_id", "original_invoice_id"]
            isOneToOne: false
            referencedRelation: "erp_invoices"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "erp_invoices_workspace_id_party_id_fkey"
            columns: ["workspace_id", "party_id"]
            isOneToOne: false
            referencedRelation: "erp_parties"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_journal_entries: {
        Row: {
          cost_center: string | null
          created_at: string
          created_by: string | null
          currency: string | null
          deleted_at: string | null
          description: string | null
          entry_date: string
          exchange_rate: number | null
          extra: NonNullable<Json>
          id: string
          party_id: string | null
          party_name: string | null
          party_type: string | null
          posted_by: string | null
          reference: string | null
          reference_type: string | null
          status: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          cost_center?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string | null
          deleted_at?: string | null
          description?: string | null
          entry_date: string
          exchange_rate?: number | null
          extra?: NonNullable<Json>
          id: string
          party_id?: string | null
          party_name?: string | null
          party_type?: string | null
          posted_by?: string | null
          reference?: string | null
          reference_type?: string | null
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          cost_center?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string | null
          deleted_at?: string | null
          description?: string | null
          entry_date?: string
          exchange_rate?: number | null
          extra?: NonNullable<Json>
          id?: string
          party_id?: string | null
          party_name?: string | null
          party_type?: string | null
          posted_by?: string | null
          reference?: string | null
          reference_type?: string | null
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_journal_entries_workspace_id_party_id_fkey"
            columns: ["workspace_id", "party_id"]
            isOneToOne: false
            referencedRelation: "erp_parties"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_journal_lines: {
        Row: {
          account_code: string
          account_name: string | null
          cost_center: string | null
          created_at: string
          credit: number
          debit: number
          description: string | null
          entry_id: string
          id: string
          line_no: number
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          account_code: string
          account_name?: string | null
          cost_center?: string | null
          created_at?: string
          credit?: number
          debit?: number
          description?: string | null
          entry_id: string
          id: string
          line_no?: number
          updated_at?: string
          workspace_id: string
        }
        Update: {
          account_code?: string
          account_name?: string | null
          cost_center?: string | null
          created_at?: string
          credit?: number
          debit?: number
          description?: string | null
          entry_id?: string
          id?: string
          line_no?: number
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_journal_lines_workspace_id_account_code_fkey"
            columns: ["workspace_id", "account_code"]
            isOneToOne: false
            referencedRelation: "chart_of_accounts"
            referencedColumns: ["workspace_id", "code"]
          },
          {
            foreignKeyName: "erp_journal_lines_workspace_id_entry_id_fkey"
            columns: ["workspace_id", "entry_id"]
            isOneToOne: false
            referencedRelation: "erp_journal_entries"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_landed_costs: {
        Row: {
          created_at: string
          customs: number
          deleted_at: string | null
          extra: NonNullable<Json>
          freight: number
          id: string
          name: string | null
          other: number
          purchase_invoice_id: string | null
          total: number
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          customs?: number
          deleted_at?: string | null
          extra?: NonNullable<Json>
          freight?: number
          id: string
          name?: string | null
          other?: number
          purchase_invoice_id?: string | null
          total?: number
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          customs?: number
          deleted_at?: string | null
          extra?: NonNullable<Json>
          freight?: number
          id?: string
          name?: string | null
          other?: number
          purchase_invoice_id?: string | null
          total?: number
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_lcs: {
        Row: {
          amount: number | null
          bank: string | null
          created_at: string
          currency: string | null
          deleted_at: string | null
          expiry: string | null
          extra: NonNullable<Json>
          id: string
          number: string | null
          opened_on: string | null
          status: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          bank?: string | null
          created_at?: string
          currency?: string | null
          deleted_at?: string | null
          expiry?: string | null
          extra?: NonNullable<Json>
          id: string
          number?: string | null
          opened_on?: string | null
          status?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          amount?: number | null
          bank?: string | null
          created_at?: string
          currency?: string | null
          deleted_at?: string | null
          expiry?: string | null
          extra?: NonNullable<Json>
          id?: string
          number?: string | null
          opened_on?: string | null
          status?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_leave_types: {
        Row: {
          active: boolean
          created_at: string
          deducts_pay: boolean
          deleted_at: string | null
          extra: NonNullable<Json>
          id: string
          kind: string | null
          name: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          deducts_pay?: boolean
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id: string
          kind?: string | null
          name: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          deducts_pay?: boolean
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id?: string
          kind?: string | null
          name?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_leaves: {
        Row: {
          category: string | null
          created_at: string
          days: number | null
          deleted_at: string | null
          employee_id: string
          extra: NonNullable<Json>
          from_date: string | null
          from_time: string | null
          hours: number | null
          id: string
          pay_type: string | null
          reason: string | null
          shift_id: string | null
          status: string | null
          to_date: string | null
          to_time: string | null
          type: string | null
          updated_at: string
          work_location_ids: NonNullable<Json>
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string
          days?: number | null
          deleted_at?: string | null
          employee_id: string
          extra?: NonNullable<Json>
          from_date?: string | null
          from_time?: string | null
          hours?: number | null
          id: string
          pay_type?: string | null
          reason?: string | null
          shift_id?: string | null
          status?: string | null
          to_date?: string | null
          to_time?: string | null
          type?: string | null
          updated_at?: string
          work_location_ids?: NonNullable<Json>
          workspace_id: string
        }
        Update: {
          category?: string | null
          created_at?: string
          days?: number | null
          deleted_at?: string | null
          employee_id?: string
          extra?: NonNullable<Json>
          from_date?: string | null
          from_time?: string | null
          hours?: number | null
          id?: string
          pay_type?: string | null
          reason?: string | null
          shift_id?: string | null
          status?: string | null
          to_date?: string | null
          to_time?: string | null
          type?: string | null
          updated_at?: string
          work_location_ids?: NonNullable<Json>
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_leaves_workspace_id_employee_id_fkey"
            columns: ["workspace_id", "employee_id"]
            isOneToOne: false
            referencedRelation: "erp_employees"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_legacy_archive: {
        Row: {
          archived_at: string
          payload: NonNullable<Json>
          storage_key: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string
          payload: NonNullable<Json>
          storage_key: string
          workspace_id: string
        }
        Update: {
          archived_at?: string
          payload?: NonNullable<Json>
          storage_key?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_legal_cases: {
        Row: {
          amount: number | null
          case_number: string | null
          case_type: string | null
          court_or_judge: string | null
          created_at: string
          deleted_at: string | null
          description: string | null
          documents: NonNullable<Json>
          extra: NonNullable<Json>
          filing_date: string | null
          id: string
          important_dates: string | null
          lawyer: string | null
          legal_notes: string | null
          next_session: string | null
          party_name: string | null
          procedures: NonNullable<Json>
          status: string | null
          title: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          case_number?: string | null
          case_type?: string | null
          court_or_judge?: string | null
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          documents?: NonNullable<Json>
          extra?: NonNullable<Json>
          filing_date?: string | null
          id: string
          important_dates?: string | null
          lawyer?: string | null
          legal_notes?: string | null
          next_session?: string | null
          party_name?: string | null
          procedures?: NonNullable<Json>
          status?: string | null
          title?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          amount?: number | null
          case_number?: string | null
          case_type?: string | null
          court_or_judge?: string | null
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          documents?: NonNullable<Json>
          extra?: NonNullable<Json>
          filing_date?: string | null
          id?: string
          important_dates?: string | null
          lawyer?: string | null
          legal_notes?: string | null
          next_session?: string | null
          party_name?: string | null
          procedures?: NonNullable<Json>
          status?: string | null
          title?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_location_history: {
        Row: {
          extra: NonNullable<Json>
          from_bin: string | null
          id: string
          moved_at: string
          product_id: string | null
          sku: string | null
          to_bin: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          extra?: NonNullable<Json>
          from_bin?: string | null
          id: string
          moved_at?: string
          product_id?: string | null
          sku?: string | null
          to_bin?: string | null
          workspace_id: string
        }
        Update: {
          extra?: NonNullable<Json>
          from_bin?: string | null
          id?: string
          moved_at?: string
          product_id?: string | null
          sku?: string | null
          to_bin?: string | null
          workspace_id?: string
        }
        Relationships: []
      }
      erp_maintenance_jobs: {
        Row: {
          appointment_at: string | null
          charged_to_customer: number | null
          chassis_no: string | null
          completed_date: string | null
          created_at: string
          customer: string | null
          customer_approved: boolean | null
          deleted_at: string | null
          discount: number | null
          extra: NonNullable<Json>
          fault_type: string | null
          id: string
          invoice_ref: string | null
          labor_hours: number | null
          labor_rate: number | null
          maintenance_type: string | null
          notes: string | null
          parts_cost: number | null
          phone: string | null
          product: string | null
          product_code: string | null
          received_date: string | null
          status: string | null
          technician: string | null
          updated_at: string
          warranty_status: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          appointment_at?: string | null
          charged_to_customer?: number | null
          chassis_no?: string | null
          completed_date?: string | null
          created_at?: string
          customer?: string | null
          customer_approved?: boolean | null
          deleted_at?: string | null
          discount?: number | null
          extra?: NonNullable<Json>
          fault_type?: string | null
          id: string
          invoice_ref?: string | null
          labor_hours?: number | null
          labor_rate?: number | null
          maintenance_type?: string | null
          notes?: string | null
          parts_cost?: number | null
          phone?: string | null
          product?: string | null
          product_code?: string | null
          received_date?: string | null
          status?: string | null
          technician?: string | null
          updated_at?: string
          warranty_status?: string | null
          workspace_id: string
        }
        Update: {
          appointment_at?: string | null
          charged_to_customer?: number | null
          chassis_no?: string | null
          completed_date?: string | null
          created_at?: string
          customer?: string | null
          customer_approved?: boolean | null
          deleted_at?: string | null
          discount?: number | null
          extra?: NonNullable<Json>
          fault_type?: string | null
          id?: string
          invoice_ref?: string | null
          labor_hours?: number | null
          labor_rate?: number | null
          maintenance_type?: string | null
          notes?: string | null
          parts_cost?: number | null
          phone?: string | null
          product?: string | null
          product_code?: string | null
          received_date?: string | null
          status?: string | null
          technician?: string | null
          updated_at?: string
          warranty_status?: string | null
          workspace_id?: string
        }
        Relationships: []
      }
      erp_media: {
        Row: {
          byte_size: number | null
          created_at: string
          deleted_at: string | null
          extra: NonNullable<Json>
          id: string
          kind: string
          owner_id: string
          owner_table: string
          updated_at: string
          url: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          byte_size?: number | null
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id: string
          kind: string
          owner_id: string
          owner_table: string
          updated_at?: string
          url: string
          workspace_id: string
        }
        Update: {
          byte_size?: number | null
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id?: string
          kind?: string
          owner_id?: string
          owner_table?: string
          updated_at?: string
          url?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_migration_exceptions: {
        Row: {
          created_at: string
          id: number
          payload: NonNullable<Json>
          reason: string
          record_id: string | null
          source_key: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: number
          payload?: NonNullable<Json>
          reason: string
          record_id?: string | null
          source_key: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: number
          payload?: NonNullable<Json>
          reason?: string
          record_id?: string | null
          source_key?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_migration_id_map: {
        Row: {
          source_id: string
          source_key: string
          table_name: string
          target_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          source_id: string
          source_key: string
          table_name: string
          target_id: string
          workspace_id: string
        }
        Update: {
          source_id?: string
          source_key?: string
          table_name?: string
          target_id?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_mindmap_layout: {
        Row: {
          created_at: string
          extra: NonNullable<Json>
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          extra?: NonNullable<Json>
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          extra?: NonNullable<Json>
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_notifications: {
        Row: {
          at: string | null
          created_at: string
          deleted_at: string | null
          extra: NonNullable<Json>
          id: string
          message: string | null
          read: boolean
          title: string | null
          type: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          at?: string | null
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id: string
          message?: string | null
          read?: boolean
          title?: string | null
          type?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          at?: string | null
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id?: string
          message?: string | null
          read?: boolean
          title?: string | null
          type?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_ops_audit: {
        Row: {
          action: string | null
          at: string
          by: string | null
          created_at: string
          extra: NonNullable<Json>
          id: string
          module: string | null
          record_id: string | null
          summary: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          action?: string | null
          at?: string
          by?: string | null
          created_at?: string
          extra?: NonNullable<Json>
          id: string
          module?: string | null
          record_id?: string | null
          summary?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          action?: string | null
          at?: string
          by?: string | null
          created_at?: string
          extra?: NonNullable<Json>
          id?: string
          module?: string | null
          record_id?: string | null
          summary?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_origin_countries: {
        Row: {
          code: string | null
          created_at: string
          deleted_at: string | null
          id: string
          name: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          code?: string | null
          created_at?: string
          deleted_at?: string | null
          id: string
          name: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          code?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          name?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_parties: {
        Row: {
          category: string | null
          code_prefix: string | null
          commercial_reg: string | null
          created_at: string
          credit_limit: number | null
          currency: string | null
          deleted_at: string | null
          email: string | null
          extra: NonNullable<Json>
          group_id: string | null
          id: string
          kind: string
          name: string
          next_product_seq: number | null
          opening_balance: number
          phone: string | null
          phone2: string | null
          salesperson: string | null
          status: string | null
          tax_number: string | null
          type: string | null
          updated_at: string
          wallet_balance: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          code_prefix?: string | null
          commercial_reg?: string | null
          created_at?: string
          credit_limit?: number | null
          currency?: string | null
          deleted_at?: string | null
          email?: string | null
          extra?: NonNullable<Json>
          group_id?: string | null
          id: string
          kind: string
          name: string
          next_product_seq?: number | null
          opening_balance?: number
          phone?: string | null
          phone2?: string | null
          salesperson?: string | null
          status?: string | null
          tax_number?: string | null
          type?: string | null
          updated_at?: string
          wallet_balance?: number
          workspace_id: string
        }
        Update: {
          category?: string | null
          code_prefix?: string | null
          commercial_reg?: string | null
          created_at?: string
          credit_limit?: number | null
          currency?: string | null
          deleted_at?: string | null
          email?: string | null
          extra?: NonNullable<Json>
          group_id?: string | null
          id?: string
          kind?: string
          name?: string
          next_product_seq?: number | null
          opening_balance?: number
          phone?: string | null
          phone2?: string | null
          salesperson?: string | null
          status?: string | null
          tax_number?: string | null
          type?: string | null
          updated_at?: string
          wallet_balance?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_parties_workspace_id_group_id_fkey"
            columns: ["workspace_id", "group_id"]
            isOneToOne: false
            referencedRelation: "erp_supplier_groups"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_payment_plan_installments: {
        Row: {
          created_at: string
          deleted_at: string | null
          extra: NonNullable<Json>
          id: string
          plan_id: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id: string
          plan_id: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id?: string
          plan_id?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_payment_plan_installments_workspace_id_plan_id_fkey"
            columns: ["workspace_id", "plan_id"]
            isOneToOne: false
            referencedRelation: "erp_payment_plans"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_payment_plans: {
        Row: {
          created_at: string
          deleted_at: string | null
          extra: NonNullable<Json>
          id: string
          party_id: string | null
          party_kind: string | null
          start_date: string | null
          total_amount: number
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id: string
          party_id?: string | null
          party_kind?: string | null
          start_date?: string | null
          total_amount?: number
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id?: string
          party_id?: string | null
          party_kind?: string | null
          start_date?: string | null
          total_amount?: number
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_payment_plans_workspace_id_party_id_fkey"
            columns: ["workspace_id", "party_id"]
            isOneToOne: false
            referencedRelation: "erp_parties"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_payroll_advances: {
        Row: {
          amount: number | null
          created_at: string
          deleted_at: string | null
          employee_id: string | null
          extra: NonNullable<Json>
          id: string
          notes: string | null
          requested_at: string | null
          status: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          created_at?: string
          deleted_at?: string | null
          employee_id?: string | null
          extra?: NonNullable<Json>
          id: string
          notes?: string | null
          requested_at?: string | null
          status?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          amount?: number | null
          created_at?: string
          deleted_at?: string | null
          employee_id?: string | null
          extra?: NonNullable<Json>
          id?: string
          notes?: string | null
          requested_at?: string | null
          status?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_payroll_annual_incentives: {
        Row: {
          amount: number | null
          created_at: string
          deleted_at: string | null
          employee_id: string | null
          extra: NonNullable<Json>
          id: string
          updated_at: string
          workspace_id: string
          year: number | null
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          created_at?: string
          deleted_at?: string | null
          employee_id?: string | null
          extra?: NonNullable<Json>
          id: string
          updated_at?: string
          workspace_id: string
          year?: number | null
        }
        Update: {
          amount?: number | null
          created_at?: string
          deleted_at?: string | null
          employee_id?: string | null
          extra?: NonNullable<Json>
          id?: string
          updated_at?: string
          workspace_id?: string
          year?: number | null
        }
        Relationships: []
      }
      erp_payroll_annual_pools: {
        Row: {
          amount: number | null
          created_at: string
          deleted_at: string | null
          extra: NonNullable<Json>
          id: string
          updated_at: string
          workspace_id: string
          year: number | null
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id: string
          updated_at?: string
          workspace_id: string
          year?: number | null
        }
        Update: {
          amount?: number | null
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id?: string
          updated_at?: string
          workspace_id?: string
          year?: number | null
        }
        Relationships: []
      }
      erp_payroll_column_labels: {
        Row: {
          created_at: string
          id: string
          labels: NonNullable<Json>
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id: string
          labels?: NonNullable<Json>
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          labels?: NonNullable<Json>
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_payroll_commissions: {
        Row: {
          amount: number | null
          created_at: string
          deleted_at: string | null
          employee_id: string | null
          extra: NonNullable<Json>
          id: string
          period_key: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          created_at?: string
          deleted_at?: string | null
          employee_id?: string | null
          extra?: NonNullable<Json>
          id: string
          period_key?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          amount?: number | null
          created_at?: string
          deleted_at?: string | null
          employee_id?: string | null
          extra?: NonNullable<Json>
          id?: string
          period_key?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_payroll_custom_items: {
        Row: {
          amount: number | null
          created_at: string
          deleted_at: string | null
          employee_id: string | null
          extra: NonNullable<Json>
          id: string
          kind: string | null
          label: string | null
          period_key: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          created_at?: string
          deleted_at?: string | null
          employee_id?: string | null
          extra?: NonNullable<Json>
          id: string
          kind?: string | null
          label?: string | null
          period_key?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          amount?: number | null
          created_at?: string
          deleted_at?: string | null
          employee_id?: string | null
          extra?: NonNullable<Json>
          id?: string
          kind?: string | null
          label?: string | null
          period_key?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_payroll_debts: {
        Row: {
          amount: number | null
          created_at: string
          deleted_at: string | null
          doc_date: string | null
          employee_id: string | null
          extra: NonNullable<Json>
          id: string
          reason: string | null
          remaining: number | null
          status: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          created_at?: string
          deleted_at?: string | null
          doc_date?: string | null
          employee_id?: string | null
          extra?: NonNullable<Json>
          id: string
          reason?: string | null
          remaining?: number | null
          status?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          amount?: number | null
          created_at?: string
          deleted_at?: string | null
          doc_date?: string | null
          employee_id?: string | null
          extra?: NonNullable<Json>
          id?: string
          reason?: string | null
          remaining?: number | null
          status?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_payroll_islam_settings: {
        Row: {
          created_at: string
          extra: NonNullable<Json>
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          extra?: NonNullable<Json>
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          extra?: NonNullable<Json>
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_payroll_lines: {
        Row: {
          base_salary: number | null
          cells: NonNullable<Json>
          created_at: string
          deductions: number | null
          deleted_at: string | null
          employee_id: string | null
          employee_name: string | null
          extra: NonNullable<Json>
          id: string
          incentives: number | null
          insurance: number | null
          job_title: string | null
          net: number | null
          run_id: string
          tax: number | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          base_salary?: number | null
          cells?: NonNullable<Json>
          created_at?: string
          deductions?: number | null
          deleted_at?: string | null
          employee_id?: string | null
          employee_name?: string | null
          extra?: NonNullable<Json>
          id: string
          incentives?: number | null
          insurance?: number | null
          job_title?: string | null
          net?: number | null
          run_id: string
          tax?: number | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          base_salary?: number | null
          cells?: NonNullable<Json>
          created_at?: string
          deductions?: number | null
          deleted_at?: string | null
          employee_id?: string | null
          employee_name?: string | null
          extra?: NonNullable<Json>
          id?: string
          incentives?: number | null
          insurance?: number | null
          job_title?: string | null
          net?: number | null
          run_id?: string
          tax?: number | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_payroll_lines_workspace_id_employee_id_fkey"
            columns: ["workspace_id", "employee_id"]
            isOneToOne: false
            referencedRelation: "erp_employees"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "erp_payroll_lines_workspace_id_run_id_fkey"
            columns: ["workspace_id", "run_id"]
            isOneToOne: false
            referencedRelation: "erp_payroll_runs"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_payroll_runs: {
        Row: {
          audit: NonNullable<Json>
          created_at: string
          deleted_at: string | null
          extra: NonNullable<Json>
          id: string
          journal_ref: string | null
          paid_at: string | null
          period_key: string
          settings_snapshot: NonNullable<Json>
          status: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          audit?: NonNullable<Json>
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id: string
          journal_ref?: string | null
          paid_at?: string | null
          period_key: string
          settings_snapshot?: NonNullable<Json>
          status?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          audit?: NonNullable<Json>
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id?: string
          journal_ref?: string | null
          paid_at?: string | null
          period_key?: string
          settings_snapshot?: NonNullable<Json>
          status?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_payroll_sheet_layout: {
        Row: {
          created_at: string
          id: string
          layout: NonNullable<Json>
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id: string
          layout?: NonNullable<Json>
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          layout?: NonNullable<Json>
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_payroll_sheet_removed: {
        Row: {
          created_at: string
          extra: NonNullable<Json>
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          extra?: NonNullable<Json>
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          extra?: NonNullable<Json>
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_payroll_sync_events: {
        Row: {
          action: string | null
          at: string
          created_at: string
          detail: string | null
          extra: NonNullable<Json>
          id: string
          period_key: string | null
          source: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          action?: string | null
          at?: string
          created_at?: string
          detail?: string | null
          extra?: NonNullable<Json>
          id: string
          period_key?: string | null
          source?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          action?: string | null
          at?: string
          created_at?: string
          detail?: string | null
          extra?: NonNullable<Json>
          id?: string
          period_key?: string | null
          source?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_performance_adjustments: {
        Row: {
          amount: number | null
          created_at: string
          deleted_at: string | null
          employee_id: string | null
          extra: NonNullable<Json>
          id: string
          reason: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          created_at?: string
          deleted_at?: string | null
          employee_id?: string | null
          extra?: NonNullable<Json>
          id: string
          reason?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          amount?: number | null
          created_at?: string
          deleted_at?: string | null
          employee_id?: string | null
          extra?: NonNullable<Json>
          id?: string
          reason?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_period_closings: {
        Row: {
          balances: NonNullable<Json>
          close_date: string
          close_type: string | null
          created_at: string
          deleted_at: string | null
          id: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          balances?: NonNullable<Json>
          close_date: string
          close_type?: string | null
          created_at?: string
          deleted_at?: string | null
          id: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          balances?: NonNullable<Json>
          close_date?: string
          close_type?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_portal_logins: {
        Row: {
          created_at: string
          deleted_at: string | null
          extra: NonNullable<Json>
          id: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_pos_discount_requests: {
        Row: {
          created_at: string
          deleted_at: string | null
          extra: NonNullable<Json>
          id: string
          status: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id: string
          status?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id?: string
          status?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_product_barcodes: {
        Row: {
          barcode: string
          created_at: string
          product_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          barcode: string
          created_at?: string
          product_id: string
          workspace_id: string
        }
        Update: {
          barcode?: string
          created_at?: string
          product_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_product_barcodes_workspace_id_product_id_fkey"
            columns: ["workspace_id", "product_id"]
            isOneToOne: false
            referencedRelation: "erp_products"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_product_branch_stock: {
        Row: {
          branch_id: string
          created_at: string
          extra: NonNullable<Json>
          product_id: string
          qty: number
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          created_at?: string
          extra?: NonNullable<Json>
          product_id: string
          qty?: number
          updated_at?: string
          workspace_id: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          extra?: NonNullable<Json>
          product_id?: string
          qty?: number
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_product_branch_stock_workspace_id_branch_id_fkey"
            columns: ["workspace_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "erp_activity_branches"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "erp_product_branch_stock_workspace_id_product_id_fkey"
            columns: ["workspace_id", "product_id"]
            isOneToOne: false
            referencedRelation: "erp_products"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_product_colors: {
        Row: {
          created_at: string
          deleted_at: string | null
          extra: NonNullable<Json>
          id: string
          name: string
          product_id: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id: string
          name: string
          product_id: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id?: string
          name?: string
          product_id?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_product_colors_workspace_id_product_id_fkey"
            columns: ["workspace_id", "product_id"]
            isOneToOne: false
            referencedRelation: "erp_products"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_product_components: {
        Row: {
          color: string | null
          component_product_id: string | null
          created_at: string
          deleted_at: string | null
          id: string
          kind: string
          name: string | null
          product_id: string
          qty: number
          sku: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          component_product_id?: string | null
          created_at?: string
          deleted_at?: string | null
          id: string
          kind: string
          name?: string | null
          product_id: string
          qty?: number
          sku?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          color?: string | null
          component_product_id?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          kind?: string
          name?: string | null
          product_id?: string
          qty?: number
          sku?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_product_components_workspace_id_component_product_id_fkey"
            columns: ["workspace_id", "component_product_id"]
            isOneToOne: false
            referencedRelation: "erp_products"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "erp_product_components_workspace_id_product_id_fkey"
            columns: ["workspace_id", "product_id"]
            isOneToOne: false
            referencedRelation: "erp_products"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_product_locations: {
        Row: {
          bin_id: string | null
          created_at: string
          deleted_at: string | null
          extra: NonNullable<Json>
          id: string
          layout_id: string | null
          product_id: string | null
          qty: number
          reason: string | null
          sku: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          bin_id?: string | null
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id: string
          layout_id?: string | null
          product_id?: string | null
          qty?: number
          reason?: string | null
          sku?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          bin_id?: string | null
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id?: string
          layout_id?: string | null
          product_id?: string | null
          qty?: number
          reason?: string | null
          sku?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_product_locations_workspace_id_layout_id_fkey"
            columns: ["workspace_id", "layout_id"]
            isOneToOne: false
            referencedRelation: "erp_warehouse_layouts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "erp_product_locations_workspace_id_product_id_fkey"
            columns: ["workspace_id", "product_id"]
            isOneToOne: false
            referencedRelation: "erp_products"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_product_prices: {
        Row: {
          amount: number
          color: string | null
          created_at: string
          deleted_at: string | null
          extra: NonNullable<Json>
          group_id: string | null
          id: string
          is_default: boolean
          kind: string
          label: string | null
          product_id: string
          source: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          color?: string | null
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          group_id?: string | null
          id: string
          is_default?: boolean
          kind: string
          label?: string | null
          product_id: string
          source: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          amount?: number
          color?: string | null
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          group_id?: string | null
          id?: string
          is_default?: boolean
          kind?: string
          label?: string | null
          product_id?: string
          source?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_product_prices_workspace_id_group_id_fkey"
            columns: ["workspace_id", "group_id"]
            isOneToOne: false
            referencedRelation: "erp_sales_groups"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "erp_product_prices_workspace_id_product_id_fkey"
            columns: ["workspace_id", "product_id"]
            isOneToOne: false
            referencedRelation: "erp_products"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_product_sale_units: {
        Row: {
          created_at: string
          deleted_at: string | null
          height_cm: number | null
          id: string
          inner_units: NonNullable<Json>
          length_cm: number | null
          pieces_per_unit: number
          product_id: string
          unit_name: string
          updated_at: string
          width_cm: number | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          height_cm?: number | null
          id: string
          inner_units?: NonNullable<Json>
          length_cm?: number | null
          pieces_per_unit?: number
          product_id: string
          unit_name: string
          updated_at?: string
          width_cm?: number | null
          workspace_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          height_cm?: number | null
          id?: string
          inner_units?: NonNullable<Json>
          length_cm?: number | null
          pieces_per_unit?: number
          product_id?: string
          unit_name?: string
          updated_at?: string
          width_cm?: number | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_product_sale_units_workspace_id_product_id_fkey"
            columns: ["workspace_id", "product_id"]
            isOneToOne: false
            referencedRelation: "erp_products"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_product_suppliers: {
        Row: {
          code_prefix: string | null
          created_at: string
          deleted_at: string | null
          extra: NonNullable<Json>
          id: string
          is_primary: boolean
          notes: string | null
          origin_country: string | null
          product_code: string | null
          product_id: string
          supplier_id: string | null
          supplier_product_name: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          code_prefix?: string | null
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id: string
          is_primary?: boolean
          notes?: string | null
          origin_country?: string | null
          product_code?: string | null
          product_id: string
          supplier_id?: string | null
          supplier_product_name?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          code_prefix?: string | null
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id?: string
          is_primary?: boolean
          notes?: string | null
          origin_country?: string | null
          product_code?: string | null
          product_id?: string
          supplier_id?: string | null
          supplier_product_name?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_product_suppliers_supplier_fk"
            columns: ["workspace_id", "supplier_id"]
            isOneToOne: false
            referencedRelation: "erp_parties"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "erp_product_suppliers_workspace_id_product_id_fkey"
            columns: ["workspace_id", "product_id"]
            isOneToOne: false
            referencedRelation: "erp_products"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_products: {
        Row: {
          allow_split_sale: boolean | null
          barcode_type: string | null
          category_id: string | null
          created_at: string
          default_sale_price: number | null
          deleted_at: string | null
          description: string | null
          extra: NonNullable<Json>
          id: string
          image_url: string | null
          image_url_2: string | null
          last_purchase_date: string | null
          last_purchase_price: number | null
          min_qty_alert: number | null
          name_ar: string
          name_en: string | null
          not_for_sale: boolean
          opening_qty: number | null
          opening_unit_cost: number | null
          origin_country_id: string | null
          pack_kind: string | null
          pdf_url: string | null
          pending_placement: boolean
          pieces_per_unit: number | null
          product_type: string | null
          sale_mode: string | null
          set_pieces: number | null
          shipping: NonNullable<Json>
          show_in_sales: boolean
          side_kind: string | null
          sku: string | null
          specs: string | null
          statement: string | null
          stock_entry_mode: string | null
          unit_id: string | null
          updated_at: string
          warehouse_sku: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          allow_split_sale?: boolean | null
          barcode_type?: string | null
          category_id?: string | null
          created_at?: string
          default_sale_price?: number | null
          deleted_at?: string | null
          description?: string | null
          extra?: NonNullable<Json>
          id: string
          image_url?: string | null
          image_url_2?: string | null
          last_purchase_date?: string | null
          last_purchase_price?: number | null
          min_qty_alert?: number | null
          name_ar: string
          name_en?: string | null
          not_for_sale?: boolean
          opening_qty?: number | null
          opening_unit_cost?: number | null
          origin_country_id?: string | null
          pack_kind?: string | null
          pdf_url?: string | null
          pending_placement?: boolean
          pieces_per_unit?: number | null
          product_type?: string | null
          sale_mode?: string | null
          set_pieces?: number | null
          shipping?: NonNullable<Json>
          show_in_sales?: boolean
          side_kind?: string | null
          sku?: string | null
          specs?: string | null
          statement?: string | null
          stock_entry_mode?: string | null
          unit_id?: string | null
          updated_at?: string
          warehouse_sku?: string | null
          workspace_id: string
        }
        Update: {
          allow_split_sale?: boolean | null
          barcode_type?: string | null
          category_id?: string | null
          created_at?: string
          default_sale_price?: number | null
          deleted_at?: string | null
          description?: string | null
          extra?: NonNullable<Json>
          id?: string
          image_url?: string | null
          image_url_2?: string | null
          last_purchase_date?: string | null
          last_purchase_price?: number | null
          min_qty_alert?: number | null
          name_ar?: string
          name_en?: string | null
          not_for_sale?: boolean
          opening_qty?: number | null
          opening_unit_cost?: number | null
          origin_country_id?: string | null
          pack_kind?: string | null
          pdf_url?: string | null
          pending_placement?: boolean
          pieces_per_unit?: number | null
          product_type?: string | null
          sale_mode?: string | null
          set_pieces?: number | null
          shipping?: NonNullable<Json>
          show_in_sales?: boolean
          side_kind?: string | null
          sku?: string | null
          specs?: string | null
          statement?: string | null
          stock_entry_mode?: string | null
          unit_id?: string | null
          updated_at?: string
          warehouse_sku?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_products_workspace_id_category_id_fkey"
            columns: ["workspace_id", "category_id"]
            isOneToOne: false
            referencedRelation: "erp_categories"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "erp_products_workspace_id_origin_country_id_fkey"
            columns: ["workspace_id", "origin_country_id"]
            isOneToOne: false
            referencedRelation: "erp_origin_countries"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "erp_products_workspace_id_unit_id_fkey"
            columns: ["workspace_id", "unit_id"]
            isOneToOne: false
            referencedRelation: "erp_units"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_promissory_notes: {
        Row: {
          amount: number
          collected_amount: number
          created_at: string
          deleted_at: string | null
          due_date: string | null
          extra: NonNullable<Json>
          id: string
          issue_date: string | null
          number: string | null
          party_id: string | null
          party_kind: string | null
          status: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          collected_amount?: number
          created_at?: string
          deleted_at?: string | null
          due_date?: string | null
          extra?: NonNullable<Json>
          id: string
          issue_date?: string | null
          number?: string | null
          party_id?: string | null
          party_kind?: string | null
          status?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          amount?: number
          collected_amount?: number
          created_at?: string
          deleted_at?: string | null
          due_date?: string | null
          extra?: NonNullable<Json>
          id?: string
          issue_date?: string | null
          number?: string | null
          party_id?: string | null
          party_kind?: string | null
          status?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_promissory_notes_workspace_id_party_id_fkey"
            columns: ["workspace_id", "party_id"]
            isOneToOne: false
            referencedRelation: "erp_parties"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_purchase_invoice_lines: {
        Row: {
          bay: string | null
          col: string | null
          created_at: string
          deleted_at: string | null
          extra: NonNullable<Json>
          id: string
          invoice_id: string
          name: string | null
          product_id: string | null
          qty: number
          room: string | null
          shelf: string | null
          sku: string | null
          unit_price: number
          updated_at: string
          warehouse_id: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          bay?: string | null
          col?: string | null
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id: string
          invoice_id: string
          name?: string | null
          product_id?: string | null
          qty?: number
          room?: string | null
          shelf?: string | null
          sku?: string | null
          unit_price?: number
          updated_at?: string
          warehouse_id?: string | null
          workspace_id: string
        }
        Update: {
          bay?: string | null
          col?: string | null
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id?: string
          invoice_id?: string
          name?: string | null
          product_id?: string | null
          qty?: number
          room?: string | null
          shelf?: string | null
          sku?: string | null
          unit_price?: number
          updated_at?: string
          warehouse_id?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_purchase_invoice_lines_workspace_id_invoice_id_fkey"
            columns: ["workspace_id", "invoice_id"]
            isOneToOne: false
            referencedRelation: "erp_purchase_invoices"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "erp_purchase_invoice_lines_workspace_id_product_id_fkey"
            columns: ["workspace_id", "product_id"]
            isOneToOne: false
            referencedRelation: "erp_products"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "erp_purchase_invoice_lines_workspace_id_warehouse_id_fkey"
            columns: ["workspace_id", "warehouse_id"]
            isOneToOne: false
            referencedRelation: "erp_warehouses"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_purchase_invoices: {
        Row: {
          amount_egp: number
          amount_foreign: number | null
          confirmed: boolean
          created_at: string
          currency: string | null
          deleted_at: string | null
          discount: number
          doc_date: string | null
          exchange_rate: number | null
          extra: NonNullable<Json>
          id: string
          invoice_kind: string | null
          paid_amount: number
          shipping_type: string | null
          status: string | null
          subtotal_egp: number
          supplier_id: string | null
          supplier_name: string | null
          tax: number
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_egp?: number
          amount_foreign?: number | null
          confirmed?: boolean
          created_at?: string
          currency?: string | null
          deleted_at?: string | null
          discount?: number
          doc_date?: string | null
          exchange_rate?: number | null
          extra?: NonNullable<Json>
          id: string
          invoice_kind?: string | null
          paid_amount?: number
          shipping_type?: string | null
          status?: string | null
          subtotal_egp?: number
          supplier_id?: string | null
          supplier_name?: string | null
          tax?: number
          updated_at?: string
          workspace_id: string
        }
        Update: {
          amount_egp?: number
          amount_foreign?: number | null
          confirmed?: boolean
          created_at?: string
          currency?: string | null
          deleted_at?: string | null
          discount?: number
          doc_date?: string | null
          exchange_rate?: number | null
          extra?: NonNullable<Json>
          id?: string
          invoice_kind?: string | null
          paid_amount?: number
          shipping_type?: string | null
          status?: string | null
          subtotal_egp?: number
          supplier_id?: string | null
          supplier_name?: string | null
          tax?: number
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_purchase_invoices_workspace_id_supplier_id_fkey"
            columns: ["workspace_id", "supplier_id"]
            isOneToOne: false
            referencedRelation: "erp_parties"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_purchase_returns: {
        Row: {
          amount: number
          created_at: string
          deleted_at: string | null
          doc_date: string | null
          extra: NonNullable<Json>
          id: string
          invoice_id: string | null
          qty: number
          sku: string | null
          status: string | null
          supplier_id: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          created_at?: string
          deleted_at?: string | null
          doc_date?: string | null
          extra?: NonNullable<Json>
          id: string
          invoice_id?: string | null
          qty?: number
          sku?: string | null
          status?: string | null
          supplier_id?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          deleted_at?: string | null
          doc_date?: string | null
          extra?: NonNullable<Json>
          id?: string
          invoice_id?: string | null
          qty?: number
          sku?: string | null
          status?: string | null
          supplier_id?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_real_estate: {
        Row: {
          area_display: string | null
          area_m2: number | null
          created_at: string
          deleted_at: string | null
          extra: NonNullable<Json>
          id: string
          name: string | null
          rent_amount: number | null
          rent_display: string | null
          status: string | null
          type: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          area_display?: string | null
          area_m2?: number | null
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id: string
          name?: string | null
          rent_amount?: number | null
          rent_display?: string | null
          status?: string | null
          type?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          area_display?: string | null
          area_m2?: number | null
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id?: string
          name?: string | null
          rent_amount?: number | null
          rent_display?: string | null
          status?: string | null
          type?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_receipts: {
        Row: {
          bay: string | null
          col: string | null
          created_at: string
          deleted_at: string | null
          doc_date: string | null
          extra: NonNullable<Json>
          id: string
          purchase_invoice_ref: string | null
          room: string | null
          shelf: string | null
          status: string | null
          supplier_id: string | null
          updated_at: string
          warehouse: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          bay?: string | null
          col?: string | null
          created_at?: string
          deleted_at?: string | null
          doc_date?: string | null
          extra?: NonNullable<Json>
          id: string
          purchase_invoice_ref?: string | null
          room?: string | null
          shelf?: string | null
          status?: string | null
          supplier_id?: string | null
          updated_at?: string
          warehouse?: string | null
          workspace_id: string
        }
        Update: {
          bay?: string | null
          col?: string | null
          created_at?: string
          deleted_at?: string | null
          doc_date?: string | null
          extra?: NonNullable<Json>
          id?: string
          purchase_invoice_ref?: string | null
          room?: string | null
          shelf?: string | null
          status?: string | null
          supplier_id?: string | null
          updated_at?: string
          warehouse?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_receipts_workspace_id_supplier_id_fkey"
            columns: ["workspace_id", "supplier_id"]
            isOneToOne: false
            referencedRelation: "erp_parties"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_sales_groups: {
        Row: {
          active: boolean
          created_at: string
          deleted_at: string | null
          id: string
          name: string
          price_field: string | null
          sort_order: number
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          deleted_at?: string | null
          id: string
          name: string
          price_field?: string | null
          sort_order?: number
          updated_at?: string
          workspace_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          deleted_at?: string | null
          id?: string
          name?: string
          price_field?: string | null
          sort_order?: number
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_sales_returns: {
        Row: {
          amount: number
          created_at: string
          deleted_at: string | null
          doc_date: string | null
          extra: NonNullable<Json>
          id: string
          invoice_id: string | null
          party_id: string | null
          qty: number
          reason: string | null
          sku: string | null
          status: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          created_at?: string
          deleted_at?: string | null
          doc_date?: string | null
          extra?: NonNullable<Json>
          id: string
          invoice_id?: string | null
          party_id?: string | null
          qty?: number
          reason?: string | null
          sku?: string | null
          status?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          deleted_at?: string | null
          doc_date?: string | null
          extra?: NonNullable<Json>
          id?: string
          invoice_id?: string | null
          party_id?: string | null
          qty?: number
          reason?: string | null
          sku?: string | null
          status?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_sales_returns_workspace_id_invoice_id_fkey"
            columns: ["workspace_id", "invoice_id"]
            isOneToOne: false
            referencedRelation: "erp_invoices"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "erp_sales_returns_workspace_id_party_id_fkey"
            columns: ["workspace_id", "party_id"]
            isOneToOne: false
            referencedRelation: "erp_parties"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_serials: {
        Row: {
          chassis_no: string | null
          created_at: string
          deleted_at: string | null
          extra: NonNullable<Json>
          id: string
          motor_no: string | null
          sku: string | null
          status: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          chassis_no?: string | null
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id: string
          motor_no?: string | null
          sku?: string | null
          status?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          chassis_no?: string | null
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id?: string
          motor_no?: string | null
          sku?: string | null
          status?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_shifts: {
        Row: {
          created_at: string
          deleted_at: string | null
          end_time: string | null
          id: string
          name: string
          split: Json | null
          start_time: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          end_time?: string | null
          id: string
          name: string
          split?: Json | null
          start_time?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          end_time?: string | null
          id?: string
          name?: string
          split?: Json | null
          start_time?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_shipments: {
        Row: {
          carrier: string | null
          created_at: string
          deleted_at: string | null
          eta: string | null
          extra: NonNullable<Json>
          id: string
          name: string | null
          notes: string | null
          status: string | null
          tracking: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          carrier?: string | null
          created_at?: string
          deleted_at?: string | null
          eta?: string | null
          extra?: NonNullable<Json>
          id: string
          name?: string | null
          notes?: string | null
          status?: string | null
          tracking?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          carrier?: string | null
          created_at?: string
          deleted_at?: string | null
          eta?: string | null
          extra?: NonNullable<Json>
          id?: string
          name?: string | null
          notes?: string | null
          status?: string | null
          tracking?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_side_kinds: {
        Row: {
          created_at: string
          deleted_at: string | null
          id: string
          label_a: string
          label_b: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          id: string
          label_a: string
          label_b: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          id?: string
          label_a?: string
          label_b?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_slotting_plans: {
        Row: {
          created_at: string
          deleted_at: string | null
          extra: NonNullable<Json>
          id: string
          layout_id: string | null
          status: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id: string
          layout_id?: string | null
          status?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id?: string
          layout_id?: string | null
          status?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_slotting_plans_workspace_id_layout_id_fkey"
            columns: ["workspace_id", "layout_id"]
            isOneToOne: false
            referencedRelation: "erp_warehouse_layouts"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_slotting_rules: {
        Row: {
          created_at: string
          deleted_at: string | null
          id: string
          layout_id: string | null
          rule: NonNullable<Json>
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          id: string
          layout_id?: string | null
          rule?: NonNullable<Json>
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          id?: string
          layout_id?: string | null
          rule?: NonNullable<Json>
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_stock_applied_movements: {
        Row: {
          movement_id: string
          qty_in: number
          qty_out: number
          ref_id: string | null
          ref_type: string | null
          sku: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          movement_id: string
          qty_in?: number
          qty_out?: number
          ref_id?: string | null
          ref_type?: string | null
          sku: string
          workspace_id: string
        }
        Update: {
          movement_id?: string
          qty_in?: number
          qty_out?: number
          ref_id?: string | null
          ref_type?: string | null
          sku?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_stock_balances: {
        Row: {
          qty: number
          side_a: number
          side_b: number
          sku: string
          updated_at: string
          updated_by: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          qty?: number
          side_a?: number
          side_b?: number
          sku: string
          updated_at?: string
          updated_by?: string | null
          workspace_id: string
        }
        Update: {
          qty?: number
          side_a?: number
          side_b?: number
          sku?: string
          updated_at?: string
          updated_by?: string | null
          workspace_id?: string
        }
        Relationships: []
      }
      erp_stock_holds: {
        Row: {
          created_at: string
          deleted_at: string | null
          id: string
          line_id: string | null
          product_name: string | null
          qty: number
          session_id: string
          sku: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          id: string
          line_id?: string | null
          product_name?: string | null
          qty?: number
          session_id: string
          sku: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          id?: string
          line_id?: string | null
          product_name?: string | null
          qty?: number
          session_id?: string
          sku?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_stock_lots: {
        Row: {
          bay: string | null
          col: string | null
          created_at: string
          deleted_at: string | null
          extra: NonNullable<Json>
          id: string
          lot_ref: string | null
          min_qty: number | null
          product_id: string | null
          qty: number
          received_at: string | null
          room: string | null
          sale_price: number | null
          shelf: string | null
          sku: string
          status: string | null
          unit: string | null
          updated_at: string
          warehouse_id: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          bay?: string | null
          col?: string | null
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id: string
          lot_ref?: string | null
          min_qty?: number | null
          product_id?: string | null
          qty?: number
          received_at?: string | null
          room?: string | null
          sale_price?: number | null
          shelf?: string | null
          sku: string
          status?: string | null
          unit?: string | null
          updated_at?: string
          warehouse_id?: string | null
          workspace_id: string
        }
        Update: {
          bay?: string | null
          col?: string | null
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id?: string
          lot_ref?: string | null
          min_qty?: number | null
          product_id?: string | null
          qty?: number
          received_at?: string | null
          room?: string | null
          sale_price?: number | null
          shelf?: string | null
          sku?: string
          status?: string | null
          unit?: string | null
          updated_at?: string
          warehouse_id?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_stock_lots_workspace_id_product_id_fkey"
            columns: ["workspace_id", "product_id"]
            isOneToOne: false
            referencedRelation: "erp_products"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "erp_stock_lots_workspace_id_warehouse_id_fkey"
            columns: ["workspace_id", "warehouse_id"]
            isOneToOne: false
            referencedRelation: "erp_warehouses"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_stock_movements: {
        Row: {
          bay: string | null
          col: string | null
          created_at: string
          deleted_at: string | null
          id: string
          moved_on: string
          note: string | null
          product_id: string | null
          product_name: string | null
          qty_in: number
          qty_out: number
          ref_id: string | null
          ref_type: string | null
          room: string | null
          sale_price: number | null
          shelf: string | null
          sku: string
          updated_at: string
          warehouse_id: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          bay?: string | null
          col?: string | null
          created_at?: string
          deleted_at?: string | null
          id: string
          moved_on: string
          note?: string | null
          product_id?: string | null
          product_name?: string | null
          qty_in?: number
          qty_out?: number
          ref_id?: string | null
          ref_type?: string | null
          room?: string | null
          sale_price?: number | null
          shelf?: string | null
          sku: string
          updated_at?: string
          warehouse_id?: string | null
          workspace_id: string
        }
        Update: {
          bay?: string | null
          col?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          moved_on?: string
          note?: string | null
          product_id?: string | null
          product_name?: string | null
          qty_in?: number
          qty_out?: number
          ref_id?: string | null
          ref_type?: string | null
          room?: string | null
          sale_price?: number | null
          shelf?: string | null
          sku?: string
          updated_at?: string
          warehouse_id?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_stock_movements_workspace_id_product_id_fkey"
            columns: ["workspace_id", "product_id"]
            isOneToOne: false
            referencedRelation: "erp_products"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "erp_stock_movements_workspace_id_warehouse_id_fkey"
            columns: ["workspace_id", "warehouse_id"]
            isOneToOne: false
            referencedRelation: "erp_warehouses"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_stocktake_sessions: {
        Row: {
          created_at: string
          deleted_at: string | null
          doc_date: string | null
          extra: NonNullable<Json>
          id: string
          status: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          doc_date?: string | null
          extra?: NonNullable<Json>
          id: string
          status?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          doc_date?: string | null
          extra?: NonNullable<Json>
          id?: string
          status?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_suggestions: {
        Row: {
          category: string | null
          content: string | null
          created_at: string
          deleted_at: string | null
          extra: NonNullable<Json>
          id: string
          rejection_reason: string | null
          reviewer_notes: string | null
          status: string | null
          submitter_name: string | null
          submitter_type: string | null
          title: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          content?: string | null
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id: string
          rejection_reason?: string | null
          reviewer_notes?: string | null
          status?: string | null
          submitter_name?: string | null
          submitter_type?: string | null
          title?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          category?: string | null
          content?: string | null
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id?: string
          rejection_reason?: string | null
          reviewer_notes?: string | null
          status?: string | null
          submitter_name?: string | null
          submitter_type?: string | null
          title?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_supplier_groups: {
        Row: {
          active: boolean
          created_at: string
          deleted_at: string | null
          id: string
          name: string
          sort_order: number
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          deleted_at?: string | null
          id: string
          name: string
          sort_order?: number
          updated_at?: string
          workspace_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          deleted_at?: string | null
          id?: string
          name?: string
          sort_order?: number
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_sync_kv: {
        Row: {
          storage_key: string
          updated_at: string
          updated_at_ms: number
          value: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          storage_key: string
          updated_at?: string
          updated_at_ms?: number
          value?: string
          workspace_id: string
        }
        Update: {
          storage_key?: string
          updated_at?: string
          updated_at_ms?: number
          value?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_sync_kv_archive: {
        Row: {
          archived_at: string
          storage_key: string
          updated_at: string
          updated_at_ms: number
          value: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string
          storage_key: string
          updated_at?: string
          updated_at_ms?: number
          value?: string
          workspace_id: string
        }
        Update: {
          archived_at?: string
          storage_key?: string
          updated_at?: string
          updated_at_ms?: number
          value?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_transfers: {
        Row: {
          by: string | null
          created_at: string
          deleted_at: string | null
          doc_date: string | null
          extra: NonNullable<Json>
          from_bay: string | null
          from_col: string | null
          from_room: string | null
          from_shelf: string | null
          from_warehouse: string | null
          id: string
          qty: number
          sku: string | null
          to_bay: string | null
          to_col: string | null
          to_room: string | null
          to_shelf: string | null
          to_warehouse: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          by?: string | null
          created_at?: string
          deleted_at?: string | null
          doc_date?: string | null
          extra?: NonNullable<Json>
          from_bay?: string | null
          from_col?: string | null
          from_room?: string | null
          from_shelf?: string | null
          from_warehouse?: string | null
          id: string
          qty?: number
          sku?: string | null
          to_bay?: string | null
          to_col?: string | null
          to_room?: string | null
          to_shelf?: string | null
          to_warehouse?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          by?: string | null
          created_at?: string
          deleted_at?: string | null
          doc_date?: string | null
          extra?: NonNullable<Json>
          from_bay?: string | null
          from_col?: string | null
          from_room?: string | null
          from_shelf?: string | null
          from_warehouse?: string | null
          id?: string
          qty?: number
          sku?: string | null
          to_bay?: string | null
          to_col?: string | null
          to_room?: string | null
          to_shelf?: string | null
          to_warehouse?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_treasury_transactions: {
        Row: {
          amount: number
          amount_display: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          description: string | null
          extra: NonNullable<Json>
          finalized: boolean
          id: string
          party_id: string | null
          pay_via: string | null
          reference: string | null
          status: string
          tx_date: string | null
          tx_type: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          amount_display?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          description?: string | null
          extra?: NonNullable<Json>
          finalized?: boolean
          id: string
          party_id?: string | null
          pay_via?: string | null
          reference?: string | null
          status?: string
          tx_date?: string | null
          tx_type?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          amount?: number
          amount_display?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          description?: string | null
          extra?: NonNullable<Json>
          finalized?: boolean
          id?: string
          party_id?: string | null
          pay_via?: string | null
          reference?: string | null
          status?: string
          tx_date?: string | null
          tx_type?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_units: {
        Row: {
          allow_fractions: boolean
          created_at: string
          deleted_at: string | null
          extra: NonNullable<Json>
          id: string
          name: string
          pieces_per_unit: number
          short_name: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          allow_fractions?: boolean
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id: string
          name: string
          pieces_per_unit?: number
          short_name?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          allow_fractions?: boolean
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id?: string
          name?: string
          pieces_per_unit?: number
          short_name?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      erp_warehouse_layouts: {
        Row: {
          created_at: string
          deleted_at: string | null
          dims: NonNullable<Json>
          extra: NonNullable<Json>
          id: string
          name: string | null
          racks: NonNullable<Json>
          updated_at: string
          warehouse_id: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          dims?: NonNullable<Json>
          extra?: NonNullable<Json>
          id: string
          name?: string | null
          racks?: NonNullable<Json>
          updated_at?: string
          warehouse_id?: string | null
          workspace_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          dims?: NonNullable<Json>
          extra?: NonNullable<Json>
          id?: string
          name?: string | null
          racks?: NonNullable<Json>
          updated_at?: string
          warehouse_id?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_warehouse_layouts_workspace_id_warehouse_id_fkey"
            columns: ["workspace_id", "warehouse_id"]
            isOneToOne: false
            referencedRelation: "erp_warehouses"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_warehouse_nodes: {
        Row: {
          bay_kind: string | null
          created_at: string
          deleted_at: string | null
          id: string
          name: string
          node_type: string
          parent_id: string | null
          sort_order: number
          updated_at: string
          warehouse_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          bay_kind?: string | null
          created_at?: string
          deleted_at?: string | null
          id: string
          name: string
          node_type: string
          parent_id?: string | null
          sort_order?: number
          updated_at?: string
          warehouse_id: string
          workspace_id: string
        }
        Update: {
          bay_kind?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          name?: string
          node_type?: string
          parent_id?: string | null
          sort_order?: number
          updated_at?: string
          warehouse_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_warehouse_nodes_workspace_id_parent_id_fkey"
            columns: ["workspace_id", "parent_id"]
            isOneToOne: false
            referencedRelation: "erp_warehouse_nodes"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "erp_warehouse_nodes_workspace_id_warehouse_id_fkey"
            columns: ["workspace_id", "warehouse_id"]
            isOneToOne: false
            referencedRelation: "erp_warehouses"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_warehouses: {
        Row: {
          branch_id: string | null
          capacity: number | null
          code: string
          created_at: string
          deleted_at: string | null
          id: string
          is_active: boolean
          location: string | null
          manager_name: string | null
          name: string
          notes: string | null
          type: string | null
          updated_at: string
          used: number | null
          workspace_id: string
          year: number | null
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          capacity?: number | null
          code: string
          created_at?: string
          deleted_at?: string | null
          id: string
          is_active?: boolean
          location?: string | null
          manager_name?: string | null
          name: string
          notes?: string | null
          type?: string | null
          updated_at?: string
          used?: number | null
          workspace_id: string
          year?: number | null
        }
        Update: {
          branch_id?: string | null
          capacity?: number | null
          code?: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          is_active?: boolean
          location?: string | null
          manager_name?: string | null
          name?: string
          notes?: string | null
          type?: string | null
          updated_at?: string
          used?: number | null
          workspace_id?: string
          year?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "erp_warehouses_workspace_id_branch_id_fkey"
            columns: ["workspace_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "erp_activity_branches"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      erp_work_locations: {
        Row: {
          activity_branch_id: string | null
          created_at: string
          deleted_at: string | null
          extra: NonNullable<Json>
          id: string
          kind: string | null
          lat: string | null
          lng: string | null
          name: string
          radius_meters: number | null
          single_punch: boolean | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          activity_branch_id?: string | null
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id: string
          kind?: string | null
          lat?: string | null
          lng?: string | null
          name: string
          radius_meters?: number | null
          single_punch?: boolean | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          activity_branch_id?: string | null
          created_at?: string
          deleted_at?: string | null
          extra?: NonNullable<Json>
          id?: string
          kind?: string | null
          lat?: string | null
          lng?: string | null
          name?: string
          radius_meters?: number | null
          single_punch?: boolean | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_work_locations_workspace_id_activity_branch_id_fkey"
            columns: ["workspace_id", "activity_branch_id"]
            isOneToOne: false
            referencedRelation: "erp_activity_branches"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      google_oauth_tokens: {
        Row: {
          access_expires_at: string | null
          access_token: string | null
          account_name: string | null
          connected_at: string
          email: string | null
          refresh_token: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          access_expires_at?: string | null
          access_token?: string | null
          account_name?: string | null
          connected_at?: string
          email?: string | null
          refresh_token?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          access_expires_at?: string | null
          access_token?: string | null
          account_name?: string | null
          connected_at?: string
          email?: string | null
          refresh_token?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
        }
        Update: {
          id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
        }
        Update: {
          id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      erp_account_lookup: {
        Args: { p_code: string; p_workspace: string }
        Returns: {
          account_code: string
          account_name: string
        }[]
      }
      erp_adjust_stock: {
        Args: { p_payload: Json; p_workspace: string }
        Returns: Json
      }
      erp_archive_sync_kv: { Args: { p_workspace: string }; Returns: number }
      erp_begin_rpc_write: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      erp_can: { Args: { p_permission: string }; Returns: boolean }
      erp_canonical_sku: {
        Args: { p_aliases: Json; p_product_id: string; p_sku: string }
        Returns: string
      }
      erp_canonical_stock_id: {
        Args: { p_sku_or_product_id: string; p_workspace: string }
        Returns: string
      }
      erp_confirm_sales_invoice: {
        Args: { p_invoice_id: string; p_payload: Json; p_workspace: string }
        Returns: Json
      }
      erp_current_employee_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      erp_current_role: { Args: Record<PropertyKey, never>; Returns: string }
      erp_current_staff_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      erp_current_workspace: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      erp_gov_code: {
        Args: { p_fallback: string; p_key: string; p_workspace: string }
        Returns: string
      }
      erp_hr_default_permissions: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      erp_inventory_apply_delta: {
        Args: {
          p_aliases: Json
          p_delta: number
          p_inventory: Json
          p_meta: Json
          p_sku: string
        }
        Returns: Json
      }
      erp_is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      erp_is_employee: { Args: Record<PropertyKey, never>; Returns: boolean }
      erp_is_staff: { Args: Record<PropertyKey, never>; Returns: boolean }
      erp_jl: {
        Args: {
          p_code: string
          p_credit: number
          p_debit: number
          p_desc?: string
          p_name: string
        }
        Returns: Json
      }
      erp_jsonb_merge_object_arrays: {
        Args: { new_txt: string; old_txt: string }
        Returns: string
      }
      erp_jsonb_text_array: { Args: { src: string }; Returns: Json }
      erp_jsonb_upsert_by_id: {
        Args: { p_old: Json; p_rows: Json }
        Returns: Json
      }
      erp_jwt_access_scope: { Args: Record<PropertyKey, never>; Returns: Json }
      erp_jwt_permissions: { Args: Record<PropertyKey, never>; Returns: Json }
      erp_kv_lock: {
        Args: { p_key: string; p_workspace: string }
        Returns: string
      }
      erp_kv_set: {
        Args: { p_key: string; p_value: Json; p_workspace: string }
        Returns: undefined
      }
      erp_lock_and_apply_stock: {
        Args: {
          p_movement_id: string
          p_note: string
          p_product_name: string
          p_qty_in: number
          p_qty_out: number
          p_ref_id: string
          p_ref_type: string
          p_reject_negative?: boolean
          p_side_a: number
          p_side_b: number
          p_sku_or_product_id: string
          p_workspace: string
        }
        Returns: number
      }
      erp_lookup_auth_secret: {
        Args: { p_login: string; p_workspace: string }
        Returns: {
          login_email: string
          password_hash: string
          subject_id: string
          subject_type: string
        }[]
      }
      erp_pos_checkout: {
        Args: {
          p_idempotency_key: string
          p_payload: Json
          p_workspace_id: string
        }
        Returns: Json
      }
      erp_post_journal: {
        Args: { p_payload: Json; p_workspace: string }
        Returns: Json
      }
      erp_post_journal_internal: {
        Args: {
          p_date: string
          p_description: string
          p_id: string
          p_lines: Json
          p_party_id: string
          p_party_name: string
          p_party_type: string
          p_reference: string
          p_reference_type: string
          p_workspace: string
        }
        Returns: undefined
      }
      erp_post_payment_or_receipt: {
        Args: { p_payload: Json; p_workspace: string }
        Returns: Json
      }
      erp_post_purchase_invoice: {
        Args: { p_invoice_id: string; p_payload: Json; p_workspace: string }
        Returns: Json
      }
      erp_post_purchase_return: {
        Args: { p_payload: Json; p_return_id: string; p_workspace: string }
        Returns: Json
      }
      erp_post_sales_return: {
        Args: { p_payload: Json; p_return_id: string; p_workspace: string }
        Returns: Json
      }
      erp_post_treasury: {
        Args: { p_payload: Json; p_workspace: string }
        Returns: Json
      }
      erp_product_stock_factors: {
        Args: { p_canonical: string; p_side: string; p_workspace: string }
        Returns: {
          pair_factor: number
          pieces_per_unit: number
          product_id: string
          product_name: string
        }[]
      }
      erp_punch_attendance: {
        Args: { p_payload: Json; p_workspace: string }
        Returns: Json
      }
      erp_receive_goods: {
        Args: { p_payload: Json; p_receipt_id: string; p_workspace: string }
        Returns: Json
      }
      erp_report_dashboard: { Args: { p_workspace: string }; Returns: Json }
      erp_report_financial: { Args: { p_workspace: string }; Returns: Json }
      erp_report_profit_loss: { Args: { p_workspace: string }; Returns: Json }
      erp_require_permission: {
        Args: { p_permission: string }
        Returns: undefined
      }
      erp_require_pos_checkout_auth: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      erp_require_staff: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      erp_require_workspace: { Args: { p_workspace: string }; Returns: string }
      erp_reverse_journal: {
        Args: { p_entry_id: string; p_workspace: string }
        Returns: Json
      }
      erp_sale_stock_pieces: {
        Args: { p_line: Json; p_workspace: string }
        Returns: {
          canonical: string
          pieces: number
          product_name: string
          side_a: number
          side_b: number
        }[]
      }
      erp_scope_allows: {
        Args: { p_id: string; p_kind: string }
        Returns: boolean
      }
      erp_set_kv_write_freeze: {
        Args: { p_frozen: boolean; p_reason?: string; p_workspace: string }
        Returns: undefined
      }
      erp_stock_alias_map: { Args: { p_catalog: Json }; Returns: Json }
      erp_stock_seed_sku: {
        Args: {
          p_aliases: Json
          p_catalog: Json
          p_inventory: Json
          p_movements: Json
          p_sku: string
          p_workspace: string
        }
        Returns: undefined
      }
      erp_stock_seed_workspace: {
        Args: { p_workspace: string }
        Returns: undefined
      }
      erp_transfer_stock: {
        Args: { p_payload: Json; p_workspace: string }
        Returns: Json
      }
      erp_upsert_auth_secret: {
        Args: {
          p_login_email: string
          p_password_hash: string
          p_subject_id: string
          p_subject_type: string
          p_workspace: string
        }
        Returns: Json
      }
      erp_upsert_invoice_from_payload: {
        Args: { p_invoice_id: string; p_payload: Json; p_workspace: string }
        Returns: undefined
      }
      erp_ws_ok: { Args: { p_workspace: string }; Returns: boolean }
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
  private: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const
