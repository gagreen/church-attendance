export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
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
      attendance: {
        Row: {
          class_id: string
          comment: string | null
          date: string
          id: string
          last_modified_at: string
          last_modified_by: string
          recorded_at: string
          recorded_by: string
          status: string
          student_id: string
        }
        Insert: {
          class_id: string
          comment?: string | null
          date: string
          id?: string
          last_modified_at?: string
          last_modified_by: string
          recorded_at?: string
          recorded_by: string
          status: string
          student_id: string
        }
        Update: {
          class_id?: string
          comment?: string | null
          date?: string
          id?: string
          last_modified_at?: string
          last_modified_by?: string
          recorded_at?: string
          recorded_by?: string
          status?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_last_modified_by_fkey"
            columns: ["last_modified_by"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      class_review_replies: {
        Row: {
          body: string
          created_at: string
          created_by: string
          id: string
          review_id: string
        }
        Insert: {
          body: string
          created_at?: string
          created_by: string
          id?: string
          review_id: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string
          id?: string
          review_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "class_review_replies_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "class_review_replies_review_id_fkey"
            columns: ["review_id"]
            isOneToOne: false
            referencedRelation: "class_weekly_reviews"
            referencedColumns: ["id"]
          },
        ]
      }
      class_weekly_reviews: {
        Row: {
          body: string
          class_id: string
          id: string
          last_modified_at: string
          last_modified_by: string
          recorded_at: string
          recorded_by: string
          week_start: string
        }
        Insert: {
          body?: string
          class_id: string
          id?: string
          last_modified_at?: string
          last_modified_by: string
          recorded_at?: string
          recorded_by: string
          week_start: string
        }
        Update: {
          body?: string
          class_id?: string
          id?: string
          last_modified_at?: string
          last_modified_by?: string
          recorded_at?: string
          recorded_by?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "class_weekly_reviews_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "class_weekly_reviews_last_modified_by_fkey"
            columns: ["last_modified_by"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "class_weekly_reviews_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      classes: {
        Row: {
          created_at: string
          department_id: string
          id: string
          is_active: boolean
          is_newcomer: boolean
          name: string
        }
        Insert: {
          created_at?: string
          department_id: string
          id?: string
          is_active?: boolean
          is_newcomer?: boolean
          name: string
        }
        Update: {
          created_at?: string
          department_id?: string
          id?: string
          is_active?: boolean
          is_newcomer?: boolean
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "classes_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      departments: {
        Row: {
          age_display: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          reminder_include_review: boolean
          show_late_button: boolean
          show_teacher_attendance: boolean
          sort_order: number
          teachers_can_view_all: boolean
          teachers_can_view_other_phones: boolean
          term_preset: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          age_display?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          reminder_include_review?: boolean
          show_late_button?: boolean
          show_teacher_attendance?: boolean
          sort_order?: number
          teachers_can_view_all?: boolean
          teachers_can_view_other_phones?: boolean
          term_preset?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          age_display?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          reminder_include_review?: boolean
          show_late_button?: boolean
          show_teacher_attendance?: boolean
          sort_order?: number
          teachers_can_view_all?: boolean
          teachers_can_view_other_phones?: boolean
          term_preset?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "departments_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_log: {
        Row: {
          dedupe_key: string
          sent_at: string
          teacher_id: string
        }
        Insert: {
          dedupe_key: string
          sent_at?: string
          teacher_id: string
        }
        Update: {
          dedupe_key?: string
          sent_at?: string
          teacher_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_log_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          p256dh: string
          teacher_id: string
        }
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          p256dh: string
          teacher_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          p256dh?: string
          teacher_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      student_contacts: {
        Row: {
          guardian_phone: string | null
          phone: string | null
          student_id: string
        }
        Insert: {
          guardian_phone?: string | null
          phone?: string | null
          student_id: string
        }
        Update: {
          guardian_phone?: string | null
          phone?: string | null
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_contacts_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: true
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      student_notes: {
        Row: {
          created_at: string
          created_by: string
          id: string
          note: string
          student_id: string
        }
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          note: string
          student_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          note?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_notes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_notes_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      students: {
        Row: {
          baptism: boolean | null
          birth_date: string | null
          catechumen: boolean | null
          class_id: string
          created_at: string
          enrolled_date: string
          grade: string | null
          grade_offset: number
          guardian_name: string | null
          guardian_relation: string | null
          id: string
          infant_baptism: boolean | null
          is_active: boolean
          name: string
          school: string | null
        }
        Insert: {
          baptism?: boolean | null
          birth_date?: string | null
          catechumen?: boolean | null
          class_id: string
          created_at?: string
          enrolled_date?: string
          grade?: string | null
          grade_offset?: number
          guardian_name?: string | null
          guardian_relation?: string | null
          id?: string
          infant_baptism?: boolean | null
          is_active?: boolean
          name: string
          school?: string | null
        }
        Update: {
          baptism?: boolean | null
          birth_date?: string | null
          catechumen?: boolean | null
          class_id?: string
          created_at?: string
          enrolled_date?: string
          grade?: string | null
          grade_offset?: number
          guardian_name?: string | null
          guardian_relation?: string | null
          id?: string
          infant_baptism?: boolean | null
          is_active?: boolean
          name?: string
          school?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "students_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
        ]
      }
      teacher_attendance: {
        Row: {
          comment: string | null
          date: string
          id: string
          last_modified_at: string
          last_modified_by: string
          member_id: string
          recorded_at: string
          recorded_by: string
          status: string
        }
        Insert: {
          comment?: string | null
          date: string
          id?: string
          last_modified_at?: string
          last_modified_by: string
          member_id: string
          recorded_at?: string
          recorded_by: string
          status: string
        }
        Update: {
          comment?: string | null
          date?: string
          id?: string
          last_modified_at?: string
          last_modified_by?: string
          member_id?: string
          recorded_at?: string
          recorded_by?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "teacher_attendance_last_modified_by_fkey"
            columns: ["last_modified_by"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teacher_attendance_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "teacher_departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teacher_attendance_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      teacher_classes: {
        Row: {
          class_id: string
          teacher_id: string
        }
        Insert: {
          class_id: string
          teacher_id: string
        }
        Update: {
          class_id?: string
          teacher_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "teacher_classes_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teacher_classes_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      teacher_departments: {
        Row: {
          created_at: string
          department_id: string
          email: string | null
          id: string
          is_active: boolean
          name: string
          role: string
          student_id: string | null
          teacher_id: string | null
        }
        Insert: {
          created_at?: string
          department_id: string
          email?: string | null
          id?: string
          is_active?: boolean
          name: string
          role: string
          student_id?: string | null
          teacher_id?: string | null
        }
        Update: {
          created_at?: string
          department_id?: string
          email?: string | null
          id?: string
          is_active?: boolean
          name?: string
          role?: string
          student_id?: string | null
          teacher_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "teacher_departments_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teacher_departments_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: true
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teacher_departments_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      teachers: {
        Row: {
          created_at: string
          email: string
          id: string
          is_active: boolean
          is_church_admin: boolean
          name: string
          tutorial_seen_at: string | null
        }
        Insert: {
          created_at?: string
          email: string
          id: string
          is_active?: boolean
          is_church_admin?: boolean
          name: string
          tutorial_seen_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          is_active?: boolean
          is_church_admin?: boolean
          name?: string
          tutorial_seen_at?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      add_department_member: {
        Args: {
          p_department_id: string
          p_email: string
          p_name: string
          p_role: string
        }
        Returns: string
      }
      add_newcomer: {
        Args: {
          p_allow_duplicate: boolean
          p_birth_date: string
          p_date: string
          p_department_id: string
          p_name: string
        }
        Returns: string
      }
      assign_unassigned_user: {
        Args: { p_department_id: string; p_role: string; p_user_id: string }
        Returns: undefined
      }
      attendance_trend: {
        Args: {
          p_department_id: string
          p_from: string
          p_to: string
          p_unit: string
        }
        Returns: {
          absent_count: number
          active_students: number
          bucket: string
          class_id: string
          class_name: string
          late_count: number
          present_count: number
          present_people: number
          present_rate: number
          recorded_count: number
          worship_count: number
        }[]
      }
      can_access_class: { Args: { target_class_id: string }; Returns: boolean }
      can_reset_password: { Args: { target: string }; Returns: boolean }
      can_view_class: { Args: { target_class_id: string }; Returns: boolean }
      can_view_contacts: { Args: { target_class_id: string }; Returns: boolean }
      class_month_stats: {
        Args: { p_department_id: string; p_month: string }
        Returns: {
          absent_count: number
          class_id: string
          class_name: string
          expected_slots: number
          late_count: number
          present_count: number
          present_rate: number
          recorded_count: number
          worship_count: number
        }[]
      }
      create_department: { Args: { p_name: string }; Returns: string }
      dept_role: { Args: { p_department_id: string }; Returns: string }
      is_church_admin: { Args: never; Returns: boolean }
      link_pending_member: {
        Args: { p_member_id: string; p_user_id: string }
        Returns: undefined
      }
      list_attendance_teachers: {
        Args: { p_department_id: string }
        Returns: {
          class_names: string[]
          id: string
          is_pending: boolean
          name: string
        }[]
      }
      list_teacher_names: {
        Args: { ids: string[] }
        Returns: {
          id: string
          name: string
        }[]
      }
      list_unassigned_users: {
        Args: never
        Returns: {
          created_at: string
          email: string
          id: string
          name: string
        }[]
      }
      mark_tutorial_seen: { Args: never; Returns: undefined }
      move_department: {
        Args: { p_department_id: string; p_direction: number }
        Returns: undefined
      }
      register_self: { Args: never; Returns: undefined }
      reorganize_classes: {
        Args: { p_department_id: string; p_groups: Json }
        Returns: undefined
      }
      save_push_subscription: {
        Args: { p_auth: string; p_endpoint: string; p_p256dh: string }
        Returns: undefined
      }
      student_month_stats: {
        Args: { p_class_id: string; p_department_id: string; p_month: string }
        Returns: {
          absent_count: number
          birth_date: string
          grade: string
          grade_offset: number
          late_count: number
          present_count: number
          present_rate: number
          recorded_count: number
          student_id: string
          student_name: string
          worship_count: number
        }[]
      }
      students_recorded_elsewhere: {
        Args: { p_date: string; p_student_ids: string[] }
        Returns: string[]
      }
      teacher_month_stats: {
        Args: { p_department_id: string; p_month: string }
        Returns: {
          absent_count: number
          late_count: number
          member_id: string
          present_count: number
          present_rate: number
          recorded_count: number
          worship_count: number
        }[]
      }
      update_department_member: {
        Args: { p_member_id: string; p_patch: Json }
        Returns: undefined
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const

