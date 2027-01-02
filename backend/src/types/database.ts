
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "admin_audit_logs": {
                  Row: {
                    "action": string,"actor_id": string | null,"actor_role": string | null,"after_values": Json | null,"before_values": Json | null,"created_at": string,"id": string,"ip_address": string | null,"resource_id": string | null,"resource_type": string,"user_agent": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"actor_role"?: string | null,"after_values"?: Json | null,"before_values"?: Json | null,"created_at"?: string,"id"?: string,"ip_address"?: string | null,"resource_id"?: string | null,"resource_type": string,"user_agent"?: string | null
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"actor_role"?: string | null,"after_values"?: Json | null,"before_values"?: Json | null,"created_at"?: string,"id"?: string,"ip_address"?: string | null,"resource_id"?: string | null,"resource_type"?: string,"user_agent"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "admin_audit_logs_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"booking_addresses": {
                  Row: {
                    "address_line_1": string,"address_line_2": string | null,"city": string,"country": string,"created_at": string,"id": string,"is_default": boolean,"label": string | null,"latitude": number | null,"longitude": number | null,"phone": string | null,"postal_code": string | null,"recipient_name": string | null,"region": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address_line_1": string,"address_line_2"?: string | null,"city": string,"country"?: string,"created_at"?: string,"id"?: string,"is_default"?: boolean,"label"?: string | null,"latitude"?: number | null,"longitude"?: number | null,"phone"?: string | null,"postal_code"?: string | null,"recipient_name"?: string | null,"region"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "address_line_1"?: string,"address_line_2"?: string | null,"city"?: string,"country"?: string,"created_at"?: string,"id"?: string,"is_default"?: boolean,"label"?: string | null,"latitude"?: number | null,"longitude"?: number | null,"phone"?: string | null,"postal_code"?: string | null,"recipient_name"?: string | null,"region"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "booking_addresses_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"booking_selected_options": {
                  Row: {
                    "booking_id": string,"created_at": string,"id": string,"name_fr_snapshot": string,"option_id": string,"option_type": string,"price_xof_snapshot": number
                  }
                  ComputedFields: never
                  Insert: {
                    "booking_id": string,"created_at"?: string,"id"?: string,"name_fr_snapshot": string,"option_id": string,"option_type": string,"price_xof_snapshot": number
                  }
                  Update: {
                    "booking_id"?: string,"created_at"?: string,"id"?: string,"name_fr_snapshot"?: string,"option_id"?: string,"option_type"?: string,"price_xof_snapshot"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "booking_selected_options_booking_id_fkey"
      columns: ["booking_id"]
isOneToOne: false
      referencedRelation: "bookings"
      referencedColumns: ["id"]
    }
                  ]
                },"booking_status_history": {
                  Row: {
                    "booking_id": string,"changed_by": string | null,"changed_by_role": string | null,"created_at": string,"from_status": string | null,"id": string,"reason": string | null,"to_status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "booking_id": string,"changed_by"?: string | null,"changed_by_role"?: string | null,"created_at"?: string,"from_status"?: string | null,"id"?: string,"reason"?: string | null,"to_status": string
                  }
                  Update: {
                    "booking_id"?: string,"changed_by"?: string | null,"changed_by_role"?: string | null,"created_at"?: string,"from_status"?: string | null,"id"?: string,"reason"?: string | null,"to_status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "booking_status_history_booking_id_fkey"
      columns: ["booking_id"]
isOneToOne: false
      referencedRelation: "bookings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "booking_status_history_changed_by_fkey"
      columns: ["changed_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"bookings": {
                  Row: {
                    "accepted_at": string | null,"actual_end_at": string | null,"actual_start_at": string | null,"add_ons_price_xof": number,"address_snapshot": Json | null,"base_price_xof": number,"booking_number": string,"cancellation_reason": string | null,"cancelled_at": string | null,"cancelled_by": string | null,"completed_at": string | null,"confirmed_at": string | null,"created_at": string,"customer_id": string,"customer_notes": string | null,"id": string,"idempotency_key": string | null,"packages_price_xof": number,"payment_expires_at": string | null,"provider_id": string,"provider_notes": string | null,"rejection_reason": string | null,"scheduled_end_at": string,"scheduled_start_at": string,"service_id": string,"status": string,"total_amount_xof": number,"travel_fee_xof": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"actual_end_at"?: string | null,"actual_start_at"?: string | null,"add_ons_price_xof"?: number,"address_snapshot"?: Json | null,"base_price_xof": number,"booking_number": string,"cancellation_reason"?: string | null,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"completed_at"?: string | null,"confirmed_at"?: string | null,"created_at"?: string,"customer_id": string,"customer_notes"?: string | null,"id"?: string,"idempotency_key"?: string | null,"packages_price_xof"?: number,"payment_expires_at"?: string | null,"provider_id": string,"provider_notes"?: string | null,"rejection_reason"?: string | null,"scheduled_end_at": string,"scheduled_start_at": string,"service_id": string,"status"?: string,"total_amount_xof": number,"travel_fee_xof"?: number,"updated_at"?: string
                  }
                  Update: {
                    "accepted_at"?: string | null,"actual_end_at"?: string | null,"actual_start_at"?: string | null,"add_ons_price_xof"?: number,"address_snapshot"?: Json | null,"base_price_xof"?: number,"booking_number"?: string,"cancellation_reason"?: string | null,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"completed_at"?: string | null,"confirmed_at"?: string | null,"created_at"?: string,"customer_id"?: string,"customer_notes"?: string | null,"id"?: string,"idempotency_key"?: string | null,"packages_price_xof"?: number,"payment_expires_at"?: string | null,"provider_id"?: string,"provider_notes"?: string | null,"rejection_reason"?: string | null,"scheduled_end_at"?: string,"scheduled_start_at"?: string,"service_id"?: string,"status"?: string,"total_amount_xof"?: number,"travel_fee_xof"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "bookings_cancelled_by_fkey"
      columns: ["cancelled_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bookings_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bookings_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "provider_profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bookings_service_id_fkey"
      columns: ["service_id"]
isOneToOne: false
      referencedRelation: "services"
      referencedColumns: ["id"]
    }
                  ]
                },"categories": {
                  Row: {
                    "created_at": string,"description_fr": string | null,"icon": string | null,"id": string,"image_url": string | null,"is_active": boolean,"name_fr": string,"parent_id": string | null,"slug": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description_fr"?: string | null,"icon"?: string | null,"id"?: string,"image_url"?: string | null,"is_active"?: boolean,"name_fr": string,"parent_id"?: string | null,"slug": string,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"description_fr"?: string | null,"icon"?: string | null,"id"?: string,"image_url"?: string | null,"is_active"?: boolean,"name_fr"?: string,"parent_id"?: string | null,"slug"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "categories_parent_id_fkey"
      columns: ["parent_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id"]
    }
                  ]
                },"conversation_reads": {
                  Row: {
                    "conversation_id": string,"last_read_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "conversation_id": string,"last_read_at"?: string,"user_id": string
                  }
                  Update: {
                    "conversation_id"?: string,"last_read_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "conversation_reads_conversation_id_fkey"
      columns: ["conversation_id"]
isOneToOne: false
      referencedRelation: "conversations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "conversation_reads_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"conversations": {
                  Row: {
                    "booking_id": string | null,"created_at": string,"id": string,"last_message_at": string | null,"participant_high": string,"participant_low": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "booking_id"?: string | null,"created_at"?: string,"id"?: string,"last_message_at"?: string | null,"participant_high": string,"participant_low": string,"updated_at"?: string
                  }
                  Update: {
                    "booking_id"?: string | null,"created_at"?: string,"id"?: string,"last_message_at"?: string | null,"participant_high"?: string,"participant_low"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "conversations_booking_id_fkey"
      columns: ["booking_id"]
isOneToOne: false
      referencedRelation: "bookings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "conversations_participant_high_fkey"
      columns: ["participant_high"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "conversations_participant_low_fkey"
      columns: ["participant_low"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"dispute_messages": {
                  Row: {
                    "created_at": string,"dispute_id": string,"id": string,"message": string,"sender_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"dispute_id": string,"id"?: string,"message": string,"sender_id": string
                  }
                  Update: {
                    "created_at"?: string,"dispute_id"?: string,"id"?: string,"message"?: string,"sender_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "dispute_messages_dispute_id_fkey"
      columns: ["dispute_id"]
isOneToOne: false
      referencedRelation: "disputes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "dispute_messages_sender_id_fkey"
      columns: ["sender_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"disputes": {
                  Row: {
                    "booking_id": string,"created_at": string,"description": string | null,"id": string,"opened_by": string,"opened_by_role": string,"payment_id": string | null,"reason": string,"refund_amount_xof": number | null,"resolution": string | null,"resolution_type": string | null,"resolved_at": string | null,"resolved_by": string | null,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "booking_id": string,"created_at"?: string,"description"?: string | null,"id"?: string,"opened_by": string,"opened_by_role": string,"payment_id"?: string | null,"reason": string,"refund_amount_xof"?: number | null,"resolution"?: string | null,"resolution_type"?: string | null,"resolved_at"?: string | null,"resolved_by"?: string | null,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "booking_id"?: string,"created_at"?: string,"description"?: string | null,"id"?: string,"opened_by"?: string,"opened_by_role"?: string,"payment_id"?: string | null,"reason"?: string,"refund_amount_xof"?: number | null,"resolution"?: string | null,"resolution_type"?: string | null,"resolved_at"?: string | null,"resolved_by"?: string | null,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "disputes_booking_id_fkey"
      columns: ["booking_id"]
isOneToOne: false
      referencedRelation: "bookings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "disputes_opened_by_fkey"
      columns: ["opened_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "disputes_payment_id_fkey"
      columns: ["payment_id"]
isOneToOne: false
      referencedRelation: "payments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "disputes_resolved_by_fkey"
      columns: ["resolved_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"favorites": {
                  Row: {
                    "created_at": string,"id": string,"target_id": string,"target_type": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"target_id": string,"target_type": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"target_id"?: string,"target_type"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "favorites_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"financial_ledger": {
                  Row: {
                    "account": string,"amount_xof": number,"booking_id": string | null,"created_at": string,"currency": string,"customer_id": string | null,"entry_type": string,"id": string,"idempotency_key": string | null,"metadata": NonNullable<Json>,"payment_id": string | null,"payout_id": string | null,"provider_id": string | null,"reason": string | null,"refund_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "account": string,"amount_xof": number,"booking_id"?: string | null,"created_at"?: string,"currency"?: string,"customer_id"?: string | null,"entry_type": string,"id"?: string,"idempotency_key"?: string | null,"metadata"?: NonNullable<Json>,"payment_id"?: string | null,"payout_id"?: string | null,"provider_id"?: string | null,"reason"?: string | null,"refund_id"?: string | null
                  }
                  Update: {
                    "account"?: string,"amount_xof"?: number,"booking_id"?: string | null,"created_at"?: string,"currency"?: string,"customer_id"?: string | null,"entry_type"?: string,"id"?: string,"idempotency_key"?: string | null,"metadata"?: NonNullable<Json>,"payment_id"?: string | null,"payout_id"?: string | null,"provider_id"?: string | null,"reason"?: string | null,"refund_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "financial_ledger_booking_id_fkey"
      columns: ["booking_id"]
isOneToOne: false
      referencedRelation: "bookings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "financial_ledger_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "financial_ledger_payment_id_fkey"
      columns: ["payment_id"]
isOneToOne: false
      referencedRelation: "payments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "financial_ledger_payout_id_fkey"
      columns: ["payout_id"]
isOneToOne: false
      referencedRelation: "payouts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "financial_ledger_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "provider_profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "financial_ledger_refund_id_fkey"
      columns: ["refund_id"]
isOneToOne: false
      referencedRelation: "refunds"
      referencedColumns: ["id"]
    }
                  ]
                },"messages": {
                  Row: {
                    "attachment_url": string | null,"content": string | null,"conversation_id": string,"created_at": string,"deleted_at": string | null,"id": string,"is_read": boolean,"message_type": string,"read_at": string | null,"sender_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attachment_url"?: string | null,"content"?: string | null,"conversation_id": string,"created_at"?: string,"deleted_at"?: string | null,"id"?: string,"is_read"?: boolean,"message_type"?: string,"read_at"?: string | null,"sender_id": string
                  }
                  Update: {
                    "attachment_url"?: string | null,"content"?: string | null,"conversation_id"?: string,"created_at"?: string,"deleted_at"?: string | null,"id"?: string,"is_read"?: boolean,"message_type"?: string,"read_at"?: string | null,"sender_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "messages_conversation_id_fkey"
      columns: ["conversation_id"]
isOneToOne: false
      referencedRelation: "conversations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messages_sender_id_fkey"
      columns: ["sender_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "body_fr": string | null,"created_at": string,"data": NonNullable<Json>,"id": string,"is_read": boolean,"read_at": string | null,"title_fr": string,"type": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body_fr"?: string | null,"created_at"?: string,"data"?: NonNullable<Json>,"id"?: string,"is_read"?: boolean,"read_at"?: string | null,"title_fr": string,"type": string,"user_id": string
                  }
                  Update: {
                    "body_fr"?: string | null,"created_at"?: string,"data"?: NonNullable<Json>,"id"?: string,"is_read"?: boolean,"read_at"?: string | null,"title_fr"?: string,"type"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"payments": {
                  Row: {
                    "amount_xof": number,"booking_id": string,"cancelled_at": string | null,"commission_amount_xof": number,"commission_bps_snapshot": number | null,"created_at": string,"currency": string,"customer_id": string,"expires_at": string | null,"failed_at": string | null,"failure_reason": string | null,"id": string,"idempotency_key": string | null,"metadata": NonNullable<Json>,"paid_at": string | null,"payment_method": string | null,"payment_provider": string,"payment_url": string | null,"provider_amount_xof": number,"provider_id": string,"provider_reference": string | null,"provider_transaction_id": string | null,"refunded_amount_xof": number,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_xof": number,"booking_id": string,"cancelled_at"?: string | null,"commission_amount_xof"?: number,"commission_bps_snapshot"?: number | null,"created_at"?: string,"currency"?: string,"customer_id": string,"expires_at"?: string | null,"failed_at"?: string | null,"failure_reason"?: string | null,"id"?: string,"idempotency_key"?: string | null,"metadata"?: NonNullable<Json>,"paid_at"?: string | null,"payment_method"?: string | null,"payment_provider"?: string,"payment_url"?: string | null,"provider_amount_xof"?: number,"provider_id": string,"provider_reference"?: string | null,"provider_transaction_id"?: string | null,"refunded_amount_xof"?: number,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "amount_xof"?: number,"booking_id"?: string,"cancelled_at"?: string | null,"commission_amount_xof"?: number,"commission_bps_snapshot"?: number | null,"created_at"?: string,"currency"?: string,"customer_id"?: string,"expires_at"?: string | null,"failed_at"?: string | null,"failure_reason"?: string | null,"id"?: string,"idempotency_key"?: string | null,"metadata"?: NonNullable<Json>,"paid_at"?: string | null,"payment_method"?: string | null,"payment_provider"?: string,"payment_url"?: string | null,"provider_amount_xof"?: number,"provider_id"?: string,"provider_reference"?: string | null,"provider_transaction_id"?: string | null,"refunded_amount_xof"?: number,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payments_booking_id_fkey"
      columns: ["booking_id"]
isOneToOne: false
      referencedRelation: "bookings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payments_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payments_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "provider_profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"payout_items": {
                  Row: {
                    "created_at": string,"id": string,"payment_id": string,"payout_id": string,"provider_amount_xof": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"payment_id": string,"payout_id": string,"provider_amount_xof": number
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"payment_id"?: string,"payout_id"?: string,"provider_amount_xof"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "payout_items_payment_id_fkey"
      columns: ["payment_id"]
isOneToOne: false
      referencedRelation: "payments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payout_items_payout_id_fkey"
      columns: ["payout_id"]
isOneToOne: false
      referencedRelation: "payouts"
      referencedColumns: ["id"]
    }
                  ]
                },"payouts": {
                  Row: {
                    "amount_xof": number,"created_at": string,"currency": string,"failure_reason": string | null,"id": string,"initiated_at": string | null,"metadata": NonNullable<Json>,"payment_provider": string,"provider_id": string,"provider_reference": string | null,"requested_at": string,"requested_by": string | null,"settled_at": string | null,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_xof": number,"created_at"?: string,"currency"?: string,"failure_reason"?: string | null,"id"?: string,"initiated_at"?: string | null,"metadata"?: NonNullable<Json>,"payment_provider"?: string,"provider_id": string,"provider_reference"?: string | null,"requested_at"?: string,"requested_by"?: string | null,"settled_at"?: string | null,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "amount_xof"?: number,"created_at"?: string,"currency"?: string,"failure_reason"?: string | null,"id"?: string,"initiated_at"?: string | null,"metadata"?: NonNullable<Json>,"payment_provider"?: string,"provider_id"?: string,"provider_reference"?: string | null,"requested_at"?: string,"requested_by"?: string | null,"settled_at"?: string | null,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payouts_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "provider_profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payouts_requested_by_fkey"
      columns: ["requested_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"platform_config": {
                  Row: {
                    "config_key": string,"config_value": NonNullable<Json>,"created_at": string,"description": string | null,"id": string,"is_secret": boolean,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "config_key": string,"config_value": NonNullable<Json>,"created_at"?: string,"description"?: string | null,"id"?: string,"is_secret"?: boolean,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "config_key"?: string,"config_value"?: NonNullable<Json>,"created_at"?: string,"description"?: string | null,"id"?: string,"is_secret"?: boolean,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "platform_config_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"provider_availability": {
                  Row: {
                    "created_at": string,"day_of_week": number,"end_time": string,"id": string,"is_active": boolean,"provider_id": string,"start_time": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"day_of_week": number,"end_time": string,"id"?: string,"is_active"?: boolean,"provider_id": string,"start_time": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"day_of_week"?: number,"end_time"?: string,"id"?: string,"is_active"?: boolean,"provider_id"?: string,"start_time"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "provider_availability_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "provider_profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"provider_payment_accounts": {
                  Row: {
                    "account_status": string,"created_at": string,"external_account_id": string | null,"id": string,"last_synced_at": string | null,"onboarding_expires_at": string | null,"onboarding_url": string | null,"payment_provider": string,"payout_destination_masked": string | null,"payout_method": string | null,"provider_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_status"?: string,"created_at"?: string,"external_account_id"?: string | null,"id"?: string,"last_synced_at"?: string | null,"onboarding_expires_at"?: string | null,"onboarding_url"?: string | null,"payment_provider"?: string,"payout_destination_masked"?: string | null,"payout_method"?: string | null,"provider_id": string,"updated_at"?: string
                  }
                  Update: {
                    "account_status"?: string,"created_at"?: string,"external_account_id"?: string | null,"id"?: string,"last_synced_at"?: string | null,"onboarding_expires_at"?: string | null,"onboarding_url"?: string | null,"payment_provider"?: string,"payout_destination_masked"?: string | null,"payout_method"?: string | null,"provider_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "provider_payment_accounts_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: true
      referencedRelation: "provider_profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"provider_profiles": {
                  Row: {
                    "address": string | null,"avatar_url": string | null,"average_rating": number,"business_name": string,"city": string | null,"coverage_areas": (string)[] | null,"created_at": string,"description": string | null,"id": string,"is_available": boolean,"max_concurrent_bookings": number,"phone": string | null,"rejection_reason": string | null,"slot_duration_minutes": number,"total_completed_bookings": number,"total_reviews": number,"updated_at": string,"user_id": string,"verification_reviewed_at": string | null,"verification_status": string,"verification_submitted_at": string | null,"years_experience": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"avatar_url"?: string | null,"average_rating"?: number,"business_name": string,"city"?: string | null,"coverage_areas"?: (string)[] | null,"created_at"?: string,"description"?: string | null,"id"?: string,"is_available"?: boolean,"max_concurrent_bookings"?: number,"phone"?: string | null,"rejection_reason"?: string | null,"slot_duration_minutes"?: number,"total_completed_bookings"?: number,"total_reviews"?: number,"updated_at"?: string,"user_id": string,"verification_reviewed_at"?: string | null,"verification_status"?: string,"verification_submitted_at"?: string | null,"years_experience"?: number | null
                  }
                  Update: {
                    "address"?: string | null,"avatar_url"?: string | null,"average_rating"?: number,"business_name"?: string,"city"?: string | null,"coverage_areas"?: (string)[] | null,"created_at"?: string,"description"?: string | null,"id"?: string,"is_available"?: boolean,"max_concurrent_bookings"?: number,"phone"?: string | null,"rejection_reason"?: string | null,"slot_duration_minutes"?: number,"total_completed_bookings"?: number,"total_reviews"?: number,"updated_at"?: string,"user_id"?: string,"verification_reviewed_at"?: string | null,"verification_status"?: string,"verification_submitted_at"?: string | null,"years_experience"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "provider_profiles_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"provider_unavailable_dates": {
                  Row: {
                    "created_at": string,"end_date": string,"id": string,"provider_id": string,"reason": string | null,"start_date": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"end_date": string,"id"?: string,"provider_id": string,"reason"?: string | null,"start_date": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"end_date"?: string,"id"?: string,"provider_id"?: string,"reason"?: string | null,"start_date"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "provider_unavailable_dates_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "provider_profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"provider_verification_documents": {
                  Row: {
                    "checksum_sha256": string | null,"created_at": string,"document_type": string,"file_name": string,"file_path": string,"file_size_bytes": number,"id": string,"mime_type": string,"provider_id": string,"review_note": string | null,"reviewed_at": string | null,"reviewed_by": string | null,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "checksum_sha256"?: string | null,"created_at"?: string,"document_type": string,"file_name": string,"file_path": string,"file_size_bytes": number,"id"?: string,"mime_type": string,"provider_id": string,"review_note"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "checksum_sha256"?: string | null,"created_at"?: string,"document_type"?: string,"file_path"?: string,"file_name"?: string,"file_size_bytes"?: number,"id"?: string,"mime_type"?: string,"provider_id"?: string,"review_note"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "provider_verification_documents_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "provider_profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "provider_verification_documents_reviewed_by_fkey"
      columns: ["reviewed_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"provider_verification_history": {
                  Row: {
                    "created_at": string,"from_status": string | null,"id": string,"provider_id": string,"reason": string | null,"reviewed_by": string | null,"to_status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"from_status"?: string | null,"id"?: string,"provider_id": string,"reason"?: string | null,"reviewed_by"?: string | null,"to_status": string
                  }
                  Update: {
                    "created_at"?: string,"from_status"?: string | null,"id"?: string,"provider_id"?: string,"reason"?: string | null,"reviewed_by"?: string | null,"to_status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "provider_verification_history_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "provider_profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "provider_verification_history_reviewed_by_fkey"
      columns: ["reviewed_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"push_tokens": {
                  Row: {
                    "created_at": string,"id": string,"platform": string,"token": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"platform"?: string,"token": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"platform"?: string,"token"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "push_tokens_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"recently_viewed": {
                  Row: {
                    "service_id": string,"user_id": string,"viewed_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "service_id": string,"user_id": string,"viewed_at"?: string
                  }
                  Update: {
                    "service_id"?: string,"user_id"?: string,"viewed_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recently_viewed_service_id_fkey"
      columns: ["service_id"]
isOneToOne: false
      referencedRelation: "services"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recently_viewed_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"refunds": {
                  Row: {
                    "amount_xof": number,"booking_id": string,"created_at": string,"currency": string,"failure_reason": string | null,"id": string,"idempotency_key": string | null,"payment_id": string,"provider_reference": string | null,"provider_transaction_id": string | null,"reason": string,"requested_by": string | null,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_xof": number,"booking_id": string,"created_at"?: string,"currency"?: string,"failure_reason"?: string | null,"id"?: string,"idempotency_key"?: string | null,"payment_id": string,"provider_reference"?: string | null,"provider_transaction_id"?: string | null,"reason": string,"requested_by"?: string | null,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "amount_xof"?: number,"booking_id"?: string,"created_at"?: string,"currency"?: string,"failure_reason"?: string | null,"id"?: string,"idempotency_key"?: string | null,"payment_id"?: string,"provider_reference"?: string | null,"provider_transaction_id"?: string | null,"reason"?: string,"requested_by"?: string | null,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "refunds_booking_id_fkey"
      columns: ["booking_id"]
isOneToOne: false
      referencedRelation: "bookings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "refunds_payment_id_fkey"
      columns: ["payment_id"]
isOneToOne: false
      referencedRelation: "payments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "refunds_requested_by_fkey"
      columns: ["requested_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"review_reports": {
                  Row: {
                    "created_at": string,"details": string | null,"id": string,"reason": string,"reporter_id": string,"resolved_at": string | null,"resolved_by": string | null,"review_id": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"details"?: string | null,"id"?: string,"reason": string,"reporter_id": string,"resolved_at"?: string | null,"resolved_by"?: string | null,"review_id": string,"status"?: string
                  }
                  Update: {
                    "created_at"?: string,"details"?: string | null,"id"?: string,"reason"?: string,"reporter_id"?: string,"resolved_at"?: string | null,"resolved_by"?: string | null,"review_id"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "review_reports_reporter_id_fkey"
      columns: ["reporter_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "review_reports_resolved_by_fkey"
      columns: ["resolved_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "review_reports_review_id_fkey"
      columns: ["review_id"]
isOneToOne: false
      referencedRelation: "reviews"
      referencedColumns: ["id"]
    }
                  ]
                },"reviews": {
                  Row: {
                    "booking_id": string,"comment_fr": string | null,"created_at": string,"customer_id": string,"id": string,"is_public": boolean,"provider_id": string,"provider_response": string | null,"rating": number,"responded_at": string | null,"service_id": string,"title_fr": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "booking_id": string,"comment_fr"?: string | null,"created_at"?: string,"customer_id": string,"id"?: string,"is_public"?: boolean,"provider_id": string,"provider_response"?: string | null,"rating": number,"responded_at"?: string | null,"service_id": string,"title_fr"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "booking_id"?: string,"comment_fr"?: string | null,"created_at"?: string,"customer_id"?: string,"id"?: string,"is_public"?: boolean,"provider_id"?: string,"provider_response"?: string | null,"rating"?: number,"responded_at"?: string | null,"service_id"?: string,"title_fr"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reviews_booking_id_fkey"
      columns: ["booking_id"]
isOneToOne: true
      referencedRelation: "bookings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "provider_profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_service_id_fkey"
      columns: ["service_id"]
isOneToOne: false
      referencedRelation: "services"
      referencedColumns: ["id"]
    }
                  ]
                },"service_add_ons": {
                  Row: {
                    "created_at": string,"description_fr": string | null,"display_order": number,"id": string,"is_active": boolean,"name_fr": string,"price_xof": number,"service_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description_fr"?: string | null,"display_order"?: number,"id"?: string,"is_active"?: boolean,"name_fr": string,"price_xof"?: number,"service_id": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"description_fr"?: string | null,"display_order"?: number,"id"?: string,"is_active"?: boolean,"name_fr"?: string,"price_xof"?: number,"service_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "service_add_ons_service_id_fkey"
      columns: ["service_id"]
isOneToOne: false
      referencedRelation: "services"
      referencedColumns: ["id"]
    }
                  ]
                },"service_images": {
                  Row: {
                    "alt_text_fr": string | null,"created_at": string,"display_order": number,"id": string,"image_url": string,"is_primary": boolean,"service_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "alt_text_fr"?: string | null,"created_at"?: string,"display_order"?: number,"id"?: string,"image_url": string,"is_primary"?: boolean,"service_id": string
                  }
                  Update: {
                    "alt_text_fr"?: string | null,"created_at"?: string,"display_order"?: number,"id"?: string,"image_url"?: string,"is_primary"?: boolean,"service_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "service_images_service_id_fkey"
      columns: ["service_id"]
isOneToOne: false
      referencedRelation: "services"
      referencedColumns: ["id"]
    }
                  ]
                },"service_locations": {
                  Row: {
                    "address_line_1": string | null,"address_line_2": string | null,"city": string | null,"country": string,"created_at": string,"id": string,"is_primary": boolean,"latitude": number | null,"location_type": string,"longitude": number | null,"max_travel_distance_km": number | null,"region": string | null,"service_id": string,"travel_fee_xof": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address_line_1"?: string | null,"address_line_2"?: string | null,"city"?: string | null,"country"?: string,"created_at"?: string,"id"?: string,"is_primary"?: boolean,"latitude"?: number | null,"location_type": string,"longitude"?: number | null,"max_travel_distance_km"?: number | null,"region"?: string | null,"service_id": string,"travel_fee_xof"?: number,"updated_at"?: string
                  }
                  Update: {
                    "address_line_1"?: string | null,"address_line_2"?: string | null,"city"?: string | null,"country"?: string,"created_at"?: string,"id"?: string,"is_primary"?: boolean,"latitude"?: number | null,"location_type"?: string,"longitude"?: number | null,"max_travel_distance_km"?: number | null,"region"?: string | null,"service_id"?: string,"travel_fee_xof"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "service_locations_service_id_fkey"
      columns: ["service_id"]
isOneToOne: false
      referencedRelation: "services"
      referencedColumns: ["id"]
    }
                  ]
                },"service_packages": {
                  Row: {
                    "created_at": string,"description_fr": string | null,"display_order": number,"duration_minutes": number | null,"id": string,"is_active": boolean,"name_fr": string,"price_xof": number,"service_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description_fr"?: string | null,"display_order"?: number,"duration_minutes"?: number | null,"id"?: string,"is_active"?: boolean,"name_fr": string,"price_xof": number,"service_id": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"description_fr"?: string | null,"display_order"?: number,"duration_minutes"?: number | null,"id"?: string,"is_active"?: boolean,"name_fr"?: string,"price_xof"?: number,"service_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "service_packages_service_id_fkey"
      columns: ["service_id"]
isOneToOne: false
      referencedRelation: "services"
      referencedColumns: ["id"]
    }
                  ]
                },"services": {
                  Row: {
                    "approved_at": string | null,"approved_by": string | null,"base_price_xof": number,"category_id": string,"created_at": string,"currency": string,"deleted_at": string | null,"description_fr": string,"estimated_duration_minutes": number | null,"id": string,"is_active": boolean,"is_featured": boolean,"moderation_note": string | null,"moderation_status": string,"pricing_model": string,"provider_id": string,"submitted_for_review_at": string | null,"title_fr": string,"updated_at": string,"view_count": number
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"base_price_xof": number,"category_id": string,"created_at"?: string,"currency"?: string,"deleted_at"?: string | null,"description_fr": string,"estimated_duration_minutes"?: number | null,"id"?: string,"is_active"?: boolean,"is_featured"?: boolean,"moderation_note"?: string | null,"moderation_status"?: string,"pricing_model"?: string,"provider_id": string,"submitted_for_review_at"?: string | null,"title_fr": string,"updated_at"?: string,"view_count"?: number
                  }
                  Update: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"base_price_xof"?: number,"category_id"?: string,"created_at"?: string,"currency"?: string,"deleted_at"?: string | null,"description_fr"?: string,"estimated_duration_minutes"?: number | null,"id"?: string,"is_active"?: boolean,"is_featured"?: boolean,"moderation_note"?: string | null,"moderation_status"?: string,"pricing_model"?: string,"provider_id"?: string,"submitted_for_review_at"?: string | null,"title_fr"?: string,"updated_at"?: string,"view_count"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "services_approved_by_fkey"
      columns: ["approved_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "services_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "services_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "provider_profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"user_profiles": {
                  Row: {
                    "avatar_url": string | null,"created_at": string,"date_of_birth": string | null,"first_name": string | null,"gender": string | null,"id": string,"last_name": string | null,"notification_preferences": NonNullable<Json>,"privacy_settings": NonNullable<Json>,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_url"?: string | null,"created_at"?: string,"date_of_birth"?: string | null,"first_name"?: string | null,"gender"?: string | null,"id"?: string,"last_name"?: string | null,"notification_preferences"?: NonNullable<Json>,"privacy_settings"?: NonNullable<Json>,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "avatar_url"?: string | null,"created_at"?: string,"date_of_birth"?: string | null,"first_name"?: string | null,"gender"?: string | null,"id"?: string,"last_name"?: string | null,"notification_preferences"?: NonNullable<Json>,"privacy_settings"?: NonNullable<Json>,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_profiles_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"users": {
                  Row: {
                    "apple_user_id": string | null,"created_at": string,"deleted_at": string | null,"email": string,"email_verified": boolean,"id": string,"is_active": boolean,"last_login_at": string | null,"locale": string,"phone": string | null,"phone_verified": boolean,"role": string,"suspended_at": string | null,"suspended_reason": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "apple_user_id"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"email": string,"email_verified"?: boolean,"id": string,"is_active"?: boolean,"last_login_at"?: string | null,"locale"?: string,"phone"?: string | null,"phone_verified"?: boolean,"role"?: string,"suspended_at"?: string | null,"suspended_reason"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "apple_user_id"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"email"?: string,"email_verified"?: boolean,"id"?: string,"is_active"?: boolean,"last_login_at"?: string | null,"locale"?: string,"phone"?: string | null,"phone_verified"?: boolean,"role"?: string,"suspended_at"?: string | null,"suspended_reason"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "compute_available_slots":
{ Args: { "p_date_from": string,"p_date_to": string,"p_provider_id": string }; Returns: {
              "slot_end": string,"slot_start": string
            }[]
                           },
"create_booking_with_capacity_check":
{ Args: { "p_add_on_ids"?: (string)[],"p_address_snapshot"?: Json,"p_customer_id": string,"p_customer_notes"?: string,"p_idempotency_key"?: string,"p_package_ids"?: (string)[],"p_scheduled_start": string,"p_service_id": string }; Returns: string
                           },
"create_payout_request":
{ Args: { "p_amount_xof": number,"p_idempotency_key": string,"p_payment_provider"?: string,"p_provider_id": string,"p_requested_by"?: string }; Returns: {
              "amount_xof": number,
              "created": boolean,
              "payout_id": string,
              "status": string
            }[]
                           },
"current_user_id":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"dearmor":
{ Args: { "": string }; Returns: string
                           },
"gen_random_uuid":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"gen_salt":
{ Args: { "": string }; Returns: string
                           },
"get_provider_balance":
{ Args: { "p_provider_id": string }; Returns: {
              "available_xof": number,"paid_out_xof": number,"pending_payout_xof": number,"total_earnings_xof": number
            }[]
                           },
"increment_completed_bookings":
{ Args: { "p_provider_id": string }; Returns: undefined
                           },
"is_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"pgp_armor_headers":
{ Args: { "": string }; Returns: Record<string, unknown>[]
                           },
"provider_id_for_user":
{ Args: { "p_user_id": string }; Returns: string
                           },
"user_id_for_provider":
{ Args: { "p_provider_id": string }; Returns: string
                           },
"uuid_generate_v1":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"uuid_generate_v1mc":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"uuid_generate_v3":
{ Args: { "name": string,"namespace": string }; Returns: string
                           },
"uuid_generate_v4":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"uuid_generate_v5":
{ Args: { "name": string,"namespace": string }; Returns: string
                           },
"uuid_nil":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"uuid_ns_dns":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"uuid_ns_oid":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"uuid_ns_url":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"uuid_ns_x500":
{ Args: Record<PropertyKey, never>; Returns: string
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

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            
          }
        }
} as const
