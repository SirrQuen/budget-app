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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      accounts: {
        Row: {
          account_icon: string | null
          account_name: string
          account_type: string
          color: string | null
          created_at: string
          id: string
          institution: string | null
          is_active: boolean
          opening_balance: number
          opening_date: string
          opening_set_at: string
          updated_at: string
          userid: string
        }
        ComputedFields: never
        Insert: {
          account_icon?: string | null
          account_name: string
          account_type: string
          color?: string | null
          created_at?: string
          id?: string
          institution?: string | null
          is_active?: boolean
          opening_balance?: number
          opening_date?: string
          opening_set_at?: string
          updated_at?: string
          userid: string
        }
        Update: {
          account_icon?: string | null
          account_name?: string
          account_type?: string
          color?: string | null
          created_at?: string
          id?: string
          institution?: string | null
          is_active?: boolean
          opening_balance?: number
          opening_date?: string
          opening_set_at?: string
          updated_at?: string
          userid?: string
        }
        Relationships: [
          {
            foreignKeyName: "accounts_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      bank_holidays: {
        Row: {
          date: string
          label: string
        }
        ComputedFields: never
        Insert: {
          date: string
          label: string
        }
        Update: {
          date?: string
          label?: string
        }
        Relationships: []
      }
      beta_applications: {
        Row: {
          age_range: string
          availability: string
          challenge: string
          comfortable: string
          consented_at: string
          created_at: string
          describes: string
          email: string
          experience: string
          frequency: string
          full_name: string
          heard_from: string | null
          id: string
          invite_code_entered: string | null
          money_methods: string[]
          reason: string
          updated_at: string
          want: string
        }
        ComputedFields: never
        Insert: {
          age_range: string
          availability: string
          challenge: string
          comfortable: string
          consented_at: string
          created_at?: string
          describes: string
          email: string
          experience: string
          frequency: string
          full_name: string
          heard_from?: string | null
          id?: string
          invite_code_entered?: string | null
          money_methods: string[]
          reason: string
          updated_at?: string
          want: string
        }
        Update: {
          age_range?: string
          availability?: string
          challenge?: string
          comfortable?: string
          consented_at?: string
          created_at?: string
          describes?: string
          email?: string
          experience?: string
          frequency?: string
          full_name?: string
          heard_from?: string | null
          id?: string
          invite_code_entered?: string | null
          money_methods?: string[]
          reason?: string
          updated_at?: string
          want?: string
        }
        Relationships: []
      }
      beta_survey_responses: {
        Row: {
          confusing: string | null
          days_opened: number
          missing: string | null
          most_used: string
          qualified: boolean
          submitted_at: string
          usefulness: number
          userid: string
          would_pay: string
        }
        ComputedFields: never
        Insert: {
          confusing?: string | null
          days_opened: number
          missing?: string | null
          most_used: string
          qualified: boolean
          submitted_at?: string
          usefulness: number
          userid: string
          would_pay: string
        }
        Update: {
          confusing?: string | null
          days_opened?: number
          missing?: string | null
          most_used?: string
          qualified?: boolean
          submitted_at?: string
          usefulness?: number
          userid?: string
          would_pay?: string
        }
        Relationships: [
          {
            foreignKeyName: "beta_survey_responses_userid_fkey"
            columns: ["userid"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_consents: {
        Row: {
          checkout_session_id: string
          consented_at: string
          id: string
          plan: string
          shown: NonNullable<Json>
          userid: string
          wording: string
          wording_version: string
        }
        ComputedFields: never
        Insert: {
          checkout_session_id: string
          consented_at?: string
          id?: string
          plan: string
          shown: NonNullable<Json>
          userid: string
          wording: string
          wording_version: string
        }
        Update: {
          checkout_session_id?: string
          consented_at?: string
          id?: string
          plan?: string
          shown?: NonNullable<Json>
          userid?: string
          wording?: string
          wording_version?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_consents_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_customers: {
        Row: {
          created_at: string
          stripe_customer_id: string
          userid: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          stripe_customer_id: string
          userid: string
        }
        Update: {
          created_at?: string
          stripe_customer_id?: string
          userid?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_customers_userid_fkey"
            columns: ["userid"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_emails: {
        Row: {
          attempts: number
          body: string | null
          created_at: string
          id: number
          kind: string
          last_status: string
          not_sent_at: string | null
          payload: NonNullable<Json>
          pending_request_id: number | null
          pending_sent_at: string | null
          ref: string
          sent_at: string | null
          subject: string | null
          userid: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          body?: string | null
          created_at?: string
          id?: never
          kind: string
          last_status?: string
          not_sent_at?: string | null
          payload?: NonNullable<Json>
          pending_request_id?: number | null
          pending_sent_at?: string | null
          ref: string
          sent_at?: string | null
          subject?: string | null
          userid?: string | null
        }
        Update: {
          attempts?: number
          body?: string | null
          created_at?: string
          id?: never
          kind?: string
          last_status?: string
          not_sent_at?: string | null
          payload?: NonNullable<Json>
          pending_request_id?: number | null
          pending_sent_at?: string | null
          ref?: string
          sent_at?: string | null
          subject?: string | null
          userid?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "billing_emails_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_invoices: {
        Row: {
          amount_paid: number
          created_at: string
          discounted: boolean
          paid_at: string
          stripe_invoice_id: string
          stripe_subscription_id: string
          userid: string
        }
        ComputedFields: never
        Insert: {
          amount_paid: number
          created_at?: string
          discounted: boolean
          paid_at: string
          stripe_invoice_id: string
          stripe_subscription_id: string
          userid: string
        }
        Update: {
          amount_paid?: number
          created_at?: string
          discounted?: boolean
          paid_at?: string
          stripe_invoice_id?: string
          stripe_subscription_id?: string
          userid?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_invoices_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_launch: {
        Row: {
          id: boolean
          live_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          live_at?: string | null
          updated_at?: string
        }
        Update: {
          id?: boolean
          live_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      budgets: {
        Row: {
          budget_amount: number
          budget_month: string
          categoryid: string
          created_at: string
          id: string
          not_budgeted: boolean
          userid: string
        }
        ComputedFields: never
        Insert: {
          budget_amount?: number
          budget_month: string
          categoryid: string
          created_at?: string
          id?: string
          not_budgeted?: boolean
          userid: string
        }
        Update: {
          budget_amount?: number
          budget_month?: string
          categoryid?: string
          created_at?: string
          id?: string
          not_budgeted?: boolean
          userid?: string
        }
        Relationships: [
          {
            foreignKeyName: "budgets_categoryid_fkey"
            columns: ["userid", "categoryid"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["userid", "id"]
          },
          {
            foreignKeyName: "budgets_categoryid_fkey"
            columns: ["userid", "categoryid"]
            isOneToOne: false
            referencedRelation: "v_category_activity"
            referencedColumns: ["userid", "category_id"]
          },
          {
            foreignKeyName: "budgets_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      categories: {
        Row: {
          category_name: string
          category_type: string
          color: string | null
          created_at: string
          groupid: string
          icon: string | null
          id: string
          is_active: boolean
          role: string | null
          userid: string
        }
        ComputedFields: never
        Insert: {
          category_name: string
          category_type?: string
          color?: string | null
          created_at?: string
          groupid: string
          icon?: string | null
          id?: string
          is_active?: boolean
          role?: string | null
          userid: string
        }
        Update: {
          category_name?: string
          category_type?: string
          color?: string | null
          created_at?: string
          groupid?: string
          icon?: string | null
          id?: string
          is_active?: boolean
          role?: string | null
          userid?: string
        }
        Relationships: [
          {
            foreignKeyName: "categories_groupid_fkey"
            columns: ["userid", "groupid"]
            isOneToOne: false
            referencedRelation: "category_groups"
            referencedColumns: ["userid", "id"]
          },
          {
            foreignKeyName: "categories_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      category_groups: {
        Row: {
          created_at: string
          id: string
          name: string
          sort_order: number
          userid: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          sort_order?: number
          userid: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          sort_order?: number
          userid?: string
        }
        Relationships: [
          {
            foreignKeyName: "category_groups_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      founding_claims: {
        Row: {
          checkout_session_id: string
          claimed_at: string
          discount_payments: number
          forfeited_at: string | null
          plan: string
          stripe_schedule_id: string | null
          stripe_subscription_id: string | null
          userid: string
        }
        ComputedFields: never
        Insert: {
          checkout_session_id: string
          claimed_at?: string
          discount_payments: number
          forfeited_at?: string | null
          plan: string
          stripe_schedule_id?: string | null
          stripe_subscription_id?: string | null
          userid: string
        }
        Update: {
          checkout_session_id?: string
          claimed_at?: string
          discount_payments?: number
          forfeited_at?: string | null
          plan?: string
          stripe_schedule_id?: string | null
          stripe_subscription_id?: string | null
          userid?: string
        }
        Relationships: [
          {
            foreignKeyName: "founding_claims_userid_fkey"
            columns: ["userid"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      founding_members: {
        Row: {
          earned_at: string
          place: number
          userid: string
        }
        ComputedFields: never
        Insert: {
          earned_at?: string
          place: number
          userid: string
        }
        Update: {
          earned_at?: string
          place?: number
          userid?: string
        }
        Relationships: [
          {
            foreignKeyName: "founding_members_userid_fkey"
            columns: ["userid"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      founding_places: {
        Row: {
          id: boolean
          next_place: number
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          next_place?: number
        }
        Update: {
          id?: boolean
          next_place?: number
        }
        Relationships: []
      }
      goal_contributions: {
        Row: {
          amount: number
          created_at: string
          date: string
          funding_method: string
          goalid: string
          id: string
          transactionid: string | null
          userid: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          created_at?: string
          date: string
          funding_method?: string
          goalid: string
          id?: string
          transactionid?: string | null
          userid: string
        }
        Update: {
          amount?: number
          created_at?: string
          date?: string
          funding_method?: string
          goalid?: string
          id?: string
          transactionid?: string | null
          userid?: string
        }
        Relationships: [
          {
            foreignKeyName: "goal_contributions_goalid_fkey"
            columns: ["userid", "goalid"]
            isOneToOne: false
            referencedRelation: "goals"
            referencedColumns: ["userid", "id"]
          },
          {
            foreignKeyName: "goal_contributions_goalid_fkey"
            columns: ["userid", "goalid"]
            isOneToOne: false
            referencedRelation: "v_card_goal_breakdown"
            referencedColumns: ["userid", "goal_id"]
          },
          {
            foreignKeyName: "goal_contributions_goalid_fkey"
            columns: ["userid", "goalid"]
            isOneToOne: false
            referencedRelation: "v_card_goal_lines"
            referencedColumns: ["userid", "goal_id"]
          },
          {
            foreignKeyName: "goal_contributions_goalid_fkey"
            columns: ["userid", "goalid"]
            isOneToOne: false
            referencedRelation: "v_goal_hold_inputs"
            referencedColumns: ["userid", "goalid"]
          },
          {
            foreignKeyName: "goal_contributions_goalid_fkey"
            columns: ["userid", "goalid"]
            isOneToOne: false
            referencedRelation: "v_goal_monthly_holds"
            referencedColumns: ["userid", "goalid"]
          },
          {
            foreignKeyName: "goal_contributions_goalid_fkey"
            columns: ["userid", "goalid"]
            isOneToOne: false
            referencedRelation: "v_goal_progress"
            referencedColumns: ["userid", "goal_id"]
          },
          {
            foreignKeyName: "goal_contributions_transactionid_fkey"
            columns: ["userid", "transactionid"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["userid", "id"]
          },
          {
            foreignKeyName: "goal_contributions_transactionid_fkey"
            columns: ["userid", "transactionid"]
            isOneToOne: false
            referencedRelation: "v_future_transactions"
            referencedColumns: ["userid", "transaction_id"]
          },
          {
            foreignKeyName: "goal_contributions_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      goals: {
        Row: {
          accountid: string | null
          completed_at: string | null
          created_at: string
          funding_recurringid: string | null
          goal_name: string
          goal_type: string
          id: string
          is_active: boolean
          linked_at: string | null
          monthly_contribution: number | null
          starting_balance: number | null
          status: string
          target_amount: number
          target_date: string | null
          tracking_method: string
          updated_at: string
          userid: string
        }
        ComputedFields: never
        Insert: {
          accountid?: string | null
          completed_at?: string | null
          created_at?: string
          funding_recurringid?: string | null
          goal_name: string
          goal_type: string
          id?: string
          is_active?: boolean
          linked_at?: string | null
          monthly_contribution?: number | null
          starting_balance?: number | null
          status?: string
          target_amount: number
          target_date?: string | null
          tracking_method?: string
          updated_at?: string
          userid: string
        }
        Update: {
          accountid?: string | null
          completed_at?: string | null
          created_at?: string
          funding_recurringid?: string | null
          goal_name?: string
          goal_type?: string
          id?: string
          is_active?: boolean
          linked_at?: string | null
          monthly_contribution?: number | null
          starting_balance?: number | null
          status?: string
          target_amount?: number
          target_date?: string | null
          tracking_method?: string
          updated_at?: string
          userid?: string
        }
        Relationships: [
          {
            foreignKeyName: "goals_accountid_fkey"
            columns: ["userid", "accountid"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["userid", "id"]
          },
          {
            foreignKeyName: "goals_accountid_fkey"
            columns: ["userid", "accountid"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["userid", "account_id"]
          },
          {
            foreignKeyName: "goals_funding_recurringid_fkey"
            columns: ["userid", "funding_recurringid"]
            isOneToOne: false
            referencedRelation: "recurring_transactions"
            referencedColumns: ["userid", "id"]
          },
          {
            foreignKeyName: "goals_funding_recurringid_fkey"
            columns: ["userid", "funding_recurringid"]
            isOneToOne: false
            referencedRelation: "v_recurring_amounts"
            referencedColumns: ["userid", "recurring_id"]
          },
          {
            foreignKeyName: "goals_funding_recurringid_fkey"
            columns: ["userid", "funding_recurringid"]
            isOneToOne: false
            referencedRelation: "v_recurring_state"
            referencedColumns: ["userid", "recurring_id"]
          },
          {
            foreignKeyName: "goals_funding_recurringid_fkey"
            columns: ["userid", "funding_recurringid"]
            isOneToOne: false
            referencedRelation: "v_upcoming_recurring"
            referencedColumns: ["userid", "recurring_id"]
          },
          {
            foreignKeyName: "goals_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      import_pairings: {
        Row: {
          created_at: string
          id: string
          import_id: string
          prior_categoryid: string
          transactionid: string
          transfer_group_id: string
          userid: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          import_id: string
          prior_categoryid: string
          transactionid: string
          transfer_group_id: string
          userid: string
        }
        Update: {
          created_at?: string
          id?: string
          import_id?: string
          prior_categoryid?: string
          transactionid?: string
          transfer_group_id?: string
          userid?: string
        }
        Relationships: [
          {
            foreignKeyName: "import_pairings_import_fkey"
            columns: ["userid", "import_id"]
            isOneToOne: false
            referencedRelation: "imports"
            referencedColumns: ["userid", "id"]
          },
          {
            foreignKeyName: "import_pairings_prior_category_fkey"
            columns: ["userid", "prior_categoryid"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["userid", "id"]
          },
          {
            foreignKeyName: "import_pairings_prior_category_fkey"
            columns: ["userid", "prior_categoryid"]
            isOneToOne: false
            referencedRelation: "v_category_activity"
            referencedColumns: ["userid", "category_id"]
          },
          {
            foreignKeyName: "import_pairings_transaction_fkey"
            columns: ["userid", "transactionid"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["userid", "id"]
          },
          {
            foreignKeyName: "import_pairings_transaction_fkey"
            columns: ["userid", "transactionid"]
            isOneToOne: false
            referencedRelation: "v_future_transactions"
            referencedColumns: ["userid", "transaction_id"]
          },
          {
            foreignKeyName: "import_pairings_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      imports: {
        Row: {
          accountid: string
          created_at: string
          id: string
          idempotency_key: string | null
          row_count: number
          userid: string
        }
        ComputedFields: never
        Insert: {
          accountid: string
          created_at?: string
          id?: string
          idempotency_key?: string | null
          row_count: number
          userid: string
        }
        Update: {
          accountid?: string
          created_at?: string
          id?: string
          idempotency_key?: string | null
          row_count?: number
          userid?: string
        }
        Relationships: [
          {
            foreignKeyName: "imports_accountid_fkey"
            columns: ["userid", "accountid"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["userid", "id"]
          },
          {
            foreignKeyName: "imports_accountid_fkey"
            columns: ["userid", "accountid"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["userid", "account_id"]
          },
          {
            foreignKeyName: "imports_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      investments: {
        Row: {
          accountid: string
          asset_type: string
          average_cost: number
          created_at: string
          current_price: number | null
          id: string
          shares: number
          ticker: string
          userid: string
        }
        ComputedFields: never
        Insert: {
          accountid: string
          asset_type?: string
          average_cost?: number
          created_at?: string
          current_price?: number | null
          id?: string
          shares?: number
          ticker: string
          userid: string
        }
        Update: {
          accountid?: string
          asset_type?: string
          average_cost?: number
          created_at?: string
          current_price?: number | null
          id?: string
          shares?: number
          ticker?: string
          userid?: string
        }
        Relationships: [
          {
            foreignKeyName: "investments_accountid_fkey"
            columns: ["userid", "accountid"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["userid", "id"]
          },
          {
            foreignKeyName: "investments_accountid_fkey"
            columns: ["userid", "accountid"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["userid", "account_id"]
          },
          {
            foreignKeyName: "investments_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          id: string
          is_read: boolean
          message: string
          notification_type: string
          title: string
          userid: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          id?: string
          is_read?: boolean
          message: string
          notification_type: string
          title: string
          userid: string
        }
        Update: {
          body?: string | null
          created_at?: string
          id?: string
          is_read?: boolean
          message?: string
          notification_type?: string
          title?: string
          userid?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          first_name: string
          id: string
          invite_code: string
          last_name: string
          lastlogin: string | null
          phone: string | null
          preferred_name: string | null
          updated_at: string
          username: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          first_name: string
          id: string
          invite_code: string
          last_name: string
          lastlogin?: string | null
          phone?: string | null
          preferred_name?: string | null
          updated_at?: string
          username?: string | null
        }
        Update: {
          created_at?: string
          first_name?: string
          id?: string
          invite_code?: string
          last_name?: string
          lastlogin?: string | null
          phone?: string | null
          preferred_name?: string | null
          updated_at?: string
          username?: string | null
        }
        Relationships: []
      }
      recurring_transactions: {
        Row: {
          accountid: string
          amount: number
          amount_is_variable: boolean
          business_day_offset: number
          categoryid: string | null
          created_at: string
          date_tolerance_days: number
          description: string
          end_date: string | null
          frequency: string
          goalid: string | null
          id: string
          interval_count: number
          is_active: boolean
          next_amount: number | null
          next_amount_confirmed_at: string | null
          next_due_date: string
          next_run_date: string
          non_business_day_rule: string
          occurrence_limit: number | null
          requires_confirmation: boolean
          start_date: string | null
          statement_day: number | null
          to_accountid: string | null
          userid: string
        }
        ComputedFields: never
        Insert: {
          accountid: string
          amount: number
          amount_is_variable?: boolean
          business_day_offset?: number
          categoryid?: string | null
          created_at?: string
          date_tolerance_days?: number
          description: string
          end_date?: string | null
          frequency?: string
          goalid?: string | null
          id?: string
          interval_count?: number
          is_active?: boolean
          next_amount?: number | null
          next_amount_confirmed_at?: string | null
          next_due_date: string
          next_run_date: string
          non_business_day_rule?: string
          occurrence_limit?: number | null
          requires_confirmation?: boolean
          start_date?: string | null
          statement_day?: number | null
          to_accountid?: string | null
          userid: string
        }
        Update: {
          accountid?: string
          amount?: number
          amount_is_variable?: boolean
          business_day_offset?: number
          categoryid?: string | null
          created_at?: string
          date_tolerance_days?: number
          description?: string
          end_date?: string | null
          frequency?: string
          goalid?: string | null
          id?: string
          interval_count?: number
          is_active?: boolean
          next_amount?: number | null
          next_amount_confirmed_at?: string | null
          next_due_date?: string
          next_run_date?: string
          non_business_day_rule?: string
          occurrence_limit?: number | null
          requires_confirmation?: boolean
          start_date?: string | null
          statement_day?: number | null
          to_accountid?: string | null
          userid?: string
        }
        Relationships: [
          {
            foreignKeyName: "recurring_transactions_accountid_fkey"
            columns: ["userid", "accountid"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["userid", "id"]
          },
          {
            foreignKeyName: "recurring_transactions_accountid_fkey"
            columns: ["userid", "accountid"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["userid", "account_id"]
          },
          {
            foreignKeyName: "recurring_transactions_categoryid_fkey"
            columns: ["userid", "categoryid"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["userid", "id"]
          },
          {
            foreignKeyName: "recurring_transactions_categoryid_fkey"
            columns: ["userid", "categoryid"]
            isOneToOne: false
            referencedRelation: "v_category_activity"
            referencedColumns: ["userid", "category_id"]
          },
          {
            foreignKeyName: "recurring_transactions_goalid_fkey"
            columns: ["userid", "goalid"]
            isOneToOne: false
            referencedRelation: "goals"
            referencedColumns: ["userid", "id"]
          },
          {
            foreignKeyName: "recurring_transactions_goalid_fkey"
            columns: ["userid", "goalid"]
            isOneToOne: false
            referencedRelation: "v_card_goal_breakdown"
            referencedColumns: ["userid", "goal_id"]
          },
          {
            foreignKeyName: "recurring_transactions_goalid_fkey"
            columns: ["userid", "goalid"]
            isOneToOne: false
            referencedRelation: "v_card_goal_lines"
            referencedColumns: ["userid", "goal_id"]
          },
          {
            foreignKeyName: "recurring_transactions_goalid_fkey"
            columns: ["userid", "goalid"]
            isOneToOne: false
            referencedRelation: "v_goal_hold_inputs"
            referencedColumns: ["userid", "goalid"]
          },
          {
            foreignKeyName: "recurring_transactions_goalid_fkey"
            columns: ["userid", "goalid"]
            isOneToOne: false
            referencedRelation: "v_goal_monthly_holds"
            referencedColumns: ["userid", "goalid"]
          },
          {
            foreignKeyName: "recurring_transactions_goalid_fkey"
            columns: ["userid", "goalid"]
            isOneToOne: false
            referencedRelation: "v_goal_progress"
            referencedColumns: ["userid", "goal_id"]
          },
          {
            foreignKeyName: "recurring_transactions_to_accountid_fkey"
            columns: ["userid", "to_accountid"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["userid", "id"]
          },
          {
            foreignKeyName: "recurring_transactions_to_accountid_fkey"
            columns: ["userid", "to_accountid"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["userid", "account_id"]
          },
          {
            foreignKeyName: "recurring_transactions_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      referral_rewards: {
        Row: {
          applied_at: string | null
          created_at: string
          id: number
          months: number
          next_payment_at: string | null
          reason: string | null
          referral_id: string
          role: string
          status: string
          userid: string
        }
        ComputedFields: never
        Insert: {
          applied_at?: string | null
          created_at?: string
          id?: never
          months: number
          next_payment_at?: string | null
          reason?: string | null
          referral_id: string
          role: string
          status?: string
          userid: string
        }
        Update: {
          applied_at?: string | null
          created_at?: string
          id?: never
          months?: number
          next_payment_at?: string | null
          reason?: string | null
          referral_id?: string
          role?: string
          status?: string
          userid?: string
        }
        Relationships: [
          {
            foreignKeyName: "referral_rewards_referral_id_fkey"
            columns: ["referral_id"]
            isOneToOne: false
            referencedRelation: "referrals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referral_rewards_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      referrals: {
        Row: {
          code: string
          created_at: string
          decided_at: string | null
          id: string
          rank: number | null
          reason: string | null
          referred_userid: string | null
          referrer_userid: string
          reward_months: number | null
          status: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          decided_at?: string | null
          id?: string
          rank?: number | null
          reason?: string | null
          referred_userid?: string | null
          referrer_userid: string
          reward_months?: number | null
          status?: string
        }
        Update: {
          code?: string
          created_at?: string
          decided_at?: string | null
          id?: string
          rank?: number | null
          reason?: string | null
          referred_userid?: string | null
          referrer_userid?: string
          reward_months?: number | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "referrals_referred_userid_fkey"
            columns: ["referred_userid"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_referrer_userid_fkey"
            columns: ["referrer_userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      same_bill_answers: {
        Row: {
          advanced_to_run_date: string | null
          answer: string
          created_at: string
          id: string
          occurrence_due_date: string
          occurrence_run_date: string | null
          prior_next_amount: number | null
          prior_next_amount_confirmed_at: string | null
          recurringid: string
          transactionid: string
          userid: string
        }
        ComputedFields: never
        Insert: {
          advanced_to_run_date?: string | null
          answer: string
          created_at?: string
          id?: string
          occurrence_due_date: string
          occurrence_run_date?: string | null
          prior_next_amount?: number | null
          prior_next_amount_confirmed_at?: string | null
          recurringid: string
          transactionid: string
          userid: string
        }
        Update: {
          advanced_to_run_date?: string | null
          answer?: string
          created_at?: string
          id?: string
          occurrence_due_date?: string
          occurrence_run_date?: string | null
          prior_next_amount?: number | null
          prior_next_amount_confirmed_at?: string | null
          recurringid?: string
          transactionid?: string
          userid?: string
        }
        Relationships: [
          {
            foreignKeyName: "same_bill_answers_recurringid_fkey"
            columns: ["userid", "recurringid"]
            isOneToOne: false
            referencedRelation: "recurring_transactions"
            referencedColumns: ["userid", "id"]
          },
          {
            foreignKeyName: "same_bill_answers_recurringid_fkey"
            columns: ["userid", "recurringid"]
            isOneToOne: false
            referencedRelation: "v_recurring_amounts"
            referencedColumns: ["userid", "recurring_id"]
          },
          {
            foreignKeyName: "same_bill_answers_recurringid_fkey"
            columns: ["userid", "recurringid"]
            isOneToOne: false
            referencedRelation: "v_recurring_state"
            referencedColumns: ["userid", "recurring_id"]
          },
          {
            foreignKeyName: "same_bill_answers_recurringid_fkey"
            columns: ["userid", "recurringid"]
            isOneToOne: false
            referencedRelation: "v_upcoming_recurring"
            referencedColumns: ["userid", "recurring_id"]
          },
          {
            foreignKeyName: "same_bill_answers_transactionid_fkey"
            columns: ["userid", "transactionid"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["userid", "id"]
          },
          {
            foreignKeyName: "same_bill_answers_transactionid_fkey"
            columns: ["userid", "transactionid"]
            isOneToOne: false
            referencedRelation: "v_future_transactions"
            referencedColumns: ["userid", "transaction_id"]
          },
          {
            foreignKeyName: "same_bill_answers_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      settings: {
        Row: {
          created_at: string
          currency: string
          dashboard_hidden: string[] | null
          dashboard_order: string[] | null
          date_format: string
          default_budget_month: number | null
          id: string
          notifications_enabled: boolean
          safe_to_spend_cushion: number | null
          safe_to_spend_window: string | null
          theme: string
          timezone: string | null
          updated_at: string
          userid: string
          week_start: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          currency?: string
          dashboard_hidden?: string[] | null
          dashboard_order?: string[] | null
          date_format?: string
          default_budget_month?: number | null
          id?: string
          notifications_enabled?: boolean
          safe_to_spend_cushion?: number | null
          safe_to_spend_window?: string | null
          theme?: string
          timezone?: string | null
          updated_at?: string
          userid: string
          week_start?: number
        }
        Update: {
          created_at?: string
          currency?: string
          dashboard_hidden?: string[] | null
          dashboard_order?: string[] | null
          date_format?: string
          default_budget_month?: number | null
          id?: string
          notifications_enabled?: boolean
          safe_to_spend_cushion?: number | null
          safe_to_spend_window?: string | null
          theme?: string
          timezone?: string | null
          updated_at?: string
          userid?: string
          week_start?: number
        }
        Relationships: [
          {
            foreignKeyName: "settings_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      signup_alert_log: {
        Row: {
          body: string
          created_at: string
          id: number
          kind: string
          subject: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: never
          kind: string
          subject: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: never
          kind?: string
          subject?: string
        }
        Relationships: []
      }
      signup_alerts: {
        Row: {
          kind: string
          last_checked_at: string
          last_sent_at: string | null
          last_status: string
          pending_request_id: number | null
          pending_sent_at: string | null
          pending_through: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          kind: string
          last_checked_at: string
          last_sent_at?: string | null
          last_status?: string
          pending_request_id?: number | null
          pending_sent_at?: string | null
          pending_through?: string | null
          updated_at?: string
        }
        Update: {
          kind?: string
          last_checked_at?: string
          last_sent_at?: string | null
          last_status?: string
          pending_request_id?: number | null
          pending_sent_at?: string | null
          pending_through?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      stripe_events: {
        Row: {
          created: string
          id: string
          outcome: string | null
          processed_at: string | null
          received_at: string
          type: string
        }
        ComputedFields: never
        Insert: {
          created: string
          id: string
          outcome?: string | null
          processed_at?: string | null
          received_at?: string
          type: string
        }
        Update: {
          created?: string
          id?: string
          outcome?: string | null
          processed_at?: string | null
          received_at?: string
          type?: string
        }
        Relationships: []
      }
      subscriptions: {
        Row: {
          amount: number
          cancel_at: string | null
          cancel_at_period_end: boolean
          canceled_at: string | null
          created_at: string
          current_period_end: string | null
          discount_ends_at: string | null
          discount_last_payment_at: string | null
          discount_payments_remaining: number | null
          ended_at: string | null
          forfeited_at: string | null
          founding: boolean
          last_event_created: string
          missed_payment_amount: number | null
          missed_payment_due: string | null
          next_payment_amount: number | null
          next_payment_at: string | null
          payment_failed_at: string | null
          plan: string
          status: string
          stripe_customer_id: string
          stripe_schedule_id: string | null
          stripe_subscription_id: string
          trial_end: string | null
          updated_at: string
          userid: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          cancel_at?: string | null
          cancel_at_period_end?: boolean
          canceled_at?: string | null
          created_at?: string
          current_period_end?: string | null
          discount_ends_at?: string | null
          discount_last_payment_at?: string | null
          discount_payments_remaining?: number | null
          ended_at?: string | null
          forfeited_at?: string | null
          founding?: boolean
          last_event_created: string
          missed_payment_amount?: number | null
          missed_payment_due?: string | null
          next_payment_amount?: number | null
          next_payment_at?: string | null
          payment_failed_at?: string | null
          plan: string
          status: string
          stripe_customer_id: string
          stripe_schedule_id?: string | null
          stripe_subscription_id: string
          trial_end?: string | null
          updated_at?: string
          userid: string
        }
        Update: {
          amount?: number
          cancel_at?: string | null
          cancel_at_period_end?: boolean
          canceled_at?: string | null
          created_at?: string
          current_period_end?: string | null
          discount_ends_at?: string | null
          discount_last_payment_at?: string | null
          discount_payments_remaining?: number | null
          ended_at?: string | null
          forfeited_at?: string | null
          founding?: boolean
          last_event_created?: string
          missed_payment_amount?: number | null
          missed_payment_due?: string | null
          next_payment_amount?: number | null
          next_payment_at?: string | null
          payment_failed_at?: string | null
          plan?: string
          status?: string
          stripe_customer_id?: string
          stripe_schedule_id?: string | null
          stripe_subscription_id?: string
          trial_end?: string | null
          updated_at?: string
          userid?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscriptions_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      transactions: {
        Row: {
          accountid: string
          amount: number
          anchor_answer_set_at: string | null
          categoryid: string | null
          counts_despite_anchor: boolean | null
          created_at: string
          description: string
          goalid: string | null
          id: string
          idempotency_key: string | null
          import_id: string | null
          is_estimated: boolean
          merchant: string | null
          notes: string | null
          payment_method: string | null
          recurringid: string | null
          transaction_date: string
          transaction_type: string
          transfer_group_id: string | null
          updated_at: string
          userid: string
          counts_toward_balance: boolean | null
        }
        ComputedFields: "counts_toward_balance"
        Insert: {
          accountid: string
          amount?: number
          anchor_answer_set_at?: string | null
          categoryid?: string | null
          counts_despite_anchor?: boolean | null
          created_at?: string
          description: string
          goalid?: string | null
          id?: string
          idempotency_key?: string | null
          import_id?: string | null
          is_estimated?: boolean
          merchant?: string | null
          notes?: string | null
          payment_method?: string | null
          recurringid?: string | null
          transaction_date?: string
          transaction_type?: string
          transfer_group_id?: string | null
          updated_at?: string
          userid: string
        }
        Update: {
          accountid?: string
          amount?: number
          anchor_answer_set_at?: string | null
          categoryid?: string | null
          counts_despite_anchor?: boolean | null
          created_at?: string
          description?: string
          goalid?: string | null
          id?: string
          idempotency_key?: string | null
          import_id?: string | null
          is_estimated?: boolean
          merchant?: string | null
          notes?: string | null
          payment_method?: string | null
          recurringid?: string | null
          transaction_date?: string
          transaction_type?: string
          transfer_group_id?: string | null
          updated_at?: string
          userid?: string
        }
        Relationships: [
          {
            foreignKeyName: "transactions_accountid_fkey"
            columns: ["userid", "accountid"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["userid", "id"]
          },
          {
            foreignKeyName: "transactions_accountid_fkey"
            columns: ["userid", "accountid"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["userid", "account_id"]
          },
          {
            foreignKeyName: "transactions_categoryid_fkey"
            columns: ["userid", "categoryid"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["userid", "id"]
          },
          {
            foreignKeyName: "transactions_categoryid_fkey"
            columns: ["userid", "categoryid"]
            isOneToOne: false
            referencedRelation: "v_category_activity"
            referencedColumns: ["userid", "category_id"]
          },
          {
            foreignKeyName: "transactions_goalid_fkey"
            columns: ["userid", "goalid"]
            isOneToOne: false
            referencedRelation: "goals"
            referencedColumns: ["userid", "id"]
          },
          {
            foreignKeyName: "transactions_goalid_fkey"
            columns: ["userid", "goalid"]
            isOneToOne: false
            referencedRelation: "v_card_goal_breakdown"
            referencedColumns: ["userid", "goal_id"]
          },
          {
            foreignKeyName: "transactions_goalid_fkey"
            columns: ["userid", "goalid"]
            isOneToOne: false
            referencedRelation: "v_card_goal_lines"
            referencedColumns: ["userid", "goal_id"]
          },
          {
            foreignKeyName: "transactions_goalid_fkey"
            columns: ["userid", "goalid"]
            isOneToOne: false
            referencedRelation: "v_goal_hold_inputs"
            referencedColumns: ["userid", "goalid"]
          },
          {
            foreignKeyName: "transactions_goalid_fkey"
            columns: ["userid", "goalid"]
            isOneToOne: false
            referencedRelation: "v_goal_monthly_holds"
            referencedColumns: ["userid", "goalid"]
          },
          {
            foreignKeyName: "transactions_goalid_fkey"
            columns: ["userid", "goalid"]
            isOneToOne: false
            referencedRelation: "v_goal_progress"
            referencedColumns: ["userid", "goal_id"]
          },
          {
            foreignKeyName: "transactions_import_fkey"
            columns: ["userid", "import_id"]
            isOneToOne: false
            referencedRelation: "imports"
            referencedColumns: ["userid", "id"]
          },
          {
            foreignKeyName: "transactions_recurringid_fkey"
            columns: ["userid", "recurringid"]
            isOneToOne: false
            referencedRelation: "recurring_transactions"
            referencedColumns: ["userid", "id"]
          },
          {
            foreignKeyName: "transactions_recurringid_fkey"
            columns: ["userid", "recurringid"]
            isOneToOne: false
            referencedRelation: "v_recurring_amounts"
            referencedColumns: ["userid", "recurring_id"]
          },
          {
            foreignKeyName: "transactions_recurringid_fkey"
            columns: ["userid", "recurringid"]
            isOneToOne: false
            referencedRelation: "v_recurring_state"
            referencedColumns: ["userid", "recurring_id"]
          },
          {
            foreignKeyName: "transactions_recurringid_fkey"
            columns: ["userid", "recurringid"]
            isOneToOne: false
            referencedRelation: "v_upcoming_recurring"
            referencedColumns: ["userid", "recurring_id"]
          },
          {
            foreignKeyName: "transactions_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      transfer_conversions: {
        Row: {
          created_at: string
          created_transactionid: string | null
          id: string
          joined_prior_categoryid: string | null
          joined_transactionid: string | null
          source_prior_categoryid: string
          source_transactionid: string
          transfer_group_id: string
          userid: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_transactionid?: string | null
          id?: string
          joined_prior_categoryid?: string | null
          joined_transactionid?: string | null
          source_prior_categoryid: string
          source_transactionid: string
          transfer_group_id: string
          userid: string
        }
        Update: {
          created_at?: string
          created_transactionid?: string | null
          id?: string
          joined_prior_categoryid?: string | null
          joined_transactionid?: string | null
          source_prior_categoryid?: string
          source_transactionid?: string
          transfer_group_id?: string
          userid?: string
        }
        Relationships: [
          {
            foreignKeyName: "transfer_conversions_created_fkey"
            columns: ["userid", "created_transactionid"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["userid", "id"]
          },
          {
            foreignKeyName: "transfer_conversions_created_fkey"
            columns: ["userid", "created_transactionid"]
            isOneToOne: false
            referencedRelation: "v_future_transactions"
            referencedColumns: ["userid", "transaction_id"]
          },
          {
            foreignKeyName: "transfer_conversions_joined_category_fkey"
            columns: ["userid", "joined_prior_categoryid"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["userid", "id"]
          },
          {
            foreignKeyName: "transfer_conversions_joined_category_fkey"
            columns: ["userid", "joined_prior_categoryid"]
            isOneToOne: false
            referencedRelation: "v_category_activity"
            referencedColumns: ["userid", "category_id"]
          },
          {
            foreignKeyName: "transfer_conversions_joined_fkey"
            columns: ["userid", "joined_transactionid"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["userid", "id"]
          },
          {
            foreignKeyName: "transfer_conversions_joined_fkey"
            columns: ["userid", "joined_transactionid"]
            isOneToOne: false
            referencedRelation: "v_future_transactions"
            referencedColumns: ["userid", "transaction_id"]
          },
          {
            foreignKeyName: "transfer_conversions_source_category_fkey"
            columns: ["userid", "source_prior_categoryid"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["userid", "id"]
          },
          {
            foreignKeyName: "transfer_conversions_source_category_fkey"
            columns: ["userid", "source_prior_categoryid"]
            isOneToOne: false
            referencedRelation: "v_category_activity"
            referencedColumns: ["userid", "category_id"]
          },
          {
            foreignKeyName: "transfer_conversions_source_fkey"
            columns: ["userid", "source_transactionid"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["userid", "id"]
          },
          {
            foreignKeyName: "transfer_conversions_source_fkey"
            columns: ["userid", "source_transactionid"]
            isOneToOne: false
            referencedRelation: "v_future_transactions"
            referencedColumns: ["userid", "transaction_id"]
          },
          {
            foreignKeyName: "transfer_conversions_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_activity_days: {
        Row: {
          created_at: string
          day: string
          userid: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          day: string
          userid: string
        }
        Update: {
          created_at?: string
          day?: string
          userid?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_activity_days_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      waitlist: {
        Row: {
          created_at: string
          email: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
        }
        Update: {
          created_at?: string
          email?: string
        }
        Relationships: []
      }
    }
    Views: {
      beta_applications_readable: {
        Row: {
          age_range: string | null
          biggest_challenge: string | null
          budgeting_experience: string | null
          can_commit_3_4_weeks: string | null
          comfortable_giving_feedback: string | null
          consented_at: string | null
          describes_you: string | null
          email: string | null
          expected_use: string | null
          full_name: string | null
          heard_about_sorrel: string | null
          invite_code_entered: string | null
          last_updated: string | null
          manages_money: string | null
          submitted: string | null
          submitted_at: string | null
          wants_help_with: string | null
          why_join: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_account_balances: {
        Row: {
          account_icon: string | null
          account_id: string | null
          account_name: string | null
          account_type: string | null
          balance: number | null
          color: string | null
          first_transaction_date: string | null
          institution: string | null
          is_active: boolean | null
          last_transaction_date: string | null
          opening_balance: number | null
          transaction_count: number | null
          userid: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "accounts_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      v_budget_vs_actual: {
        Row: {
          actual_spend: number | null
          budget_amount: number | null
          budget_id: string | null
          budget_month: string | null
          category_color: string | null
          category_icon: string | null
          category_id: string | null
          category_name: string | null
          group_id: string | null
          group_name: string | null
          is_over_budget: boolean | null
          pct_used: number | null
          remaining: number | null
          status: string | null
          status_rank: number | null
          transaction_count: number | null
          userid: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "budgets_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      v_card_goal_breakdown: {
        Row: {
          accountid: string | null
          added_since_start: number | null
          advances: number | null
          charges: number | null
          credits: number | null
          fees: number | null
          goal_id: string | null
          has_fees_category: boolean | null
          has_interest_category: boolean | null
          interest: number | null
          link_day: string | null
          linked_at: string | null
          owes_now: number | null
          payments: number | null
          remainder: number | null
          started_at: number | null
          userid: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "goals_accountid_fkey"
            columns: ["userid", "accountid"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["userid", "id"]
          },
          {
            foreignKeyName: "goals_accountid_fkey"
            columns: ["userid", "accountid"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["userid", "account_id"]
          },
          {
            foreignKeyName: "goals_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      v_card_goal_lines: {
        Row: {
          amount: number | null
          goal_id: string | null
          line: string | null
          transaction_date: string | null
          transaction_id: string | null
          transaction_type: string | null
          userid: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "goals_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      v_category_activity: {
        Row: {
          category_id: string | null
          current_month_total: number | null
          last_transaction_date: string | null
          lifetime_transaction_count: number | null
          userid: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "categories_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      v_category_spending: {
        Row: {
          avg_transaction: number | null
          category_color: string | null
          category_icon: string | null
          category_id: string | null
          category_name: string | null
          group_id: string | null
          group_name: string | null
          group_sort_order: number | null
          largest_transaction: number | null
          month: string | null
          pct_of_month: number | null
          total_spend: number | null
          transaction_count: number | null
          userid: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "transactions_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      v_daily_cashflow: {
        Row: {
          day: string | null
          expenses: number | null
          income: number | null
          net_cashflow: number | null
          running_net: number | null
          transaction_count: number | null
          userid: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "transactions_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      v_future_transactions: {
        Row: {
          account_name: string | null
          account_type: string | null
          accountid: string | null
          amount: number | null
          category_icon: string | null
          counts_later: boolean | null
          description: string | null
          kind: string | null
          to_account_name: string | null
          to_account_type: string | null
          to_accountid: string | null
          to_counts_later: boolean | null
          transaction_date: string | null
          transaction_id: string | null
          transfer_group_id: string | null
          userid: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "transactions_accountid_fkey"
            columns: ["userid", "accountid"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["userid", "id"]
          },
          {
            foreignKeyName: "transactions_accountid_fkey"
            columns: ["userid", "to_accountid"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["userid", "id"]
          },
          {
            foreignKeyName: "transactions_accountid_fkey"
            columns: ["userid", "accountid"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["userid", "account_id"]
          },
          {
            foreignKeyName: "transactions_accountid_fkey"
            columns: ["userid", "to_accountid"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["userid", "account_id"]
          },
          {
            foreignKeyName: "transactions_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      v_goal_hold_inputs: {
        Row: {
          contributed_this_month: number | null
          goal_name: string | null
          goalid: string | null
          monthly_contribution: number | null
          remaining_to_target: number | null
          userid: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "goals_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      v_goal_money: {
        Row: {
          amount: number | null
          contribution_id: string | null
          date: string | null
          goalid: string | null
          source: string | null
          transaction_id: string | null
          userid: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_goal_monthly_holds: {
        Row: {
          contributed_this_month: number | null
          goal_name: string | null
          goalid: string | null
          monthly_contribution: number | null
          remaining_to_target: number | null
          still_to_set_aside: number | null
          userid: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "goals_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      v_goal_progress: {
        Row: {
          accountid: string | null
          completed_at: string | null
          contributed_amount: number | null
          contribution_count: number | null
          goal_id: string | null
          goal_name: string | null
          goal_type: string | null
          is_active: boolean | null
          is_on_track: boolean | null
          is_paid_off: boolean | null
          last_contribution_date: string | null
          linked_account_name: string | null
          linked_at: string | null
          monthly_contribution: number | null
          owed_amount: number | null
          pct_complete: number | null
          projected_completion_date: string | null
          remaining_amount: number | null
          starting_balance: number | null
          status: string | null
          target_amount: number | null
          target_date: string | null
          tracking_method: string | null
          userid: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "goals_accountid_fkey"
            columns: ["userid", "accountid"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["userid", "id"]
          },
          {
            foreignKeyName: "goals_accountid_fkey"
            columns: ["userid", "accountid"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["userid", "account_id"]
          },
          {
            foreignKeyName: "goals_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      v_goals_summary: {
        Row: {
          active_goals: number | null
          completed_goals: number | null
          contributed_this_month: number | null
          goals_off_track: number | null
          goals_on_track: number | null
          overall_pct_complete: number | null
          planned_monthly_contribution: number | null
          total_goals: number | null
          total_remaining: number | null
          total_saved: number | null
          total_target: number | null
          userid: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "goals_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      v_integrity_issues: {
        Row: {
          detail: string | null
          issue_type: string | null
          record_id: string | null
          severity: string | null
          table_name: string | null
          userid: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_investment_holdings: {
        Row: {
          account_name: string | null
          accountid: string | null
          asset_type: string | null
          average_cost: number | null
          cost_basis: number | null
          current_price: number | null
          investment_id: string | null
          is_open: boolean | null
          market_value: number | null
          price_is_stale: boolean | null
          shares: number | null
          ticker: string | null
          unrealized_gain_loss: number | null
          unrealized_pct: number | null
          userid: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "investments_accountid_fkey"
            columns: ["userid", "accountid"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["userid", "id"]
          },
          {
            foreignKeyName: "investments_accountid_fkey"
            columns: ["userid", "accountid"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["userid", "account_id"]
          },
          {
            foreignKeyName: "investments_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      v_monthly_cashflow: {
        Row: {
          expense_count: number | null
          expenses: number | null
          income: number | null
          income_count: number | null
          month: string | null
          net_cashflow: number | null
          savings_rate_pct: number | null
          userid: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "transactions_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      v_net_worth: {
        Row: {
          account_count: number | null
          net_worth: number | null
          total_assets: number | null
          total_liabilities: number | null
          userid: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "accounts_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      v_portfolio_summary: {
        Row: {
          account_name: string | null
          accountid: string | null
          holding_count: number | null
          pct_of_portfolio: number | null
          stale_price_count: number | null
          total_cost_basis: number | null
          total_market_value: number | null
          total_return_pct: number | null
          total_unrealized_gain_loss: number | null
          userid: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "investments_accountid_fkey"
            columns: ["userid", "accountid"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["userid", "id"]
          },
          {
            foreignKeyName: "investments_accountid_fkey"
            columns: ["userid", "accountid"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["userid", "account_id"]
          },
          {
            foreignKeyName: "investments_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      v_recurring_amounts: {
        Row: {
          amount: number | null
          amount_basis: string | null
          amount_high: number | null
          amount_low: number | null
          card_balance_owed: number | null
          forecast_basis: string | null
          recurring_id: string | null
          userid: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "recurring_transactions_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      v_recurring_state: {
        Row: {
          is_finished: boolean | null
          occurrences_done: number | null
          occurrences_remaining: number | null
          recurring_id: string | null
          userid: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "recurring_transactions_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      v_upcoming_recurring: {
        Row: {
          account_color: string | null
          account_name: string | null
          account_type: string | null
          accountid: string | null
          amount: number | null
          amount_basis: string | null
          amount_high: number | null
          amount_is_variable: boolean | null
          amount_low: number | null
          business_day_offset: number | null
          card_balance_owed: number | null
          category_color: string | null
          category_icon: string | null
          category_name: string | null
          category_type: string | null
          categoryid: string | null
          date_tolerance_days: number | null
          days_until: number | null
          description: string | null
          end_date: string | null
          forecast_basis: string | null
          frequency: string | null
          interval_count: number | null
          is_estimated_amount: boolean | null
          is_overdue: boolean | null
          next_amount: number | null
          next_amount_confirmed_at: string | null
          next_due_date: string | null
          next_run_date: string | null
          non_business_day_rule: string | null
          occurrence_limit: number | null
          occurrences_remaining: number | null
          recurring_id: string | null
          requires_confirmation: boolean | null
          start_date: string | null
          statement_day: number | null
          to_account_name: string | null
          to_account_type: string | null
          to_accountid: string | null
          userid: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "recurring_transactions_accountid_fkey"
            columns: ["userid", "accountid"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["userid", "id"]
          },
          {
            foreignKeyName: "recurring_transactions_accountid_fkey"
            columns: ["userid", "accountid"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["userid", "account_id"]
          },
          {
            foreignKeyName: "recurring_transactions_categoryid_fkey"
            columns: ["userid", "categoryid"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["userid", "id"]
          },
          {
            foreignKeyName: "recurring_transactions_categoryid_fkey"
            columns: ["userid", "categoryid"]
            isOneToOne: false
            referencedRelation: "v_category_activity"
            referencedColumns: ["userid", "category_id"]
          },
          {
            foreignKeyName: "recurring_transactions_to_accountid_fkey"
            columns: ["userid", "to_accountid"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["userid", "id"]
          },
          {
            foreignKeyName: "recurring_transactions_to_accountid_fkey"
            columns: ["userid", "to_accountid"]
            isOneToOne: false
            referencedRelation: "v_account_balances"
            referencedColumns: ["userid", "account_id"]
          },
          {
            foreignKeyName: "recurring_transactions_userid_fkey"
            columns: ["userid"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      account_balance_as_of: {
        Args: { p_account_id: string; p_as_of: string }
        Returns: number
      }
      account_last_logged: {
        Args: Record<PropertyKey, never>
        Returns: {
          account_id: string
          last_logged_on: string
        }[]
      }
      account_type_subtotals: {
        Args: { p_include_archived: boolean }
        Returns: {
          account_type: string
          subtotal: number
        }[]
      }
      add_business_days: {
        Args: { anchor: string; n: number }
        Returns: string
      }
      anchor_includes: {
        Args: {
          p_anchor_date: string
          p_anchor_set_at: string
          p_answer_set_at: string
          p_counts_despite_anchor: boolean
          p_recorded_at: string
          p_transaction_date: string
        }
        Returns: boolean
      }
      apply_user_timezone: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      balance_anchor_preview: {
        Args: {
          p_accountid: string
          p_transaction_date: string
          p_transaction_id?: string
        }
        Returns: {
          account_type: string
          anchor_balance: number
          anchor_date: string
          anchor_set_at: string
          counts_by_date: boolean
        }[]
      }
      billing_access_ended_at: {
        Args: { p_now: string; p_userid: string }
        Returns: string
      }
      billing_access_state: {
        Args: { p_now: string; p_userid: string }
        Returns: string
      }
      billing_begin_event: {
        Args: { p_created: string; p_id: string; p_type: string }
        Returns: string
      }
      billing_daily: { Args: { p_now?: string }; Returns: undefined }
      billing_daily_run: {
        Args: { p_now: string }
        Returns: {
          deleted: number
          enqueued: number
        }[]
      }
      billing_deletion_day: {
        Args: { p_now: string; p_userid: string }
        Returns: string
      }
      billing_discount_remaining: {
        Args: { p_subscription_id: string }
        Returns: number
      }
      billing_dispute_alert: {
        Args: { p_amount: number; p_dispute_id: string }
        Returns: string
      }
      billing_email_still_true: {
        Args: {
          p_email: Omit<
            Database["public"]["Tables"]["billing_emails"]["Row"],
            Database["public"]["Tables"]["billing_emails"]["ComputedFields"]
          >
          p_now: string
        }
        Returns: string
      }
      billing_email_text: {
        Args: { p_kind: string; p_payload: Json; p_tz: string }
        Returns: Record<string, unknown>
      }
      billing_emails_run: {
        Args: {
          p_key: string
          p_mode: string
          p_now: string
          p_operator_to: string
        }
        Returns: undefined
      }
      billing_emails_settle: {
        Args: {
          p_error: string
          p_id: number
          p_now: string
          p_status_code: number
          p_timed_out: boolean
        }
        Returns: undefined
      }
      billing_finish_event: {
        Args: { p_id: string; p_outcome: string }
        Returns: undefined
      }
      billing_founding_abandon: {
        Args: { p_session_id: string; p_userid: string }
        Returns: string
      }
      billing_founding_begin: {
        Args: {
          p_at: string
          p_plan: string
          p_session_id: string
          p_userid: string
        }
        Returns: string
      }
      billing_founding_claimed: {
        Args: {
          p_schedule_id: string
          p_session_id: string
          p_subscription_id: string
          p_userid: string
        }
        Returns: string
      }
      billing_founding_offer: {
        Args: { p_now: string; p_userid: string }
        Returns: string
      }
      billing_invoice_event: {
        Args: {
          p_amount_due: number
          p_event_created: string
          p_invoice_created: string
          p_paid: boolean
          p_subscription_id: string
        }
        Returns: string
      }
      billing_invoice_paid: {
        Args: {
          p_amount_paid: number
          p_discounted: boolean
          p_invoice_id: string
          p_paid_at: string
          p_subscription_id: string
        }
        Returns: Json
      }
      billing_launch_window_days: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      billing_link_customer: {
        Args: { p_customer_id: string; p_userid: string }
        Returns: string
      }
      billing_live: { Args: Record<PropertyKey, never>; Returns: boolean }
      billing_pending_rewards: {
        Args: { p_referral_id: string }
        Returns: Json
      }
      billing_referral_active: { Args: { p_userid: string }; Returns: boolean }
      billing_reward_applied: {
        Args: {
          p_next_payment_at: string
          p_reward_id: number
          p_subscription_id: string
        }
        Returns: string
      }
      billing_reward_dropped: {
        Args: { p_reason: string; p_reward_id: number }
        Returns: string
      }
      billing_status: {
        Args: Record<PropertyKey, never>
        Returns: {
          amount: number
          cancel_at: string
          cancel_at_period_end: boolean
          current_period_end: string
          deletion_on: string
          discount_ends_at: string
          discount_last_payment_at: string
          discount_payments_remaining: number
          discount_payments_total: number
          ended_at: string
          forfeited_at: string
          founding: boolean
          founding_offer: string
          founding_offer_ends_at: string
          founding_scheduled: boolean
          live_at: string
          missed_payment_amount: number
          missed_payment_due: string
          next_payment_amount: number
          next_payment_at: string
          payment_failed: boolean
          plan: string
          referral_months_earned: number
          referral_months_pending: number
          state: string
          status: string
          stripe_customer_id: string
          stripe_subscription_id: string
          trial_end: string
          window_ends_at: string
        }[]
      }
      billing_subscription_details: {
        Args: {
          p_discount_ends_at: string
          p_discount_last_at: string
          p_next_payment_amount: number
          p_next_payment_at: string
          p_schedule_id: string
          p_subscription_id: string
        }
        Returns: string
      }
      billing_sync_subscription: {
        Args: {
          p_amount: number
          p_cancel_at: string
          p_cancel_at_period_end: boolean
          p_canceled_at: string
          p_current_period_end: string
          p_customer_id: string
          p_ended_at: string
          p_event_created: string
          p_plan: string
          p_status: string
          p_subscription_id: string
          p_trial_end: string
          p_userid: string
        }
        Returns: string
      }
      budget_pct_used: {
        Args: { p_budget: number; p_spend: number }
        Returns: number
      }
      budget_progress_for_month: {
        Args: { p_month: string }
        Returns: {
          actual_spend: number
          budget_amount: number
          budget_id: string
          budget_month: string
          carried_from: string
          category_color: string
          category_icon: string
          category_id: string
          category_name: string
          group_id: string
          group_name: string
          is_over_budget: boolean
          pct_used: number
          remaining: number
          status: string
          status_rank: number
          transaction_count: number
          userid: string
        }[]
      }
      budget_status: {
        Args: { p_budget: number; p_spend: number }
        Returns: string
      }
      budget_status_rank: {
        Args: { p_budget: number; p_spend: number }
        Returns: number
      }
      card_goal_line_transactions: {
        Args: { p_goal_id: string; p_line: string }
        Returns: {
          accountid: string
          amount: number
          anchor_answer_set_at: string | null
          categoryid: string | null
          counts_despite_anchor: boolean | null
          created_at: string
          description: string
          goalid: string | null
          id: string
          idempotency_key: string | null
          import_id: string | null
          is_estimated: boolean
          merchant: string | null
          notes: string | null
          payment_method: string | null
          recurringid: string | null
          transaction_date: string
          transaction_type: string
          transfer_group_id: string | null
          updated_at: string
          userid: string
        }[]
        SetofOptions: {
          from: "*"
          to: "transactions"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      category_spend_between: {
        Args: { p_from: string; p_to: string }
        Returns: {
          category_id: string
          category_name: string
          group_id: string
          group_name: string
          group_sort_order: number
          total_spend: number
        }[]
      }
      clear_different_bill: {
        Args: { p_recurring_id: string; p_transaction_id: string }
        Returns: undefined
      }
      confirm_same_bill: {
        Args: {
          p_from_run_date: string
          p_recurring_id: string
          p_to_due_date: string
          p_to_run_date: string
          p_transaction_id: string
        }
        Returns: string
      }
      counts_in_balance: {
        Args: {
          p_anchor_date: string
          p_anchor_set_at: string
          p_answer_set_at: string
          p_as_of: string
          p_counts_despite_anchor: boolean
          p_recorded_at: string
          p_transaction_date: string
        }
        Returns: boolean
      }
      counts_toward_balance: {
        Args: {
          t: Omit<
            Database["public"]["Tables"]["transactions"]["Row"],
            Database["public"]["Tables"]["transactions"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      delete_own_account: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      delete_user_data: { Args: { p_userid: string }; Returns: undefined }
      email_for_username: { Args: { p_username: string }; Returns: string }
      estimate_expense_amount: {
        Args: { p_fallback_amount: number; p_recurring_id: string }
        Returns: number
      }
      estimate_expense_amount_high: {
        Args: { p_fallback_amount: number; p_recurring_id: string }
        Returns: number
      }
      estimate_income_amount: {
        Args: { p_fallback_amount: number; p_recurring_id: string }
        Returns: number
      }
      estimate_income_amount_low: {
        Args: { p_fallback_amount: number; p_recurring_id: string }
        Returns: number
      }
      founding_days_opened: {
        Args: { p_start: string; p_userid: string }
        Returns: number
      }
      founding_programme_start: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      founding_status: {
        Args: Record<PropertyKey, never>
        Returns: {
          days_opened: number
          earned_at: string
          invite_code: string
          joined_weekday: number
          place: number
          places_left: number
          survey_answered: boolean
          survey_opens_on: string
          window_start: string
        }[]
      }
      founding_window_start: { Args: { p_userid: string }; Returns: string }
      goal_completed_at: {
        Args: { p_current: string; p_goal_id: string; p_target: number }
        Returns: string
      }
      goal_pace: {
        Args: Record<PropertyKey, never>
        Returns: {
          bloom_month: string
          follows_card: boolean
          goal_id: string
          months_with_money: number
          needed_monthly: number
          on_pace: boolean
          pace: number
          remaining: number
          state: string
          target_month: string
        }[]
      }
      has_access: { Args: Record<PropertyKey, never>; Returns: boolean }
      has_three_supplied_amounts: {
        Args: { p_recurring_id: string; p_type: string }
        Returns: boolean
      }
      import_preview: {
        Args: { p_accountid: string; p_dates: string[] }
        Returns: {
          counts_if_added: boolean
          counts_if_included: boolean
          transaction_date: string
          treatment: string
        }[]
      }
      import_transactions: {
        Args: {
          p_accountid: string
          p_counts_despite_anchor?: boolean
          p_idempotency_key?: string
          p_rows: Json
        }
        Returns: {
          out_import_id: string
          out_row_count: number
        }[]
      }
      is_business_day: { Args: { d: string }; Returns: boolean }
      is_liability_account_type: {
        Args: { p_account_type: string }
        Returns: boolean
      }
      is_spendable_account_type: { Args: { p_type: string }; Returns: boolean }
      join_waitlist: { Args: { p_email: string }; Returns: undefined }
      leaves_spendable_set: {
        Args: { p_from_type: string; p_to_type: string }
        Returns: boolean
      }
      link_earlier_occurrences: {
        Args: { p_recurringid: string }
        Returns: {
          transaction_id: string
        }[]
      }
      link_goal_to_card: {
        Args: { p_account_id: string; p_goal_id: string }
        Returns: undefined
      }
      link_transaction_to_schedule: {
        Args: { p_recurring_id: string; p_transaction_id: string }
        Returns: boolean
      }
      list_imports: {
        Args: Record<PropertyKey, never>
        Returns: {
          account_name: string
          accountid: string
          created_at: string
          edited_count: number
          import_id: string
          remaining_count: number
          row_count: number
        }[]
      }
      make_transfer: {
        Args: {
          p_anchor_set_at?: string
          p_counts_despite_anchor?: boolean
          p_different_bill?: Json
          p_other_accountid: string
          p_pair_with?: string
          p_same_bill?: Json
          p_transactionid: string
        }
        Returns: string
      }
      month_story: {
        Args: { p_month: string }
        Returns: {
          cards: Json
          goal_total: number
          goals: Json
          logs: number
          month_start: string
        }[]
      }
      new_invite_code: { Args: Record<PropertyKey, never>; Returns: string }
      normalise_invite_code: { Args: { p_code: string }; Returns: string }
      record_checkout_consent: {
        Args: {
          p_checkout_session_id: string
          p_plan: string
          p_shown: Json
          p_wording: string
          p_wording_version: string
        }
        Returns: undefined
      }
      record_day_opened: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      record_different_bill: {
        Args: {
          p_occurrence_due_date: string
          p_recurring_id: string
          p_transaction_id: string
        }
        Returns: undefined
      }
      record_login: {
        Args: Record<PropertyKey, never>
        Returns: {
          first_name: string
          last_name: string
          preferred_name: string
          previous_login_at: string
        }[]
      }
      recurring_is_finished: {
        Args: {
          p_end_date: string
          p_next_run_date: string
          p_occurrence_limit: number
          p_occurrences_done: number
        }
        Returns: boolean
      }
      recurring_occurrences_remaining: {
        Args: { p_occurrence_limit: number; p_occurrences_done: number }
        Returns: number
      }
      replace_contribution_with_link: {
        Args: { p_contribution_id: string; p_transaction_id: string }
        Returns: undefined
      }
      report_time_zone: { Args: { p_time_zone: string }; Returns: string }
      resolve_recurring_due_date: {
        Args: { anchor: string; offset_days: number; rule: string }
        Returns: string
      }
      same_bill_answer: {
        Args: {
          p_from_run_date: string
          p_recurring_id: string
          p_require_ahead: boolean
          p_to_due_date: string
          p_to_run_date: string
          p_transaction_id: string
        }
        Returns: string
      }
      same_bill_delete_preview: {
        Args: { p_transaction_ids: string[] }
        Returns: {
          occurrence_due_date: string
          restores: boolean
          resumes_on: string
          schedule_name: string
          transaction_id: string
          transfer_group_id: string
        }[]
      }
      same_bill_restores: {
        Args: { p_advanced_to_run_date: string; p_recurring_id: string }
        Returns: boolean
      }
      same_goal_money: {
        Args: { p_transaction_id: string }
        Returns: {
          amount: number
          contribution_date: string
          contribution_id: string
          goalid: string
        }[]
      }
      seed_default_categories: {
        Args: { p_userid: string }
        Returns: undefined
      }
      send_billing_emails: { Args: { p_now?: string }; Returns: undefined }
      send_signup_alerts: { Args: { p_now?: string }; Returns: undefined }
      separate_import_transfer: {
        Args: { p_categoryid: string; p_transfer_group_id: string }
        Returns: undefined
      }
      set_goal_funding: {
        Args: { p_goalid?: string; p_recurringid: string }
        Returns: undefined
      }
      signed_amount: {
        Args: { p_amount: number; p_type: string }
        Returns: number
      }
      signup_alert_text: {
        Args: {
          p_kind: string
          p_minutes: number
          p_new: number
          p_total: number
        }
        Returns: Record<string, unknown>
      }
      signup_alerts_run: {
        Args: { p_key: string; p_mode: string; p_now: string; p_to: string }
        Returns: undefined
      }
      signup_alerts_settle: {
        Args: {
          p_error: string
          p_kind: string
          p_now: string
          p_status_code: number
          p_timed_out: boolean
        }
        Returns: undefined
      }
      spendable_cash_balance: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      submit_beta_application: {
        Args: {
          p_age_range: string
          p_availability: string
          p_challenge: string
          p_comfortable: string
          p_consent: boolean
          p_describes: string
          p_email: string
          p_experience: string
          p_frequency: string
          p_full_name: string
          p_heard_from: string
          p_invite_code: string
          p_money_methods: string[]
          p_reason: string
          p_want: string
          p_website: string
        }
        Returns: undefined
      }
      submit_beta_survey: {
        Args: {
          p_confusing: string
          p_missing: string
          p_most_used: string
          p_usefulness: number
          p_would_pay: string
        }
        Returns: string
      }
      suggested_safe_to_spend_cushion: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      sync_card_goal_completion: {
        Args: { p_goal_id: string; p_reassess: boolean; p_touched: string[] }
        Returns: undefined
      }
      transfer_leg_refusal: {
        Args: {
          p_accountid?: string
          p_amount?: number
          p_date?: string
          p_tx: Omit<
            Database["public"]["Tables"]["transactions"]["Row"],
            Database["public"]["Tables"]["transactions"]["ComputedFields"]
          >
          p_type?: string
        }
        Returns: string
      }
      undo_import: {
        Args: { p_import_id: string }
        Returns: {
          out_deleted: number
        }[]
      }
      undo_import_conversions: {
        Args: { p_import_id: string }
        Returns: number
      }
      undo_make_transfer: {
        Args: { p_transfer_group_id: string }
        Returns: undefined
      }
      unlink_goal_from_card: { Args: { p_goal_id: string }; Returns: number }
      update_transfer: {
        Args: {
          p_amount: number
          p_description: string
          p_from_accountid: string
          p_from_anchor_answer_set_at?: string
          p_from_counts_despite_anchor?: boolean
          p_goalid?: string
          p_notes?: string
          p_set_goal?: boolean
          p_to_accountid: string
          p_to_anchor_answer_set_at?: string
          p_to_counts_despite_anchor?: boolean
          p_transaction_date: string
          p_transfer_group_id: string
          p_update_schedule?: boolean
        }
        Returns: undefined
      }
      user_day: { Args: { p_at: string; p_userid: string }; Returns: string }
      user_time_zone: { Args: { p_userid: string }; Returns: string }
      username_is_available: { Args: { p_username: string }; Returns: boolean }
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
  public: {
    Enums: {},
  },
} as const
