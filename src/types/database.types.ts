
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
            "app_config": {
                  Row: {
                    "key": string,"updated_at": string,"value": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "key": string,"updated_at"?: string,"value": NonNullable<Json>
                  }
                  Update: {
                    "key"?: string,"updated_at"?: string,"value"?: NonNullable<Json>
                  }
                  Relationships: [
                    
                  ]
                },"apple_auth_tokens": {
                  Row: {
                    "client_id": string,"created_at": string,"refresh_token": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"created_at"?: string,"refresh_token": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "client_id"?: string,"created_at"?: string,"refresh_token"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"blocked_domains": {
                  Row: {
                    "created_at": string,"domain": string,"reason": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"domain": string,"reason": string
                  }
                  Update: {
                    "created_at"?: string,"domain"?: string,"reason"?: string
                  }
                  Relationships: [
                    
                  ]
                },"blocked_terms": {
                  Row: {
                    "match": string,"pattern": string | null,"term": string
                  }
                  ComputedFields: never
                  Insert: {
                    "match"?: string,"pattern"?: never,"term": string
                  }
                  Update: {
                    "match"?: string,"pattern"?: never,"term"?: string
                  }
                  Relationships: [
                    
                  ]
                },"bookmarks": {
                  Row: {
                    "created_at": string,"study_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"study_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"study_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "bookmarks_study_id_fkey"
      columns: ["study_id"]
isOneToOne: false
      referencedRelation: "studies"
      referencedColumns: ["id"]
    }
                  ]
                },"group_join_attempts": {
                  Row: {
                    "created_at": string,"group_id": string,"id": number,"succeeded": boolean,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"group_id": string,"id"?: never,"succeeded": boolean,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"group_id"?: string,"id"?: never,"succeeded"?: boolean,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_join_attempts_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"group_members": {
                  Row: {
                    "group_id": string,"joined_at": string,"muted": boolean,"notify_practice": boolean,"role": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "group_id": string,"joined_at"?: string,"muted"?: boolean,"notify_practice"?: boolean,"role"?: string,"user_id": string
                  }
                  Update: {
                    "group_id"?: string,"joined_at"?: string,"muted"?: boolean,"notify_practice"?: boolean,"role"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_members_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"group_post_removals": {
                  Row: {
                    "body": string,"post_id": string,"removed_at": string,"removed_by": string | null,"study_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"post_id": string,"removed_at": string,"removed_by"?: string | null,"study_id"?: string | null
                  }
                  Update: {
                    "body"?: string,"post_id"?: string,"removed_at"?: string,"removed_by"?: string | null,"study_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_post_removals_post_id_fkey"
      columns: ["post_id"]
isOneToOne: true
      referencedRelation: "group_posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "group_post_removals_study_id_fkey"
      columns: ["study_id"]
isOneToOne: false
      referencedRelation: "studies"
      referencedColumns: ["id"]
    }
                  ]
                },"group_posters": {
                  Row: {
                    "added_at": string,"group_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "added_at"?: string,"group_id": string,"user_id": string
                  }
                  Update: {
                    "added_at"?: string,"group_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_posters_group_id_user_id_fkey"
      columns: ["group_id","user_id"]
isOneToOne: true
      referencedRelation: "group_members"
      referencedColumns: ["group_id","user_id"]
    }
                  ]
                },"group_posts": {
                  Row: {
                    "author_id": string,"body": string,"created_at": string,"deleted_at": string | null,"edited_at": string | null,"group_id": string,"hidden_at": string | null,"hidden_by": string | null,"id": string,"kind": string,"parent_id": string | null,"practice_id": string | null,"removed_at": string | null,"removed_by": string | null,"study_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id": string,"body": string,"created_at"?: string,"deleted_at"?: string | null,"edited_at"?: string | null,"group_id": string,"hidden_at"?: string | null,"hidden_by"?: string | null,"id"?: string,"kind": string,"parent_id"?: string | null,"practice_id"?: string | null,"removed_at"?: string | null,"removed_by"?: string | null,"study_id"?: string | null
                  }
                  Update: {
                    "author_id"?: string,"body"?: string,"created_at"?: string,"deleted_at"?: string | null,"edited_at"?: string | null,"group_id"?: string,"hidden_at"?: string | null,"hidden_by"?: string | null,"id"?: string,"kind"?: string,"parent_id"?: string | null,"practice_id"?: string | null,"removed_at"?: string | null,"removed_by"?: string | null,"study_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_posts_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "group_posts_parent_id_fkey"
      columns: ["parent_id"]
isOneToOne: false
      referencedRelation: "group_posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "group_posts_practice_id_fkey"
      columns: ["practice_id"]
isOneToOne: false
      referencedRelation: "practice_reports"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "group_posts_study_id_fkey"
      columns: ["study_id"]
isOneToOne: false
      referencedRelation: "studies"
      referencedColumns: ["id"]
    }
                  ]
                },"group_reads": {
                  Row: {
                    "group_id": string,"read_at": string,"tab": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "group_id": string,"read_at": string,"tab": string,"user_id": string
                  }
                  Update: {
                    "group_id"?: string,"read_at"?: string,"tab"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_reads_group_id_user_id_fkey"
      columns: ["group_id","user_id"]
isOneToOne: false
      referencedRelation: "group_members"
      referencedColumns: ["group_id","user_id"]
    }
                  ]
                },"group_secrets": {
                  Row: {
                    "group_id": string,"password_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "group_id": string,"password_hash": string
                  }
                  Update: {
                    "group_id"?: string,"password_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_secrets_group_id_fkey"
      columns: ["group_id"]
isOneToOne: true
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"groups": {
                  Row: {
                    "created_at": string,"description": string,"everyone": boolean,"has_password": boolean,"id": string,"image_path": string | null,"member_count": number,"name": string,"owner_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description"?: string,"everyone"?: boolean,"has_password"?: boolean,"id"?: string,"image_path"?: string | null,"member_count"?: number,"name": string,"owner_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"description"?: string,"everyone"?: boolean,"has_password"?: boolean,"id"?: string,"image_path"?: string | null,"member_count"?: number,"name"?: string,"owner_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"journal_entries": {
                  Row: {
                    "body": string,"created_at": string,"id": string,"study_id": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"id"?: string,"study_id"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"id"?: string,"study_id"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "journal_entries_study_id_fkey"
      columns: ["study_id"]
isOneToOne: false
      referencedRelation: "studies"
      referencedColumns: ["id"]
    }
                  ]
                },"link_previews": {
                  Row: {
                    "clapper_video_url": string | null,"description": string | null,"facebook_video_id": string | null,"fetched_at": string,"image_url": string | null,"instagram_code": string | null,"kind": string,"site_name": string | null,"title": string | null,"url": string,"video_aspect": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "clapper_video_url"?: string | null,"description"?: string | null,"facebook_video_id"?: string | null,"fetched_at"?: string,"image_url"?: string | null,"instagram_code"?: string | null,"kind": string,"site_name"?: string | null,"title"?: string | null,"url": string,"video_aspect"?: number | null
                  }
                  Update: {
                    "clapper_video_url"?: string | null,"description"?: string | null,"facebook_video_id"?: string | null,"fetched_at"?: string,"image_url"?: string | null,"instagram_code"?: string | null,"kind"?: string,"site_name"?: string | null,"title"?: string | null,"url"?: string,"video_aspect"?: number | null
                  }
                  Relationships: [
                    
                  ]
                },"notification_prefs": {
                  Row: {
                    "daily_reminder_enabled": boolean,"daily_reminder_time": string,"group_messages": boolean,"group_practice": boolean,"group_prayer": boolean,"group_questions": boolean,"report_updates": boolean,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "daily_reminder_enabled"?: boolean,"daily_reminder_time"?: string,"group_messages"?: boolean,"group_practice"?: boolean,"group_prayer"?: boolean,"group_questions"?: boolean,"report_updates"?: boolean,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "daily_reminder_enabled"?: boolean,"daily_reminder_time"?: string,"group_messages"?: boolean,"group_practice"?: boolean,"group_prayer"?: boolean,"group_questions"?: boolean,"report_updates"?: boolean,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"practice_day_totals": {
                  Row: {
                    "day": string,"total": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "day": string,"total"?: number,"updated_at"?: string
                  }
                  Update: {
                    "day"?: string,"total"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"practice_reports": {
                  Row: {
                    "created_at": string,"id": string,"note": string,"practiced_on": string,"study_id": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"note": string,"practiced_on": string,"study_id"?: string | null,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"note"?: string,"practiced_on"?: string,"study_id"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "practice_reports_study_id_fkey"
      columns: ["study_id"]
isOneToOne: false
      referencedRelation: "studies"
      referencedColumns: ["id"]
    }
                  ]
                },"prayer_marks": {
                  Row: {
                    "created_at": string,"post_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"post_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"post_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "prayer_marks_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "group_posts"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "avatar_path": string | null,"closed_at": string | null,"created_at": string,"delete_after": string | null,"deletion_reminded_at": string | null,"display_name": string,"id": string,"is_moderator": boolean,"name_changed_at": string | null,"name_changes_early": number,"terms_accepted_at": string | null,"theme": string,"timezone": string,"timezone_changed_at": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_path"?: string | null,"closed_at"?: string | null,"created_at"?: string,"delete_after"?: string | null,"deletion_reminded_at"?: string | null,"display_name": string,"id": string,"is_moderator"?: boolean,"name_changed_at"?: string | null,"name_changes_early"?: number,"terms_accepted_at"?: string | null,"theme"?: string,"timezone"?: string,"timezone_changed_at"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "avatar_path"?: string | null,"closed_at"?: string | null,"created_at"?: string,"delete_after"?: string | null,"deletion_reminded_at"?: string | null,"display_name"?: string,"id"?: string,"is_moderator"?: boolean,"name_changed_at"?: string | null,"name_changes_early"?: number,"terms_accepted_at"?: string | null,"theme"?: string,"timezone"?: string,"timezone_changed_at"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"push_receipts_pending": {
                  Row: {
                    "created_at": string,"expo_token": string,"ticket_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expo_token": string,"ticket_id": string
                  }
                  Update: {
                    "created_at"?: string,"expo_token"?: string,"ticket_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"push_tokens": {
                  Row: {
                    "created_at": string,"expo_token": string,"id": string,"last_seen_at": string,"platform": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expo_token": string,"id"?: string,"last_seen_at"?: string,"platform": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"expo_token"?: string,"id"?: string,"last_seen_at"?: string,"platform"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"reports": {
                  Row: {
                    "created_at": string,"id": string,"outcome": string | null,"outcome_note": string | null,"reason": string,"reporter_id": string,"reporter_seen_at": string | null,"resolved_at": string | null,"resolved_by": string | null,"status": string,"target_id": string,"target_type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"outcome"?: string | null,"outcome_note"?: string | null,"reason": string,"reporter_id": string,"reporter_seen_at"?: string | null,"resolved_at"?: string | null,"resolved_by"?: string | null,"status"?: string,"target_id": string,"target_type": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"outcome"?: string | null,"outcome_note"?: string | null,"reason"?: string,"reporter_id"?: string,"reporter_seen_at"?: string | null,"resolved_at"?: string | null,"resolved_by"?: string | null,"status"?: string,"target_id"?: string,"target_type"?: string
                  }
                  Relationships: [
                    
                  ]
                },"studies": {
                  Row: {
                    "cover_path": string | null,"created_at": string,"express_url": string,"id": string,"is_published": boolean,"month_day": number | null,"scripture_ref": string | null,"source_row": number | null,"special_label": string | null,"study_date": string,"summary": string | null,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cover_path"?: string | null,"created_at"?: string,"express_url": string,"id"?: string,"is_published"?: boolean,"month_day"?: never,"scripture_ref"?: string | null,"source_row"?: number | null,"special_label"?: string | null,"study_date": string,"summary"?: string | null,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "cover_path"?: string | null,"created_at"?: string,"express_url"?: string,"id"?: string,"is_published"?: boolean,"month_day"?: never,"scripture_ref"?: string | null,"source_row"?: number | null,"special_label"?: string | null,"study_date"?: string,"summary"?: string | null,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"study_views": {
                  Row: {
                    "completed": boolean,"completed_at": string | null,"first_viewed_at": string,"last_viewed_at": string,"read_on": string,"study_id": string,"total_seconds": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "completed"?: boolean,"completed_at"?: string | null,"first_viewed_at"?: string,"last_viewed_at"?: string,"read_on": string,"study_id": string,"total_seconds"?: number,"user_id": string
                  }
                  Update: {
                    "completed"?: boolean,"completed_at"?: string | null,"first_viewed_at"?: string,"last_viewed_at"?: string,"read_on"?: string,"study_id"?: string,"total_seconds"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "study_views_study_id_fkey"
      columns: ["study_id"]
isOneToOne: false
      referencedRelation: "studies"
      referencedColumns: ["id"]
    }
                  ]
                },"user_blocks": {
                  Row: {
                    "blocked_id": string,"blocker_id": string,"created_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "blocked_id": string,"blocker_id": string,"created_at"?: string
                  }
                  Update: {
                    "blocked_id"?: string,"blocker_id"?: string,"created_at"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "accept_terms":
{ Args: { "p_display_name": string,"p_timezone": string }; Returns: undefined
                           },
"add_bookmark":
{ Args: { "p_study_id": string }; Returns: undefined
                           },
"can_edit_group_details":
{ Args: { "p_group_id": string }; Returns: boolean
                           },
"check_links":
{ Args: { "p_hosts": (string)[] }; Returns: {
              "host": string,"reason": string
            }[]
                           },
"close_account":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"content_rules":
{ Args: Record<PropertyKey, never>; Returns: {
              "match": string,"term": string
            }[]
                           },
"create_group":
{ Args: { "p_description"?: string,"p_name": string,"p_password"?: string }; Returns: string
                           },
"create_group_post":
{ Args: { "p_body": string,"p_group_id": string,"p_kind": string,"p_parent_id"?: string,"p_study_id"?: string }; Returns: string
                           },
"create_journal_entry":
{ Args: { "p_body": string,"p_study_id"?: string }; Returns: string
                           },
"delete_group":
{ Args: { "p_group_id": string }; Returns: undefined
                           },
"delete_group_post":
{ Args: { "p_post_id": string }; Returns: undefined
                           },
"delete_practice":
{ Args: { "p_practice_id": string }; Returns: number
                           },
"edit_group_post":
{ Args: { "p_body": string,"p_post_id": string }; Returns: undefined
                           },
"get_my_streak":
{ Args: Record<PropertyKey, never>; Returns: {
              "current": number,"longest": number,"today_completed": boolean
            }[]
                           },
"get_study":
{ Args: { "p_study_id": string }; Returns: {
              "cover_path": string,"express_url": string,"id": string,"reader_mode": string,"scripture_ref": string,"special_label": string,"study_date": string,"title": string
            }[]
                           },
"group_members":
{ Args: { "p_group_id": string }; Returns: {
              "avatar_path": string,"display_name": string,"joined_at": string,"role": string,"user_id": string
            }[]
                           },
"group_read_marks":
{ Args: { "p_group_id": string }; Returns: {
              "read_at": string,"tab": string
            }[]
                           },
"group_today":
{ Args: { "p_group_id": string }; Returns: {
              "completed_count": number,"completed_user_ids": (string)[],"member_count": number,"study_id": string,"title": string
            }[]
                           },
"group_unread_counts":
{ Args: Record<PropertyKey, never>; Returns: {
              "discussion": number,"group_id": string,"muted": boolean,"prayer": number,"questions": number
            }[]
                           },
"health":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"hide_post":
{ Args: { "p_post_id": string }; Returns: undefined
                           },
"home_specials":
{ Args: Record<PropertyKey, never>; Returns: {
              "closes_on": string,"cover_path": string,"id": string,"is_open": boolean,"opens_on": string,"scripture_ref": string,"special_label": string,"study_date": string,"summary": string,"title": string
            }[]
                           },
"home_studies":
{ Args: Record<PropertyKey, never>; Returns: {
              "cover_path": string,"express_url": string,"id": string,"relative_day": number,"scripture_ref": string,"study_date": string,"summary": string,"title": string
            }[]
                           },
"join_group":
{ Args: { "p_group_id": string,"p_password"?: string }; Returns: string
                           },
"journal_feed":
{ Args: { "p_before_created_at"?: string,"p_before_id"?: string,"p_id"?: string,"p_kind"?: string,"p_limit"?: number }; Returns: {
              "body": string,"created_at": string,"id": string,"kind": string,"shared_groups": Json,"special_label": string,"study_date": string,"study_id": string,"study_title": string,"updated_at": string
            }[]
                           },
"leave_group":
{ Args: { "p_group_id": string }; Returns: undefined
                           },
"list_journal_entries":
{ Args: { "p_before_created_at"?: string,"p_before_id"?: string,"p_entry_id"?: string,"p_limit"?: number }; Returns: {
              "body": string,"created_at": string,"id": string,"study_date": string,"study_id": string,"study_title": string,"updated_at": string
            }[]
                           },
"list_open_reports":
{ Args: Record<PropertyKey, never>; Returns: {
              "author_name": string,"created_at": string,"group_id": string,"group_name": string,"id": string,"reason": string,"reasons": (string)[],"report_count": number,"reporter_id": string,"target_id": string,"target_text": string,"target_type": string
            }[]
                           },
"mark_group_read":
{ Args: { "p_group_id": string,"p_tab": string }; Returns: undefined
                           },
"mark_reports_seen":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"my_blocked_people":
{ Args: Record<PropertyKey, never>; Returns: {
              "avatar_path": string,"blocked_at": string,"closed": boolean,"display_name": string,"person_id": string
            }[]
                           },
"my_library":
{ Args: Record<PropertyKey, never>; Returns: {
              "accessible": boolean,"bookmarked": boolean,"cover_path": string,"journal_count": number,"post_count": number,"special_label": string,"study_date": string,"study_id": string,"title": string
            }[]
                           },
"my_longest_streak_days":
{ Args: Record<PropertyKey, never>; Returns: {
              "can_open": boolean,"cover_path": string,"scripture_ref": string,"study_date": string,"study_id": string,"title": string
            }[]
                           },
"my_reports":
{ Args: Record<PropertyKey, never>; Returns: {
              "created_at": string,"group_name": string,"id": string,"is_new": boolean,"outcome": string,"outcome_note": string,"reason": string,"resolved_at": string,"status": string,"target_id": string,"target_state": string,"target_text": string,"target_type": string
            }[]
                           },
"my_streak_days":
{ Args: Record<PropertyKey, never>; Returns: {
              "can_open": boolean,"cover_path": string,"scripture_ref": string,"study_date": string,"study_id": string,"title": string
            }[]
                           },
"name_change_status":
{ Args: Record<PropertyKey, never>; Returns: {
              "allowed": boolean,"changes_left": number,"first_month": boolean,"next_change_at": string
            }[]
                           },
"practice_count":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"practice_post_studies":
{ Args: { "p_post_ids": (string)[] }; Returns: {
              "post_id": string,"special_label": string,"study_date": string,"study_id": string,"title": string
            }[]
                           },
"practice_status":
{ Args: Record<PropertyKey, never>; Returns: {
              "done_today": boolean,"practice_count": number,"today_study_id": string
            }[]
                           },
"practice_totals":
{ Args: Record<PropertyKey, never>; Returns: {
              "day": string,"is_today": boolean,"total": number
            }[]
                           },
"prayer_counts":
{ Args: { "p_post_ids": (string)[] }; Returns: {
              "post_id": string,"prayed_by_me": boolean,"prayed_count": number
            }[]
                           },
"record_practice":
{ Args: { "p_group_ids": (string)[],"p_note": string,"p_study_id": string }; Returns: {
              "practice_count": number,"practice_id": string
            }[]
                           },
"record_study_view":
{ Args: { "p_seconds": number,"p_study_id": string }; Returns: {
              "completed": boolean,"current_streak": number
            }[]
                           },
"register_push_token":
{ Args: { "p_platform": string,"p_token": string }; Returns: undefined
                           },
"remove_group_member":
{ Args: { "p_group_id": string,"p_user_id": string }; Returns: undefined
                           },
"report_content":
{ Args: { "p_reason": string,"p_target_id": string,"p_target_type": string }; Returns: string
                           },
"resolve_report":
{ Args: { "p_action": string,"p_report_id": string }; Returns: undefined
                           } |
{ Args: { "p_action": string,"p_note": string,"p_report_id": string }; Returns: number
                           },
"restore_account":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"set_group_admin":
{ Args: { "p_admin": boolean,"p_group_id": string,"p_user_id": string }; Returns: undefined
                           },
"set_group_image":
{ Args: { "p_group_id": string,"p_path": string }; Returns: string
                           },
"set_group_password":
{ Args: { "p_group_id": string,"p_password": string }; Returns: undefined
                           },
"set_my_timezone":
{ Args: { "p_tz": string }; Returns: undefined
                           },
"set_prayed":
{ Args: { "p_post_id": string,"p_prayed": boolean }; Returns: number
                           },
"transfer_group_ownership":
{ Args: { "p_group_id": string,"p_new_owner": string }; Returns: undefined
                           },
"update_group":
{ Args: { "p_description": string,"p_group_id": string,"p_name": string }; Returns: undefined
                           },
"update_journal_entry":
{ Args: { "p_body": string,"p_entry_id": string,"p_study_id": string }; Returns: undefined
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
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
