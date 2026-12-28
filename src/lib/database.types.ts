
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "allergens": {
                  Row: {
                    "category": string,"created_at": string,"id": string,"is_active": boolean,"name": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "category"?: string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"name": string,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "category"?: string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"name"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"app_settings": {
                  Row: {
                    "created_at": string,"facility_name": string | null,"grams_per_go": number,"id": boolean,"kitchen_name": string | null,"name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"facility_name"?: string | null,"grams_per_go"?: number,"id"?: boolean,"kitchen_name"?: string | null,"name": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"facility_name"?: string | null,"grams_per_go"?: number,"id"?: boolean,"kitchen_name"?: string | null,"name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"audit_logs": {
                  Row: {
                    "action": string,"actor_id": string | null,"actor_name": string | null,"actor_role": Database["public"]['Enums']["user_role"] | null,"created_at": string,"id": string,"new_data": Json | null,"old_data": Json | null,"record_id": string | null,"resident_id": string | null,"staff_id": string | null,"staff_name": string | null,"table_name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"actor_name"?: string | null,"actor_role"?: Database["public"]['Enums']["user_role"] | null,"created_at"?: string,"id"?: string,"new_data"?: Json | null,"old_data"?: Json | null,"record_id"?: string | null,"resident_id"?: string | null,"staff_id"?: string | null,"staff_name"?: string | null,"table_name": string
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"actor_name"?: string | null,"actor_role"?: Database["public"]['Enums']["user_role"] | null,"created_at"?: string,"id"?: string,"new_data"?: Json | null,"old_data"?: Json | null,"record_id"?: string | null,"resident_id"?: string | null,"staff_id"?: string | null,"staff_name"?: string | null,"table_name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"audit_logs_archive": {
                  Row: {
                    "action": string,"actor_id": string | null,"actor_name": string | null,"actor_role": Database["public"]['Enums']["user_role"] | null,"archived_at": string,"created_at": string,"id": string,"new_data": Json | null,"old_data": Json | null,"record_id": string | null,"resident_id": string | null,"staff_id": string | null,"staff_name": string | null,"table_name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"actor_name"?: string | null,"actor_role"?: Database["public"]['Enums']["user_role"] | null,"archived_at"?: string,"created_at": string,"id": string,"new_data"?: Json | null,"old_data"?: Json | null,"record_id"?: string | null,"resident_id"?: string | null,"staff_id"?: string | null,"staff_name"?: string | null,"table_name": string
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"actor_name"?: string | null,"actor_role"?: Database["public"]['Enums']["user_role"] | null,"archived_at"?: string,"created_at"?: string,"id"?: string,"new_data"?: Json | null,"old_data"?: Json | null,"record_id"?: string | null,"resident_id"?: string | null,"staff_id"?: string | null,"staff_name"?: string | null,"table_name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"card_prints": {
                  Row: {
                    "content": NonNullable<Json>,"content_key": string,"effective_from": string,"id": string,"printed_at": string,"printed_by": string | null,"resident_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "content": NonNullable<Json>,"content_key": string,"effective_from": string,"id"?: string,"printed_at"?: string,"printed_by"?: string | null,"resident_id": string
                  }
                  Update: {
                    "content"?: NonNullable<Json>,"content_key"?: string,"effective_from"?: string,"id"?: string,"printed_at"?: string,"printed_by"?: string | null,"resident_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "card_prints_printed_by_fkey"
      columns: ["printed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "card_prints_resident_id_fkey"
      columns: ["resident_id"]
isOneToOne: false
      referencedRelation: "residents"
      referencedColumns: ["id"]
    }
                  ]
                },"cooking_types": {
                  Row: {
                    "card_label": string,"color": string,"created_at": string,"id": string,"is_active": boolean,"is_rice": boolean,"name": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "card_label": string,"color"?: string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"is_rice"?: boolean,"name": string,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "card_label"?: string,"color"?: string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"is_rice"?: boolean,"name"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"deadline_rules": {
                  Row: {
                    "created_at": string,"days_before": number,"hour": number,"settings_id": boolean,"stage": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"days_before": number,"hour": number,"settings_id"?: boolean,"stage": number,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"days_before"?: number,"hour"?: number,"settings_id"?: boolean,"stage"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "deadline_rules_settings_id_fkey"
      columns: ["settings_id"]
isOneToOne: false
      referencedRelation: "app_settings"
      referencedColumns: ["id"]
    }
                  ]
                },"diet_profile_meals": {
                  Row: {
                    "diet_profile_id": string,"id": string,"meal": Database["public"]['Enums']["meal_slot"],"side_form_id": string | null,"soup_form_id": string | null,"staple_cooking_type_id": string | null,"staple_portion_size_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "diet_profile_id": string,"id"?: string,"meal": Database["public"]['Enums']["meal_slot"],"side_form_id"?: string | null,"soup_form_id"?: string | null,"staple_cooking_type_id"?: string | null,"staple_portion_size_id"?: string | null
                  }
                  Update: {
                    "diet_profile_id"?: string,"id"?: string,"meal"?: Database["public"]['Enums']["meal_slot"],"side_form_id"?: string | null,"soup_form_id"?: string | null,"staple_cooking_type_id"?: string | null,"staple_portion_size_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "diet_profile_meals_diet_profile_id_fkey"
      columns: ["diet_profile_id"]
isOneToOne: false
      referencedRelation: "diet_profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "diet_profile_meals_side_form_id_fkey"
      columns: ["side_form_id"]
isOneToOne: false
      referencedRelation: "side_forms"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "diet_profile_meals_soup_form_id_fkey"
      columns: ["soup_form_id"]
isOneToOne: false
      referencedRelation: "soup_forms"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "diet_profile_meals_staple_cooking_type_id_fkey"
      columns: ["staple_cooking_type_id"]
isOneToOne: false
      referencedRelation: "cooking_types"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "diet_profile_meals_staple_portion_size_id_fkey"
      columns: ["staple_portion_size_id"]
isOneToOne: false
      referencedRelation: "portion_sizes"
      referencedColumns: ["id"]
    }
                  ]
                },"diet_profile_restrictions": {
                  Row: {
                    "diet_profile_id": string,"restriction_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "diet_profile_id": string,"restriction_id": string
                  }
                  Update: {
                    "diet_profile_id"?: string,"restriction_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "diet_profile_restrictions_diet_profile_id_fkey"
      columns: ["diet_profile_id"]
isOneToOne: false
      referencedRelation: "diet_profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "diet_profile_restrictions_restriction_id_fkey"
      columns: ["restriction_id"]
isOneToOne: false
      referencedRelation: "restrictions"
      referencedColumns: ["id"]
    }
                  ]
                },"diet_profile_skips": {
                  Row: {
                    "diet_profile_id": string,"meal": Database["public"]['Enums']["meal_slot"],"weekday_mask": number
                  }
                  ComputedFields: never
                  Insert: {
                    "diet_profile_id": string,"meal": Database["public"]['Enums']["meal_slot"],"weekday_mask": number
                  }
                  Update: {
                    "diet_profile_id"?: string,"meal"?: Database["public"]['Enums']["meal_slot"],"weekday_mask"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "diet_profile_skips_diet_profile_id_fkey"
      columns: ["diet_profile_id"]
isOneToOne: false
      referencedRelation: "diet_profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"diet_profile_utensils": {
                  Row: {
                    "diet_profile_id": string,"utensil_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "diet_profile_id": string,"utensil_id": string
                  }
                  Update: {
                    "diet_profile_id"?: string,"utensil_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "diet_profile_utensils_diet_profile_id_fkey"
      columns: ["diet_profile_id"]
isOneToOne: false
      referencedRelation: "diet_profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "diet_profile_utensils_utensil_id_fkey"
      columns: ["utensil_id"]
isOneToOne: false
      referencedRelation: "utensils"
      referencedColumns: ["id"]
    }
                  ]
                },"diet_profiles": {
                  Row: {
                    "card_note": string | null,"created_at": string,"created_by": string | null,"exception_id": string | null,"id": string,"request_id": string | null,"resident_id": string,"side_form_id": string,"soup_form_id": string,"staple_cooking_type_id": string,"staple_portion_size_id": string | null,"valid_from": string,"valid_from_meal": Database["public"]['Enums']["meal_slot"],"valid_from_slot": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "card_note"?: string | null,"created_at"?: string,"created_by"?: string | null,"exception_id"?: string | null,"id"?: string,"request_id"?: string | null,"resident_id": string,"side_form_id": string,"soup_form_id": string,"staple_cooking_type_id": string,"staple_portion_size_id"?: string | null,"valid_from": string,"valid_from_meal"?: Database["public"]['Enums']["meal_slot"],"valid_from_slot"?: never
                  }
                  Update: {
                    "card_note"?: string | null,"created_at"?: string,"created_by"?: string | null,"exception_id"?: string | null,"id"?: string,"request_id"?: string | null,"resident_id"?: string,"side_form_id"?: string,"soup_form_id"?: string,"staple_cooking_type_id"?: string,"staple_portion_size_id"?: string | null,"valid_from"?: string,"valid_from_meal"?: Database["public"]['Enums']["meal_slot"],"valid_from_slot"?: never
                  }
                  Relationships: [
                    {
      foreignKeyName: "diet_profiles_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "diet_profiles_exception_id_fkey"
      columns: ["exception_id"]
isOneToOne: false
      referencedRelation: "meal_exceptions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "diet_profiles_request_id_fkey"
      columns: ["request_id"]
isOneToOne: false
      referencedRelation: "requests"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "diet_profiles_resident_id_fkey"
      columns: ["resident_id"]
isOneToOne: false
      referencedRelation: "residents"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "diet_profiles_side_form_id_fkey"
      columns: ["side_form_id"]
isOneToOne: false
      referencedRelation: "side_forms"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "diet_profiles_soup_form_id_fkey"
      columns: ["soup_form_id"]
isOneToOne: false
      referencedRelation: "soup_forms"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "diet_profiles_staple_cooking_type_id_fkey"
      columns: ["staple_cooking_type_id"]
isOneToOne: false
      referencedRelation: "cooking_types"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "diet_profiles_staple_portion_size_id_fkey"
      columns: ["staple_portion_size_id"]
isOneToOne: false
      referencedRelation: "portion_sizes"
      referencedColumns: ["id"]
    }
                  ]
                },"leftover_allergens": {
                  Row: {
                    "allergen_id": string,"leftover_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "allergen_id": string,"leftover_id": string
                  }
                  Update: {
                    "allergen_id"?: string,"leftover_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "leftover_allergens_allergen_id_fkey"
      columns: ["allergen_id"]
isOneToOne: false
      referencedRelation: "allergens"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "leftover_allergens_leftover_id_fkey"
      columns: ["leftover_id"]
isOneToOne: false
      referencedRelation: "leftovers"
      referencedColumns: ["id"]
    }
                  ]
                },"leftover_uses": {
                  Row: {
                    "id": string,"leftover_id": string,"note": string | null,"quantity": number,"recorded_by": string | null,"resident_id": string,"used_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"leftover_id": string,"note"?: string | null,"quantity": number,"recorded_by"?: string | null,"resident_id": string,"used_at"?: string
                  }
                  Update: {
                    "id"?: string,"leftover_id"?: string,"note"?: string | null,"quantity"?: number,"recorded_by"?: string | null,"resident_id"?: string,"used_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "leftover_uses_leftover_id_fkey"
      columns: ["leftover_id"]
isOneToOne: false
      referencedRelation: "leftovers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "leftover_uses_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "leftover_uses_resident_id_fkey"
      columns: ["resident_id"]
isOneToOne: false
      referencedRelation: "residents"
      referencedColumns: ["id"]
    }
                  ]
                },"leftovers": {
                  Row: {
                    "allergy_status": Database["public"]['Enums']["allergy_status"],"close_note": string | null,"closed_at": string | null,"closed_by": string | null,"created_at": string,"created_by": string | null,"expires_on": string,"id": string,"initial_quantity": number,"name": string,"note": string | null,"quantity": number,"reason": Database["public"]['Enums']["leftover_reason"],"status": Database["public"]['Enums']["leftover_status"],"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "allergy_status": Database["public"]['Enums']["allergy_status"],"close_note"?: string | null,"closed_at"?: string | null,"closed_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"expires_on": string,"id"?: string,"initial_quantity": number,"name": string,"note"?: string | null,"quantity": number,"reason"?: Database["public"]['Enums']["leftover_reason"],"status"?: Database["public"]['Enums']["leftover_status"],"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "allergy_status"?: Database["public"]['Enums']["allergy_status"],"close_note"?: string | null,"closed_at"?: string | null,"closed_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"expires_on"?: string,"id"?: string,"initial_quantity"?: number,"name"?: string,"note"?: string | null,"quantity"?: number,"reason"?: Database["public"]['Enums']["leftover_reason"],"status"?: Database["public"]['Enums']["leftover_status"],"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "leftovers_closed_by_fkey"
      columns: ["closed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "leftovers_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "leftovers_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"meal_exceptions": {
                  Row: {
                    "created_at": string,"created_by": string | null,"end_date": string | null,"end_meal": Database["public"]['Enums']["meal_slot"] | null,"id": string,"kind": Database["public"]['Enums']["exception_kind"],"period": unknown,"request_id": string | null,"resident_id": string,"start_date": string,"start_meal": Database["public"]['Enums']["meal_slot"]
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"end_date"?: string | null,"end_meal"?: Database["public"]['Enums']["meal_slot"] | null,"id"?: string,"kind": Database["public"]['Enums']["exception_kind"],"period"?: never,"request_id"?: string | null,"resident_id": string,"start_date": string,"start_meal"?: Database["public"]['Enums']["meal_slot"]
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"end_date"?: string | null,"end_meal"?: Database["public"]['Enums']["meal_slot"] | null,"id"?: string,"kind"?: Database["public"]['Enums']["exception_kind"],"period"?: never,"request_id"?: string | null,"resident_id"?: string,"start_date"?: string,"start_meal"?: Database["public"]['Enums']["meal_slot"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "meal_exceptions_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "meal_exceptions_request_id_fkey"
      columns: ["request_id"]
isOneToOne: false
      referencedRelation: "requests"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "meal_exceptions_resident_id_fkey"
      columns: ["resident_id"]
isOneToOne: false
      referencedRelation: "residents"
      referencedColumns: ["id"]
    }
                  ]
                },"meal_records": {
                  Row: {
                    "allergens": (string)[],"allergy_note": string | null,"allergy_status": string | null,"card_note": string | null,"created_at": string,"floor": number | null,"id": string,"issue": string | null,"meal": string,"meal_date": string,"resident_id": string,"resident_name": string,"restrictions": (string)[],"room": number | null,"side_form": string | null,"soup_form": string | null,"staple_cooking": string | null,"staple_grams": number | null,"staple_portion": string | null,"status": string,"utensils": (string)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "allergens"?: (string)[],"allergy_note"?: string | null,"allergy_status"?: string | null,"card_note"?: string | null,"created_at"?: string,"floor"?: number | null,"id"?: string,"issue"?: string | null,"meal": string,"meal_date": string,"resident_id": string,"resident_name": string,"restrictions"?: (string)[],"room"?: number | null,"side_form"?: string | null,"soup_form"?: string | null,"staple_cooking"?: string | null,"staple_grams"?: number | null,"staple_portion"?: string | null,"status": string,"utensils"?: (string)[]
                  }
                  Update: {
                    "allergens"?: (string)[],"allergy_note"?: string | null,"allergy_status"?: string | null,"card_note"?: string | null,"created_at"?: string,"floor"?: number | null,"id"?: string,"issue"?: string | null,"meal"?: string,"meal_date"?: string,"resident_id"?: string,"resident_name"?: string,"restrictions"?: (string)[],"room"?: number | null,"side_form"?: string | null,"soup_form"?: string | null,"staple_cooking"?: string | null,"staple_grams"?: number | null,"staple_portion"?: string | null,"status"?: string,"utensils"?: (string)[]
                  }
                  Relationships: [
                    
                  ]
                },"meal_records_archive": {
                  Row: {
                    "allergens": (string)[],"allergy_note": string | null,"allergy_status": string | null,"archived_at": string,"card_note": string | null,"created_at": string,"floor": number | null,"id": string,"issue": string | null,"meal": string,"meal_date": string,"resident_id": string,"resident_name": string,"restrictions": (string)[],"room": number | null,"side_form": string | null,"soup_form": string | null,"staple_cooking": string | null,"staple_grams": number | null,"staple_portion": string | null,"status": string,"utensils": (string)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "allergens"?: (string)[],"allergy_note"?: string | null,"allergy_status"?: string | null,"archived_at"?: string,"card_note"?: string | null,"created_at": string,"floor"?: number | null,"id": string,"issue"?: string | null,"meal": string,"meal_date": string,"resident_id": string,"resident_name": string,"restrictions"?: (string)[],"room"?: number | null,"side_form"?: string | null,"soup_form"?: string | null,"staple_cooking"?: string | null,"staple_grams"?: number | null,"staple_portion"?: string | null,"status": string,"utensils"?: (string)[]
                  }
                  Update: {
                    "allergens"?: (string)[],"allergy_note"?: string | null,"allergy_status"?: string | null,"archived_at"?: string,"card_note"?: string | null,"created_at"?: string,"floor"?: number | null,"id"?: string,"issue"?: string | null,"meal"?: string,"meal_date"?: string,"resident_id"?: string,"resident_name"?: string,"restrictions"?: (string)[],"room"?: number | null,"side_form"?: string | null,"soup_form"?: string | null,"staple_cooking"?: string | null,"staple_grams"?: number | null,"staple_portion"?: string | null,"status"?: string,"utensils"?: (string)[]
                  }
                  Relationships: [
                    
                  ]
                },"meal_serve_times": {
                  Row: {
                    "created_at": string,"meal": Database["public"]['Enums']["meal_slot"],"serve_time": string,"settings_id": boolean,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"meal": Database["public"]['Enums']["meal_slot"],"serve_time": string,"settings_id"?: boolean,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"meal"?: Database["public"]['Enums']["meal_slot"],"serve_time"?: string,"settings_id"?: boolean,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "meal_serve_times_settings_id_fkey"
      columns: ["settings_id"]
isOneToOne: false
      referencedRelation: "app_settings"
      referencedColumns: ["id"]
    }
                  ]
                },"notification_reads": {
                  Row: {
                    "notification_id": string,"read_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "notification_id": string,"read_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "notification_id"?: string,"read_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notification_reads_notification_id_fkey"
      columns: ["notification_id"]
isOneToOne: false
      referencedRelation: "notifications"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notification_reads_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"kind": Database["public"]['Enums']["notification_kind"],"payload": NonNullable<Json>,"request_id": string | null,"resident_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"kind": Database["public"]['Enums']["notification_kind"],"payload"?: NonNullable<Json>,"request_id"?: string | null,"resident_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"kind"?: Database["public"]['Enums']["notification_kind"],"payload"?: NonNullable<Json>,"request_id"?: string | null,"resident_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_request_id_fkey"
      columns: ["request_id"]
isOneToOne: false
      referencedRelation: "requests"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_resident_id_fkey"
      columns: ["resident_id"]
isOneToOne: false
      referencedRelation: "residents"
      referencedColumns: ["id"]
    }
                  ]
                },"portion_sizes": {
                  Row: {
                    "card_label": string,"created_at": string,"id": string,"is_active": boolean,"name": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "card_label"?: string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"name": string,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "card_label"?: string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"name"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"display_name": string,"id": string,"is_active": boolean,"role": Database["public"]['Enums']["user_role"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"display_name": string,"id": string,"is_active"?: boolean,"role": Database["public"]['Enums']["user_role"],"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"display_name"?: string,"id"?: string,"is_active"?: boolean,"role"?: Database["public"]['Enums']["user_role"],"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"requests": {
                  Row: {
                    "auto_applied": boolean,"cancellation_fee_meals": number | null,"cancellation_fee_note": string | null,"cancellation_fee_status": Database["public"]['Enums']["cancellation_fee_status"] | null,"cancellation_fee_updated_at": string | null,"cancellation_fee_updated_by": string | null,"cancellation_fee_yen": number | null,"created_at": string,"created_by": string | null,"deadline_status": string,"end_date": string | null,"end_meal": Database["public"]['Enums']["meal_slot"] | null,"id": string,"kind": Database["public"]['Enums']["request_kind"],"memo": string | null,"payload": NonNullable<Json>,"requested_by_staff_id": string | null,"resident_id": string,"review_note": string | null,"reviewed_at": string | null,"reviewed_by": string | null,"start_date": string | null,"start_meal": Database["public"]['Enums']["meal_slot"] | null,"status": Database["public"]['Enums']["request_status"],"withdrawn_at": string | null,"withdrawn_reason": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "auto_applied"?: boolean,"cancellation_fee_meals"?: number | null,"cancellation_fee_note"?: string | null,"cancellation_fee_status"?: Database["public"]['Enums']["cancellation_fee_status"] | null,"cancellation_fee_updated_at"?: string | null,"cancellation_fee_updated_by"?: string | null,"cancellation_fee_yen"?: number | null,"created_at"?: string,"created_by"?: string | null,"deadline_status"?: string,"end_date"?: string | null,"end_meal"?: Database["public"]['Enums']["meal_slot"] | null,"id"?: string,"kind": Database["public"]['Enums']["request_kind"],"memo"?: string | null,"payload"?: NonNullable<Json>,"requested_by_staff_id"?: string | null,"resident_id": string,"review_note"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"start_date"?: string | null,"start_meal"?: Database["public"]['Enums']["meal_slot"] | null,"status"?: Database["public"]['Enums']["request_status"],"withdrawn_at"?: string | null,"withdrawn_reason"?: string | null
                  }
                  Update: {
                    "auto_applied"?: boolean,"cancellation_fee_meals"?: number | null,"cancellation_fee_note"?: string | null,"cancellation_fee_status"?: Database["public"]['Enums']["cancellation_fee_status"] | null,"cancellation_fee_updated_at"?: string | null,"cancellation_fee_updated_by"?: string | null,"cancellation_fee_yen"?: number | null,"created_at"?: string,"created_by"?: string | null,"deadline_status"?: string,"end_date"?: string | null,"end_meal"?: Database["public"]['Enums']["meal_slot"] | null,"id"?: string,"kind"?: Database["public"]['Enums']["request_kind"],"memo"?: string | null,"payload"?: NonNullable<Json>,"requested_by_staff_id"?: string | null,"resident_id"?: string,"review_note"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"start_date"?: string | null,"start_meal"?: Database["public"]['Enums']["meal_slot"] | null,"status"?: Database["public"]['Enums']["request_status"],"withdrawn_at"?: string | null,"withdrawn_reason"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "requests_cancellation_fee_updated_by_fkey"
      columns: ["cancellation_fee_updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "requests_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "requests_requested_by_staff_fkey"
      columns: ["requested_by_staff_id"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "requests_resident_id_fkey"
      columns: ["resident_id"]
isOneToOne: false
      referencedRelation: "residents"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "requests_reviewed_by_fkey"
      columns: ["reviewed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"residency_periods": {
                  Row: {
                    "created_at": string,"end_date": string | null,"end_meal": Database["public"]['Enums']["meal_slot"] | null,"end_time": string | null,"id": string,"period": unknown,"request_id": string | null,"resident_id": string,"start_date": string,"start_meal": Database["public"]['Enums']["meal_slot"],"start_time": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"end_date"?: string | null,"end_meal"?: Database["public"]['Enums']["meal_slot"] | null,"end_time"?: string | null,"id"?: string,"period"?: never,"request_id"?: string | null,"resident_id": string,"start_date": string,"start_meal"?: Database["public"]['Enums']["meal_slot"],"start_time": string
                  }
                  Update: {
                    "created_at"?: string,"end_date"?: string | null,"end_meal"?: Database["public"]['Enums']["meal_slot"] | null,"end_time"?: string | null,"id"?: string,"period"?: never,"request_id"?: string | null,"resident_id"?: string,"start_date"?: string,"start_meal"?: Database["public"]['Enums']["meal_slot"],"start_time"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "residency_periods_request_id_fkey"
      columns: ["request_id"]
isOneToOne: false
      referencedRelation: "requests"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "residency_periods_resident_id_fkey"
      columns: ["resident_id"]
isOneToOne: false
      referencedRelation: "residents"
      referencedColumns: ["id"]
    }
                  ]
                },"resident_allergens": {
                  Row: {
                    "allergen_id": string,"resident_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "allergen_id": string,"resident_id": string
                  }
                  Update: {
                    "allergen_id"?: string,"resident_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "resident_allergens_allergen_id_fkey"
      columns: ["allergen_id"]
isOneToOne: false
      referencedRelation: "allergens"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "resident_allergens_resident_id_fkey"
      columns: ["resident_id"]
isOneToOne: false
      referencedRelation: "residents"
      referencedColumns: ["id"]
    }
                  ]
                },"resident_allergy_history": {
                  Row: {
                    "after": NonNullable<Json>,"before": Json | null,"changed_at": string,"changed_by": string | null,"direction": string,"id": string,"request_id": string | null,"requested_by_staff_id": string | null,"resident_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "after": NonNullable<Json>,"before"?: Json | null,"changed_at"?: string,"changed_by"?: string | null,"direction": string,"id"?: string,"request_id"?: string | null,"requested_by_staff_id"?: string | null,"resident_id": string
                  }
                  Update: {
                    "after"?: NonNullable<Json>,"before"?: Json | null,"changed_at"?: string,"changed_by"?: string | null,"direction"?: string,"id"?: string,"request_id"?: string | null,"requested_by_staff_id"?: string | null,"resident_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "resident_allergy_history_changed_by_fkey"
      columns: ["changed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "resident_allergy_history_request_id_fkey"
      columns: ["request_id"]
isOneToOne: false
      referencedRelation: "requests"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "resident_allergy_history_requested_by_staff_id_fkey"
      columns: ["requested_by_staff_id"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "resident_allergy_history_resident_id_fkey"
      columns: ["resident_id"]
isOneToOne: false
      referencedRelation: "residents"
      referencedColumns: ["id"]
    }
                  ]
                },"residents": {
                  Row: {
                    "allergy_note": string | null,"allergy_status": Database["public"]['Enums']["allergy_status"],"birth_date": string | null,"created_at": string,"family_furigana": string | null,"family_name": string,"floor": number | null,"furigana": string | null,"given_furigana": string | null,"given_name": string,"id": string,"is_tasting": boolean,"name": string,"room": number | null,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "allergy_note"?: string | null,"allergy_status": Database["public"]['Enums']["allergy_status"],"birth_date"?: string | null,"created_at"?: string,"family_furigana"?: string | null,"family_name": string,"floor"?: number | null,"furigana"?: never,"given_furigana"?: string | null,"given_name": string,"id"?: string,"is_tasting"?: boolean,"name"?: never,"room"?: number | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "allergy_note"?: string | null,"allergy_status"?: Database["public"]['Enums']["allergy_status"],"birth_date"?: string | null,"created_at"?: string,"family_furigana"?: string | null,"family_name"?: string,"floor"?: number | null,"furigana"?: never,"given_furigana"?: string | null,"given_name"?: string,"id"?: string,"is_tasting"?: boolean,"name"?: never,"room"?: number | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "residents_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"restrictions": {
                  Row: {
                    "created_at": string,"id": string,"is_active": boolean,"name": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"name": string,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"name"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"side_forms": {
                  Row: {
                    "card_label": string,"color": string,"created_at": string,"id": string,"is_active": boolean,"is_none": boolean,"name": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "card_label": string,"color"?: string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"is_none"?: boolean,"name": string,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "card_label"?: string,"color"?: string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"is_none"?: boolean,"name"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"slack_settings": {
                  Row: {
                    "id": boolean,"updated_at": string,"updated_by": string | null,"webhook_url": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: boolean,"updated_at"?: string,"updated_by"?: string | null,"webhook_url": string
                  }
                  Update: {
                    "id"?: boolean,"updated_at"?: string,"updated_by"?: string | null,"webhook_url"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "slack_settings_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"snack_exceptions": {
                  Row: {
                    "created_at": string,"created_by": string | null,"end_date": string,"id": string,"period": unknown,"request_id": string | null,"resident_id": string,"start_date": string,"weekday_mask": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"end_date": string,"id"?: string,"period"?: never,"request_id"?: string | null,"resident_id": string,"start_date": string,"weekday_mask": number
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"end_date"?: string,"id"?: string,"period"?: never,"request_id"?: string | null,"resident_id"?: string,"start_date"?: string,"weekday_mask"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "snack_exceptions_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "snack_exceptions_request_id_fkey"
      columns: ["request_id"]
isOneToOne: false
      referencedRelation: "requests"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "snack_exceptions_resident_id_fkey"
      columns: ["resident_id"]
isOneToOne: false
      referencedRelation: "residents"
      referencedColumns: ["id"]
    }
                  ]
                },"snack_settings": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"request_id": string | null,"resident_id": string,"valid_from": string,"weekday_mask": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"request_id"?: string | null,"resident_id": string,"valid_from": string,"weekday_mask": number
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"request_id"?: string | null,"resident_id"?: string,"valid_from"?: string,"weekday_mask"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "snack_settings_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "snack_settings_request_id_fkey"
      columns: ["request_id"]
isOneToOne: false
      referencedRelation: "requests"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "snack_settings_resident_id_fkey"
      columns: ["resident_id"]
isOneToOne: false
      referencedRelation: "residents"
      referencedColumns: ["id"]
    }
                  ]
                },"soup_forms": {
                  Row: {
                    "card_label": string,"color": string,"created_at": string,"id": string,"is_active": boolean,"is_none": boolean,"name": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "card_label": string,"color"?: string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"is_none"?: boolean,"name": string,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "card_label"?: string,"color"?: string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"is_none"?: boolean,"name"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"staff": {
                  Row: {
                    "created_at": string,"id": string,"is_active": boolean,"name": string,"profile_id": string | null,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"name": string,"profile_id"?: string | null,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"name"?: string,"profile_id"?: string | null,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "staff_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"staple_portions": {
                  Row: {
                    "cooking_type_id": string,"created_at": string,"grams": number,"portion_size_id": string,"updated_at": string,"water_ml": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "cooking_type_id": string,"created_at"?: string,"grams": number,"portion_size_id": string,"updated_at"?: string,"water_ml"?: number | null
                  }
                  Update: {
                    "cooking_type_id"?: string,"created_at"?: string,"grams"?: number,"portion_size_id"?: string,"updated_at"?: string,"water_ml"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "staple_portions_cooking_type_id_fkey"
      columns: ["cooking_type_id"]
isOneToOne: false
      referencedRelation: "cooking_types"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "staple_portions_portion_size_id_fkey"
      columns: ["portion_size_id"]
isOneToOne: false
      referencedRelation: "portion_sizes"
      referencedColumns: ["id"]
    }
                  ]
                },"utensils": {
                  Row: {
                    "created_at": string,"id": string,"is_active": boolean,"name": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"name": string,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"name"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "approve_request":
{ Args: { "p_cancellation_fee_meals"?: number,"p_cancellation_fee_note"?: string,"p_cancellation_fee_status"?: Database["public"]['Enums']["cancellation_fee_status"],"p_cancellation_fee_yen"?: number,"p_request_id": string }; Returns: undefined
                           },
"create_account_profile":
{ Args: { "p_display_name": string,"p_role": Database["public"]['Enums']["user_role"],"p_user_id": string }; Returns: undefined
                           },
"current_user_role":
{ Args: Record<PropertyKey, never>; Returns: Database["public"]['Enums']["user_role"]
                           },
"discard_leftover":
{ Args: { "p_id": string,"p_note"?: string }; Returns: undefined
                           },
"get_slack_webhook_status":
{ Args: Record<PropertyKey, never>; Returns: {
              "configured": boolean,"last4": string,"updated_at": string
            }[]
                           },
"has_role":
{ Args: { "allowed": (Database["public"]['Enums']["user_role"])[] }; Returns: boolean
                           },
"is_active_user":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_setup_needed":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"latest_card_prints":
{ Args: Record<PropertyKey, never>; Returns: {
              "content": NonNullable<Json>,
"content_key": string,
"effective_from": string,
"id": string,
"printed_at": string,
"printed_by": string | null,
"resident_id": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "card_prints"
        isOneToOne: false
        isSetofReturn: true
      } },
"leftover_candidates":
{ Args: { "p_leftover_id": string }; Returns: {
              "eligibility": string,"resident_id": string
            }[]
                           },
"leftover_eligibility":
{ Args: { "p_leftover": string,"p_resident": string,"p_today"?: string }; Returns: string
                           },
"leftover_in_residence":
{ Args: { "p_resident": string,"p_today": string }; Returns: boolean
                           },
"list_accounts":
{ Args: Record<PropertyKey, never>; Returns: {
              "created_at": string,"display_name": string,"email": string,"id": string,"is_active": boolean,"last_sign_in_at": string,"role": Database["public"]['Enums']["user_role"]
            }[]
                           },
"mark_notifications_read":
{ Args: { "p_ids"?: (string)[] }; Returns: number
                           },
"meal_counts":
{ Args: { "p_date": string }; Returns: {
              "dimension": string,"key_id": string,"key2_id": string,"meal": Database["public"]['Enums']["meal_slot"],"quantity": number
            }[]
                           },
"meal_plan":
{ Args: { "p_from": string,"p_to": string }; Returns: {
              "cancelled": boolean,"diet_profile_id": string,"issue": string,"meal": Database["public"]['Enums']["meal_slot"],"plan_date": string,"resident_id": string,"side_form_id": string,"soup_form_id": string,"staple_cooking_type_id": string,"staple_portion_size_id": string
            }[]
                           },
"meal_slot_index":
{ Args: { "d": string,"m": Database["public"]['Enums']["meal_slot"] }; Returns: number
                           },
"notification_for_request":
{ Args: { "p_request_id": string }; Returns: {
              "kind": Database["public"]['Enums']["notification_kind"],"payload": Json,"resident_id": string
            }[]
                           },
"record_auth_event":
{ Args: { "p_event": string }; Returns: undefined
                           },
"record_card_prints":
{ Args: { "p_prints": Json }; Returns: number
                           },
"record_password_reset":
{ Args: { "p_user_id": string }; Returns: undefined
                           },
"register_leftover":
{ Args: { "p_allergy": Json,"p_expires_on": string,"p_name": string,"p_note"?: string,"p_quantity": number,"p_reason"?: Database["public"]['Enums']["leftover_reason"] }; Returns: string
                           },
"reject_request":
{ Args: { "p_note": string,"p_request_id": string }; Returns: undefined
                           },
"rice_requirements":
{ Args: { "p_date": string }; Returns: {
              "cooking_type_id": string,"grams": number,"meal": Database["public"]['Enums']["meal_slot"],"servings": number,"water_ml": number
            }[]
                           },
"save_staple_portions":
{ Args: { "p_entries": Json }; Returns: undefined
                           },
"set_account_active":
{ Args: { "p_active": boolean,"p_user_id": string }; Returns: undefined
                           },
"set_account_role":
{ Args: { "p_role": Database["public"]['Enums']["user_role"],"p_user_id": string }; Returns: undefined
                           },
"set_slack_webhook":
{ Args: { "p_url": string }; Returns: undefined
                           },
"setup_first_owner":
{ Args: { "p_display_name": string,"p_facility_name": string,"p_kitchen_name": string,"p_name": string,"p_user_id": string }; Returns: undefined
                           },
"snack_plan":
{ Args: { "p_from": string,"p_to": string }; Returns: {
              "plan_date": string,"resident_id": string,"snack": boolean
            }[]
                           },
"submit_new_resident":
{ Args: { "p_allergy": Json,"p_birth_date": string,"p_family_furigana": string,"p_family_name": string,"p_floor": number,"p_given_furigana": string,"p_given_name": string,"p_is_tasting"?: boolean,"p_memo"?: string,"p_profile": Json,"p_requested_by"?: string,"p_room": number,"p_start_date": string,"p_start_time": string }; Returns: string
                           },
"submit_request":
{ Args: { "p_end_date"?: string,"p_end_meal"?: Database["public"]['Enums']["meal_slot"],"p_kind": Database["public"]['Enums']["request_kind"],"p_memo"?: string,"p_payload"?: Json,"p_requested_by"?: string,"p_resident_id": string,"p_start_date"?: string,"p_start_meal"?: Database["public"]['Enums']["meal_slot"] }; Returns: string
                           },
"unread_notification_count":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"update_deadline_rules":
{ Args: { "p_days_first": number,"p_days_second": number,"p_hour": number }; Returns: undefined
                           },
"update_leftover":
{ Args: { "p_allergy": Json,"p_expires_on": string,"p_id": string,"p_name": string,"p_note"?: string,"p_quantity": number,"p_reason"?: Database["public"]['Enums']["leftover_reason"] }; Returns: undefined
                           },
"update_request_cancellation_fee":
{ Args: { "p_cancellation_fee_meals"?: number,"p_cancellation_fee_note"?: string,"p_cancellation_fee_status": Database["public"]['Enums']["cancellation_fee_status"],"p_cancellation_fee_yen"?: number,"p_request_id": string }; Returns: undefined
                           },
"update_serve_times":
{ Args: { "p_asa": string,"p_hiru": string,"p_yoru": string }; Returns: undefined
                           },
"use_leftover":
{ Args: { "p_id": string,"p_note"?: string,"p_quantity"?: number,"p_resident_id": string }; Returns: string
                           },
"withdraw_request":
{ Args: { "p_request_id": string }; Returns: undefined
                           }
          }
          Enums: {
            "allergy_status": "unconfirmed"|"none"|"present","cancellation_fee_status": "checking"|"none"|"incurred","exception_kind": "cancellation"|"diet_override","leftover_reason": "cancellation"|"vendor_allergen"|"other","leftover_status": "active"|"used_up"|"discarded","meal_slot": "asa"|"hiru"|"yoru","notification_kind": "request_received"|"admitted"|"discharged"|"allergy_changed","request_kind": "admission"|"discharge"|"diet_change"|"allergy_change"|"temporary_change"|"cancellation"|"resume"|"snack_change","request_status": "pending"|"approved"|"rejected"|"withdrawn","user_role": "owner"|"facility"|"kitchen"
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
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "allergy_status": ["unconfirmed", "none", "present"],"cancellation_fee_status": ["checking", "none", "incurred"],"exception_kind": ["cancellation", "diet_override"],"leftover_reason": ["cancellation", "vendor_allergen", "other"],"leftover_status": ["active", "used_up", "discarded"],"meal_slot": ["asa", "hiru", "yoru"],"notification_kind": ["request_received", "admitted", "discharged", "allergy_changed"],"request_kind": ["admission", "discharge", "diet_change", "allergy_change", "temporary_change", "cancellation", "resume", "snack_change"],"request_status": ["pending", "approved", "rejected", "withdrawn"],"user_role": ["owner", "facility", "kitchen"]
          }
        }
} as const
