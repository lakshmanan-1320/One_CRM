-- ONE CRM PLATFORM - FULL POSTGRESQL BASELINE SCHEMA
-- Encoding: UTF-8 / ASCII-safe
\set ON_ERROR_STOP on
SET client_encoding = 'UTF8';
-- PostgreSQL 15+
-- Shared database/shared schema multi-tenancy.
-- Run as a migration/baseline, then test RLS with a non-owner application role.
BEGIN;
CREATE SCHEMA IF NOT EXISTS crm;
SET search_path TO crm, public;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at=now(); RETURN NEW; END $$;

CREATE OR REPLACE FUNCTION current_tenant_id() RETURNS uuid LANGUAGE sql STABLE AS $$
SELECT NULLIF(current_setting('app.tenant_id',true),'')::uuid $$;

CREATE OR REPLACE FUNCTION is_platform_context() RETURNS boolean LANGUAGE sql STABLE AS $$
SELECT COALESCE(current_setting('app.platform_context',true),'false')='true' $$;

CREATE TABLE plans (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name varchar(120) NOT NULL UNIQUE,
    code varchar(80) NOT NULL UNIQUE,
    description text,
    price numeric(18,2) NOT NULL DEFAULT 0 CHECK(price>=0),
    billing_cycle varchar(30) NOT NULL DEFAULT 'monthly',
    user_limit int,
    storage_limit_mb bigint,
    module_access jsonb NOT NULL DEFAULT '{}',
    limits jsonb NOT NULL DEFAULT '{}',
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tenants (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name varchar(200) NOT NULL,
    slug varchar(120) NOT NULL UNIQUE,
    industry_type varchar(100),
    status varchar(30) NOT NULL DEFAULT 'active',
    timezone varchar(80) NOT NULL DEFAULT 'Asia/Kolkata',
    currency varchar(10) NOT NULL DEFAULT 'INR',
    date_format varchar(40) NOT NULL DEFAULT 'DD/MM/YYYY',
    logo_object_key text,
    address jsonb NOT NULL DEFAULT '{}',
    settings jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE subscriptions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    plan_id uuid NOT NULL REFERENCES plans(id),
    status varchar(30) NOT NULL DEFAULT 'active',
    starts_at timestamptz NOT NULL,
    ends_at timestamptz,
    auto_renew boolean NOT NULL DEFAULT true,
    external_subscription_id varchar(200),
    metadata jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(tenant_id,id),
    CHECK(ends_at IS NULL OR ends_at>starts_at)
);

CREATE TABLE platform_users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name varchar(160) NOT NULL,
    email varchar(320) NOT NULL UNIQUE,
    mobile varchar(40),
    password_hash text NOT NULL,
    status varchar(30) NOT NULL DEFAULT 'active',
    two_factor_enabled boolean NOT NULL DEFAULT false,
    last_login_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE module_definitions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code varchar(100) NOT NULL UNIQUE,
    name varchar(150) NOT NULL,
    description text,
    module_type varchar(50) NOT NULL DEFAULT 'industry',
    active boolean NOT NULL DEFAULT true,
    configuration jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tenant_features (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    module_id uuid REFERENCES module_definitions(id),
    feature_code varchar(120) NOT NULL,
    enabled boolean NOT NULL DEFAULT false,
    configuration jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(tenant_id,feature_code)
);

CREATE TABLE tenant_settings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    setting_key varchar(160) NOT NULL,
    setting_value jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(tenant_id,setting_key)
);

CREATE TABLE permissions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code varchar(160) NOT NULL UNIQUE,
    module varchar(100) NOT NULL,
    action varchar(50) NOT NULL,
    description text,
    allowed_scopes jsonb NOT NULL DEFAULT '[]',
    is_system boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(module,action)
);

CREATE TABLE roles (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name varchar(120) NOT NULL,
    code varchar(100) NOT NULL,
    parent_role_id uuid,
    hierarchy_level int NOT NULL DEFAULT 0 CHECK(hierarchy_level>=0),
    is_system boolean NOT NULL DEFAULT false,
    is_client_admin boolean NOT NULL DEFAULT false,
    description text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(tenant_id,id),
    UNIQUE(tenant_id,code),
    FOREIGN KEY(tenant_id,parent_role_id) REFERENCES roles(tenant_id,id) ON DELETE SET NULL
);

CREATE TABLE users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    role_id uuid NOT NULL,
    reports_to_user_id uuid,
    name varchar(160) NOT NULL,
    email varchar(320) NOT NULL,
    mobile varchar(40),
    password_hash text,
    status varchar(30) NOT NULL DEFAULT 'invited',
    two_factor_enabled boolean NOT NULL DEFAULT false,
    email_verified_at timestamptz,
    mobile_verified_at timestamptz,
    last_login_at timestamptz,
    locked_until timestamptz,
    profile jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(tenant_id,id),
    UNIQUE(tenant_id,email),
    FOREIGN KEY(tenant_id,role_id) REFERENCES roles(tenant_id,id),
    FOREIGN KEY(tenant_id,reports_to_user_id) REFERENCES users(tenant_id,id) ON DELETE SET NULL
);

CREATE TABLE role_permissions (
    role_id uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    permission_id uuid NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
    scope varchar(30) NOT NULL DEFAULT 'own',
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY(role_id,permission_id)
);

CREATE TABLE hierarchy_templates (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name varchar(150) NOT NULL,
    structure jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(tenant_id,name)
);

CREATE TABLE user_sessions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE,
    user_id uuid REFERENCES users(id) ON DELETE CASCADE,
    platform_user_id uuid REFERENCES platform_users(id) ON DELETE CASCADE,
    refresh_token_hash text NOT NULL UNIQUE,
    ip_address inet,
    user_agent text,
    expires_at timestamptz NOT NULL,
    revoked_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK((user_id IS NOT NULL) <> (platform_user_id IS NOT NULL))
);

CREATE TABLE otp_verifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE,
    user_id uuid REFERENCES users(id) ON DELETE CASCADE,
    platform_user_id uuid REFERENCES platform_users(id) ON DELETE CASCADE,
    purpose varchar(60) NOT NULL,
    channel varchar(30) NOT NULL,
    destination varchar(320) NOT NULL,
    code_hash text NOT NULL,
    expires_at timestamptz NOT NULL,
    verified_at timestamptz,
    attempts int NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK((user_id IS NOT NULL) <> (platform_user_id IS NOT NULL))
);

CREATE TABLE user_invitations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    email varchar(320) NOT NULL,
    role_id uuid NOT NULL,
    invited_by uuid REFERENCES users(id),
    token_hash text NOT NULL UNIQUE,
    expires_at timestamptz NOT NULL,
    accepted_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(tenant_id,role_id) REFERENCES roles(tenant_id,id)
);

CREATE TABLE login_attempts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE,
    user_id uuid REFERENCES users(id) ON DELETE SET NULL,
    platform_user_id uuid REFERENCES platform_users(id) ON DELETE SET NULL,
    identifier varchar(320) NOT NULL,
    ip_address inet,
    success boolean NOT NULL,
    failure_reason text,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE industry_presets (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code varchar(100) NOT NULL UNIQUE,
    name varchar(150) NOT NULL,
    description text,
    default_modules jsonb NOT NULL DEFAULT '[]',
    default_fields jsonb NOT NULL DEFAULT '[]',
    default_pipelines jsonb NOT NULL DEFAULT '[]',
    default_settings jsonb NOT NULL DEFAULT '{}',
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE field_definitions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    module_code varchar(100) NOT NULL,
    entity_type varchar(100) NOT NULL,
    field_key varchar(120) NOT NULL,
    label varchar(160) NOT NULL,
    field_type varchar(40) NOT NULL,
    required boolean NOT NULL DEFAULT false,
    searchable boolean NOT NULL DEFAULT false,
    filterable boolean NOT NULL DEFAULT false,
    sortable boolean NOT NULL DEFAULT false,
    display_order int NOT NULL DEFAULT 0,
    default_value jsonb,
    validation_rules jsonb NOT NULL DEFAULT '{}',
    options jsonb NOT NULL DEFAULT '[]',
    visibility_rules jsonb NOT NULL DEFAULT '{}',
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(tenant_id,entity_type,field_key)
);

CREATE TABLE pipeline_definitions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    module_code varchar(100) NOT NULL DEFAULT 'sales',
    name varchar(150) NOT NULL,
    description text,
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(tenant_id,module_code,name),
    UNIQUE(tenant_id,id)
);

CREATE TABLE pipeline_stages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    pipeline_id uuid NOT NULL,
    name varchar(120) NOT NULL,
    stage_order int NOT NULL,
    probability numeric(5,2),
    is_won boolean NOT NULL DEFAULT false,
    is_lost boolean NOT NULL DEFAULT false,
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(tenant_id,pipeline_id,id),
    UNIQUE(pipeline_id,stage_order),
    FOREIGN KEY(tenant_id,pipeline_id) REFERENCES pipeline_definitions(tenant_id,id) ON DELETE CASCADE,
    UNIQUE(tenant_id,id)
);

CREATE TABLE workflow_definitions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name varchar(160) NOT NULL,
    entity_type varchar(100) NOT NULL,
    trigger_config jsonb NOT NULL DEFAULT '{}',
    condition_config jsonb NOT NULL DEFAULT '{}',
    status varchar(30) NOT NULL DEFAULT 'draft',
    created_by uuid REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(tenant_id,name),
    UNIQUE(tenant_id,id)
);

CREATE TABLE workflow_versions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    workflow_id uuid NOT NULL,
    version_number int NOT NULL,
    trigger_config jsonb NOT NULL DEFAULT '{}',
    condition_config jsonb NOT NULL DEFAULT '{}',
    created_by uuid REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(tenant_id,workflow_id,version_number),
    FOREIGN KEY(tenant_id,workflow_id) REFERENCES workflow_definitions(tenant_id,id) ON DELETE CASCADE
);

CREATE TABLE workflow_actions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    workflow_id uuid NOT NULL,
    workflow_version_id uuid,
    action_order int NOT NULL,
    action_type varchar(80) NOT NULL,
    action_config jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(tenant_id,workflow_id) REFERENCES workflow_definitions(tenant_id,id) ON DELETE CASCADE,
    FOREIGN KEY(tenant_id,workflow_version_id) REFERENCES workflow_versions(tenant_id,id) ON DELETE CASCADE
);

CREATE TABLE accounts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    owner_user_id uuid,
    company_name varchar(220) NOT NULL,
    industry varchar(120),
    email varchar(320),
    phone varchar(40),
    website text,
    address jsonb NOT NULL DEFAULT '{}',
    status varchar(30) NOT NULL DEFAULT 'active',
    custom_fields jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(tenant_id,id),
    FOREIGN KEY(tenant_id,owner_user_id) REFERENCES users(tenant_id,id) ON DELETE SET NULL
);

CREATE TABLE contacts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    owner_user_id uuid,
    account_id uuid,
    name varchar(240) NOT NULL,
    email varchar(320),
    phone varchar(40),
    mobile varchar(40),
    status varchar(30) NOT NULL DEFAULT 'active',
    custom_fields jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(tenant_id,id),
    FOREIGN KEY(tenant_id,owner_user_id) REFERENCES users(tenant_id,id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id,account_id) REFERENCES accounts(tenant_id,id) ON DELETE SET NULL
);

CREATE TABLE account_contacts (
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    account_id uuid NOT NULL,
    contact_id uuid NOT NULL,
    relationship_type varchar(80),
    is_primary boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY(account_id,contact_id),
    FOREIGN KEY(tenant_id,account_id) REFERENCES accounts(tenant_id,id) ON DELETE CASCADE,
    FOREIGN KEY(tenant_id,contact_id) REFERENCES contacts(tenant_id,id) ON DELETE CASCADE
);

CREATE TABLE lead_sources (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    source_code varchar(100) NOT NULL,
    name varchar(150) NOT NULL,
    source_type varchar(60) NOT NULL,
    active boolean NOT NULL DEFAULT true,
    configuration jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(tenant_id,source_code),
    UNIQUE(tenant_id,id)
);

CREATE TABLE leads (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    contact_id uuid,
    account_id uuid,
    owner_user_id uuid,
    source_id uuid,
    name varchar(240) NOT NULL,
    email varchar(320),
    phone varchar(40),
    source varchar(120),
    status varchar(80) NOT NULL DEFAULT 'new',
    score numeric(8,2),
    captured_at timestamptz,
    converted_at timestamptz,
    custom_fields jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(tenant_id,id),
    FOREIGN KEY(tenant_id,contact_id) REFERENCES contacts(tenant_id,id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id,account_id) REFERENCES accounts(tenant_id,id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id,owner_user_id) REFERENCES users(tenant_id,id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id,source_id) REFERENCES lead_sources(tenant_id,id) ON DELETE SET NULL
);

CREATE TABLE lead_conversions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    lead_id uuid NOT NULL,
    contact_id uuid,
    account_id uuid,
    opportunity_id uuid,
    deal_id uuid,
    converted_by uuid,
    converted_at timestamptz NOT NULL DEFAULT now(),
    mapping_snapshot jsonb NOT NULL DEFAULT '{}',
    FOREIGN KEY(tenant_id,lead_id) REFERENCES leads(tenant_id,id) ON DELETE CASCADE,
    FOREIGN KEY(tenant_id,contact_id) REFERENCES contacts(tenant_id,id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id,account_id) REFERENCES accounts(tenant_id,id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id,converted_by) REFERENCES users(tenant_id,id) ON DELETE SET NULL
);

CREATE TABLE activities (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    owner_user_id uuid,
    entity_type varchar(100) NOT NULL,
    entity_id uuid NOT NULL,
    activity_type varchar(80) NOT NULL,
    subject varchar(240),
    description text,
    activity_at timestamptz NOT NULL DEFAULT now(),
    metadata jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(tenant_id,owner_user_id) REFERENCES users(tenant_id,id) ON DELETE SET NULL
);

CREATE TABLE tasks (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    assigned_to uuid,
    created_by uuid,
    entity_type varchar(100),
    entity_id uuid,
    title varchar(240) NOT NULL,
    description text,
    status varchar(50) NOT NULL DEFAULT 'open',
    priority varchar(30) NOT NULL DEFAULT 'medium',
    due_at timestamptz,
    completed_at timestamptz,
    metadata jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(tenant_id,assigned_to) REFERENCES users(tenant_id,id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id,created_by) REFERENCES users(tenant_id,id) ON DELETE SET NULL
);

CREATE TABLE follow_ups (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    owner_user_id uuid,
    entity_type varchar(100) NOT NULL,
    entity_id uuid NOT NULL,
    scheduled_at timestamptz NOT NULL,
    status varchar(50) NOT NULL DEFAULT 'scheduled',
    notes text,
    completed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(tenant_id,owner_user_id) REFERENCES users(tenant_id,id) ON DELETE SET NULL
);

CREATE TABLE notes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    created_by uuid,
    entity_type varchar(100) NOT NULL,
    entity_id uuid NOT NULL,
    body text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(tenant_id,created_by) REFERENCES users(tenant_id,id) ON DELETE SET NULL
);

CREATE TABLE documents (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    uploaded_by uuid,
    entity_type varchar(100),
    entity_id uuid,
    original_name varchar(300) NOT NULL,
    object_key text NOT NULL,
    bucket_name varchar(200),
    mime_type varchar(150),
    size_bytes bigint,
    checksum varchar(128),
    metadata jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(tenant_id,uploaded_by) REFERENCES users(tenant_id,id) ON DELETE SET NULL
);

CREATE TABLE tags (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name varchar(100) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(tenant_id,name),
    UNIQUE(tenant_id,id)
);

CREATE TABLE contact_tags (
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    contact_id uuid NOT NULL,
    tag_id uuid NOT NULL,
    PRIMARY KEY(contact_id,tag_id),
    FOREIGN KEY(tenant_id,contact_id) REFERENCES contacts(tenant_id,id) ON DELETE CASCADE,
    FOREIGN KEY(tenant_id,tag_id) REFERENCES tags(tenant_id,id) ON DELETE CASCADE
);

CREATE TABLE lead_tags (
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    lead_id uuid NOT NULL,
    tag_id uuid NOT NULL,
    PRIMARY KEY(lead_id,tag_id),
    FOREIGN KEY(tenant_id,lead_id) REFERENCES leads(tenant_id,id) ON DELETE CASCADE,
    FOREIGN KEY(tenant_id,tag_id) REFERENCES tags(tenant_id,id) ON DELETE CASCADE
);

CREATE TABLE calls (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id uuid,
    contact_id uuid,
    lead_id uuid,
    entity_type varchar(100),
    entity_id uuid,
    direction varchar(30) NOT NULL,
    duration_seconds int,
    outcome varchar(120),
    notes text,
    follow_up_at timestamptz,
    started_at timestamptz,
    ended_at timestamptz,
    recording_object_key text,
    metadata jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(tenant_id,user_id) REFERENCES users(tenant_id,id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id,contact_id) REFERENCES contacts(tenant_id,id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id,lead_id) REFERENCES leads(tenant_id,id) ON DELETE SET NULL
);

CREATE TABLE meetings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    created_by uuid,
    title varchar(240) NOT NULL,
    description text,
    start_at timestamptz NOT NULL,
    end_at timestamptz NOT NULL,
    location text,
    video_url text,
    status varchar(50) NOT NULL DEFAULT 'scheduled',
    notes text,
    metadata jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK(end_at>start_at),
    FOREIGN KEY(tenant_id,created_by) REFERENCES users(tenant_id,id) ON DELETE SET NULL,
    UNIQUE(tenant_id,id)
);

CREATE TABLE meeting_attendees (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    meeting_id uuid NOT NULL,
    user_id uuid,
    contact_id uuid,
    response_status varchar(40) NOT NULL DEFAULT 'pending',
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK(user_id IS NOT NULL OR contact_id IS NOT NULL),
    FOREIGN KEY(tenant_id,meeting_id) REFERENCES meetings(tenant_id,id) ON DELETE CASCADE,
    FOREIGN KEY(tenant_id,user_id) REFERENCES users(tenant_id,id) ON DELETE CASCADE,
    FOREIGN KEY(tenant_id,contact_id) REFERENCES contacts(tenant_id,id) ON DELETE CASCADE
);

CREATE TABLE ticket_categories (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name varchar(150) NOT NULL,
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(tenant_id,name),
    UNIQUE(tenant_id,id)
);

CREATE TABLE tickets (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    contact_id uuid,
    category_id uuid,
    assigned_to uuid,
    ticket_number varchar(80) NOT NULL,
    source_channel varchar(50) NOT NULL DEFAULT 'crm',
    external_thread_id varchar(240),
    subject varchar(300) NOT NULL,
    status varchar(40) NOT NULL DEFAULT 'open',
    priority varchar(30) NOT NULL DEFAULT 'medium',
    description text,
    resolved_at timestamptz,
    closed_at timestamptz,
    metadata jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(tenant_id,ticket_number),
    FOREIGN KEY(tenant_id,contact_id) REFERENCES contacts(tenant_id,id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id,category_id) REFERENCES ticket_categories(tenant_id,id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id,assigned_to) REFERENCES users(tenant_id,id) ON DELETE SET NULL
);

CREATE TABLE ticket_messages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    ticket_id uuid NOT NULL,
    sender_user_id uuid,
    direction varchar(30) NOT NULL,
    channel varchar(50) NOT NULL,
    sender varchar(320),
    body text,
    external_message_id varchar(300),
    sent_at timestamptz NOT NULL DEFAULT now(),
    metadata jsonb NOT NULL DEFAULT '{}',
    FOREIGN KEY(tenant_id,ticket_id) REFERENCES tickets(tenant_id,id) ON DELETE CASCADE,
    FOREIGN KEY(tenant_id,sender_user_id) REFERENCES users(tenant_id,id) ON DELETE SET NULL
);

CREATE TABLE ticket_attachments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    ticket_message_id uuid NOT NULL,
    object_key text NOT NULL,
    original_name varchar(300),
    mime_type varchar(150),
    size_bytes bigint,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(tenant_id,ticket_message_id) REFERENCES ticket_messages(tenant_id,id) ON DELETE CASCADE
);

CREATE TABLE emails (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id uuid,
    contact_id uuid,
    lead_id uuid,
    direction varchar(30) NOT NULL,
    from_address varchar(320),
    to_addresses jsonb NOT NULL DEFAULT '[]',
    cc_addresses jsonb NOT NULL DEFAULT '[]',
    subject varchar(500),
    body text,
    external_message_id varchar(300),
    sent_at timestamptz,
    metadata jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(tenant_id,user_id) REFERENCES users(tenant_id,id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id,contact_id) REFERENCES contacts(tenant_id,id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id,lead_id) REFERENCES leads(tenant_id,id) ON DELETE SET NULL
);

CREATE TABLE messages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id uuid,
    contact_id uuid,
    lead_id uuid,
    channel varchar(50) NOT NULL,
    direction varchar(30) NOT NULL,
    sender varchar(320),
    recipient varchar(320),
    body text,
    external_message_id varchar(300),
    sent_at timestamptz NOT NULL DEFAULT now(),
    metadata jsonb NOT NULL DEFAULT '{}',
    FOREIGN KEY(tenant_id,user_id) REFERENCES users(tenant_id,id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id,contact_id) REFERENCES contacts(tenant_id,id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id,lead_id) REFERENCES leads(tenant_id,id) ON DELETE SET NULL
);

CREATE TABLE source_connections (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    source_id uuid NOT NULL,
    provider varchar(120) NOT NULL,
    credentials_ref text,
    configuration jsonb NOT NULL DEFAULT '{}',
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(tenant_id,source_id) REFERENCES lead_sources(tenant_id,id) ON DELETE CASCADE
);

CREATE TABLE source_mappings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    source_id uuid NOT NULL,
    field_mapping jsonb NOT NULL DEFAULT '{}',
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(tenant_id,source_id) REFERENCES lead_sources(tenant_id,id) ON DELETE CASCADE
);

CREATE TABLE lead_ingestion_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    source_id uuid,
    external_record_id varchar(300),
    payload jsonb NOT NULL DEFAULT '{}',
    status varchar(50) NOT NULL,
    error_message text,
    processed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(tenant_id,source_id) REFERENCES lead_sources(tenant_id,id) ON DELETE SET NULL
);

CREATE TABLE integrations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    provider varchar(120) NOT NULL,
    integration_type varchar(80) NOT NULL,
    credentials_ref text,
    configuration jsonb NOT NULL DEFAULT '{}',
    status varchar(40) NOT NULL DEFAULT 'inactive',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(tenant_id,provider,integration_type)
);

CREATE TABLE opportunities (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    contact_id uuid,
    account_id uuid,
    owner_user_id uuid,
    pipeline_id uuid,
    stage_id uuid,
    name varchar(240) NOT NULL,
    value numeric(18,2) NOT NULL DEFAULT 0,
    probability numeric(5,2),
    expected_close_date date,
    status varchar(30) NOT NULL DEFAULT 'open',
    custom_fields jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(tenant_id,id),
    FOREIGN KEY(tenant_id,contact_id) REFERENCES contacts(tenant_id,id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id,account_id) REFERENCES accounts(tenant_id,id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id,owner_user_id) REFERENCES users(tenant_id,id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id,pipeline_id) REFERENCES pipeline_definitions(tenant_id,id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id,stage_id) REFERENCES pipeline_stages(tenant_id,id) ON DELETE SET NULL
);

CREATE TABLE deals (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    opportunity_id uuid,
    account_id uuid,
    contact_id uuid,
    owner_user_id uuid,
    pipeline_id uuid,
    stage_id uuid,
    name varchar(240) NOT NULL,
    amount numeric(18,2) NOT NULL DEFAULT 0,
    probability numeric(5,2),
    expected_close_date date,
    status varchar(30) NOT NULL DEFAULT 'open',
    won_lost_reason varchar(300),
    closed_at timestamptz,
    custom_fields jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(tenant_id,id),
    FOREIGN KEY(tenant_id,opportunity_id) REFERENCES opportunities(tenant_id,id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id,account_id) REFERENCES accounts(tenant_id,id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id,contact_id) REFERENCES contacts(tenant_id,id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id,owner_user_id) REFERENCES users(tenant_id,id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id,pipeline_id) REFERENCES pipeline_definitions(tenant_id,id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id,stage_id) REFERENCES pipeline_stages(tenant_id,id) ON DELETE SET NULL
);

CREATE TABLE quotations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    opportunity_id uuid,
    deal_id uuid,
    quotation_number varchar(100) NOT NULL,
    amount numeric(18,2) NOT NULL DEFAULT 0,
    status varchar(50) NOT NULL DEFAULT 'draft',
    valid_until date,
    data jsonb NOT NULL DEFAULT '{}',
    created_by uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(tenant_id,quotation_number),
    FOREIGN KEY(tenant_id,opportunity_id) REFERENCES opportunities(tenant_id,id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id,deal_id) REFERENCES deals(tenant_id,id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id,created_by) REFERENCES users(tenant_id,id) ON DELETE SET NULL
);

CREATE TABLE proposals (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    opportunity_id uuid,
    deal_id uuid,
    title varchar(240) NOT NULL,
    status varchar(50) NOT NULL DEFAULT 'draft',
    content jsonb NOT NULL DEFAULT '{}',
    created_by uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(tenant_id,opportunity_id) REFERENCES opportunities(tenant_id,id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id,deal_id) REFERENCES deals(tenant_id,id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id,created_by) REFERENCES users(tenant_id,id) ON DELETE SET NULL
);

CREATE TABLE forecasts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    owner_user_id uuid,
    period_start date NOT NULL,
    period_end date NOT NULL,
    target numeric(18,2) NOT NULL DEFAULT 0,
    forecast numeric(18,2) NOT NULL DEFAULT 0,
    actual numeric(18,2) NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK(period_end>=period_start),
    FOREIGN KEY(tenant_id,owner_user_id) REFERENCES users(tenant_id,id) ON DELETE SET NULL
);

CREATE TABLE deal_outcomes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    deal_id uuid NOT NULL,
    outcome varchar(40) NOT NULL,
    reason varchar(300),
    notes text,
    created_by uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(tenant_id,deal_id) REFERENCES deals(tenant_id,id) ON DELETE CASCADE,
    FOREIGN KEY(tenant_id,created_by) REFERENCES users(tenant_id,id) ON DELETE SET NULL
);

CREATE TABLE invoices (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    subscription_id uuid,
    invoice_number varchar(100) NOT NULL,
    amount numeric(18,2) NOT NULL DEFAULT 0,
    tax numeric(18,2) NOT NULL DEFAULT 0,
    total numeric(18,2) NOT NULL DEFAULT 0,
    status varchar(40) NOT NULL DEFAULT 'draft',
    issued_at timestamptz,
    due_at timestamptz,
    paid_at timestamptz,
    pdf_object_key text,
    metadata jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(tenant_id,invoice_number),
    FOREIGN KEY(tenant_id,subscription_id) REFERENCES subscriptions(tenant_id,id) ON DELETE SET NULL,
    UNIQUE(tenant_id,id)
);

CREATE TABLE payments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    invoice_id uuid,
    gateway varchar(80),
    transaction_id varchar(240),
    amount numeric(18,2) NOT NULL DEFAULT 0,
    status varchar(50) NOT NULL DEFAULT 'pending',
    paid_at timestamptz,
    metadata jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(tenant_id,transaction_id),
    FOREIGN KEY(tenant_id,invoice_id) REFERENCES invoices(tenant_id,id) ON DELETE SET NULL,
    UNIQUE(tenant_id,id)
);

CREATE TABLE payment_transactions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    payment_id uuid NOT NULL,
    transaction_type varchar(50) NOT NULL,
    gateway_reference varchar(240),
    amount numeric(18,2) NOT NULL DEFAULT 0,
    status varchar(50) NOT NULL,
    metadata jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(tenant_id,payment_id) REFERENCES payments(tenant_id,id) ON DELETE CASCADE
);

CREATE TABLE notification_templates (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE,
    code varchar(120) NOT NULL,
    channel varchar(50) NOT NULL,
    subject varchar(500),
    body text NOT NULL,
    variables jsonb NOT NULL DEFAULT '[]',
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(tenant_id,code,channel)
);

CREATE TABLE notifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id uuid NOT NULL,
    type varchar(100) NOT NULL,
    title varchar(300) NOT NULL,
    message text NOT NULL,
    entity_type varchar(100),
    entity_id uuid,
    read_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(tenant_id,user_id) REFERENCES users(tenant_id,id) ON DELETE CASCADE
);

CREATE TABLE notification_preferences (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id uuid NOT NULL,
    event_code varchar(120) NOT NULL,
    channel varchar(50) NOT NULL,
    enabled boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(tenant_id,user_id,event_code,channel),
    FOREIGN KEY(tenant_id,user_id) REFERENCES users(tenant_id,id) ON DELETE CASCADE
);

CREATE TABLE courses (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name varchar(200) NOT NULL,
    code varchar(100),
    description text,
    custom_fields jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(tenant_id,code),
    UNIQUE(tenant_id,id)
);

CREATE TABLE counseling_sessions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    lead_id uuid,
    counselor_user_id uuid,
    scheduled_at timestamptz NOT NULL,
    outcome varchar(200),
    notes text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(tenant_id,lead_id) REFERENCES leads(tenant_id,id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id,counselor_user_id) REFERENCES users(tenant_id,id) ON DELETE SET NULL
);

CREATE TABLE batches (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    course_id uuid NOT NULL,
    name varchar(180) NOT NULL,
    start_date date,
    end_date date,
    status varchar(50) NOT NULL DEFAULT 'active',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(tenant_id,course_id) REFERENCES courses(tenant_id,id) ON DELETE CASCADE
);

CREATE TABLE applications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    lead_id uuid,
    course_id uuid,
    application_number varchar(100) NOT NULL,
    status varchar(60) NOT NULL DEFAULT 'submitted',
    custom_fields jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(tenant_id,application_number),
    FOREIGN KEY(tenant_id,lead_id) REFERENCES leads(tenant_id,id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id,course_id) REFERENCES courses(tenant_id,id) ON DELETE SET NULL,
    UNIQUE(tenant_id,id)
);

CREATE TABLE admissions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    application_id uuid NOT NULL,
    batch_id uuid,
    admission_number varchar(100) NOT NULL,
    status varchar(60) NOT NULL DEFAULT 'active',
    admitted_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(tenant_id,admission_number),
    FOREIGN KEY(tenant_id,application_id) REFERENCES applications(tenant_id,id) ON DELETE CASCADE,
    FOREIGN KEY(tenant_id,batch_id) REFERENCES batches(tenant_id,id) ON DELETE SET NULL,
    UNIQUE(tenant_id,id)
);

CREATE TABLE document_verifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    application_id uuid NOT NULL,
    document_type varchar(120) NOT NULL,
    document_id uuid,
    status varchar(50) NOT NULL DEFAULT 'pending',
    verified_by uuid,
    verified_at timestamptz,
    notes text,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(tenant_id,application_id) REFERENCES applications(tenant_id,id) ON DELETE CASCADE,
    FOREIGN KEY(tenant_id,document_id) REFERENCES documents(tenant_id,id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id,verified_by) REFERENCES users(tenant_id,id) ON DELETE SET NULL
);

CREATE TABLE fee_structures (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    course_id uuid,
    name varchar(160) NOT NULL,
    total_amount numeric(18,2) NOT NULL DEFAULT 0,
    metadata jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(tenant_id,course_id) REFERENCES courses(tenant_id,id) ON DELETE SET NULL
);

CREATE TABLE fee_installments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    admission_id uuid NOT NULL,
    fee_structure_id uuid,
    installment_number int NOT NULL CHECK(installment_number>0),
    due_date date NOT NULL,
    amount numeric(18,2) NOT NULL DEFAULT 0,
    paid_amount numeric(18,2) NOT NULL DEFAULT 0,
    status varchar(50) NOT NULL DEFAULT 'pending',
    paid_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(tenant_id,admission_id) REFERENCES admissions(tenant_id,id) ON DELETE CASCADE,
    FOREIGN KEY(tenant_id,fee_structure_id) REFERENCES fee_structures(tenant_id,id) ON DELETE SET NULL,
    UNIQUE(admission_id,installment_number)
);

CREATE TABLE customer_profiles (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    contact_id uuid NOT NULL,
    customer_number varchar(100) NOT NULL,
    customer_type varchar(80),
    risk_metadata jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(tenant_id,customer_number),
    FOREIGN KEY(tenant_id,contact_id) REFERENCES contacts(tenant_id,id) ON DELETE CASCADE,
    UNIQUE(tenant_id,id)
);

CREATE TABLE onboarding_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    contact_id uuid,
    status varchar(60) NOT NULL DEFAULT 'pending',
    request_data jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(tenant_id,contact_id) REFERENCES contacts(tenant_id,id) ON DELETE SET NULL
);

CREATE TABLE kyc_records (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    customer_profile_id uuid NOT NULL,
    kyc_type varchar(80) NOT NULL,
    status varchar(50) NOT NULL DEFAULT 'pending',
    verified_at timestamptz,
    verified_by uuid,
    sensitive_data_encrypted text,
    document_ids jsonb NOT NULL DEFAULT '[]',
    metadata jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(tenant_id,customer_profile_id) REFERENCES customer_profiles(tenant_id,id) ON DELETE CASCADE,
    FOREIGN KEY(tenant_id,verified_by) REFERENCES users(tenant_id,id) ON DELETE SET NULL
);

CREATE TABLE account_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    customer_profile_id uuid NOT NULL,
    account_type varchar(100) NOT NULL,
    status varchar(60) NOT NULL DEFAULT 'pending',
    request_data jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(tenant_id,customer_profile_id) REFERENCES customer_profiles(tenant_id,id) ON DELETE CASCADE
);

CREATE TABLE service_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    customer_profile_id uuid NOT NULL,
    service_type varchar(120) NOT NULL,
    status varchar(60) NOT NULL DEFAULT 'open',
    details jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(tenant_id,customer_profile_id) REFERENCES customer_profiles(tenant_id,id) ON DELETE CASCADE
);

CREATE TABLE complaints (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    customer_profile_id uuid,
    ticket_id uuid,
    complaint_type varchar(120) NOT NULL,
    status varchar(60) NOT NULL DEFAULT 'open',
    details jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(tenant_id,customer_profile_id) REFERENCES customer_profiles(tenant_id,id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id,ticket_id) REFERENCES tickets(tenant_id,id) ON DELETE SET NULL
);

CREATE TABLE loan_leads (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    contact_id uuid,
    owner_user_id uuid,
    loan_type varchar(120),
    requested_amount numeric(18,2),
    status varchar(60) NOT NULL DEFAULT 'new',
    custom_fields jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(tenant_id,contact_id) REFERENCES contacts(tenant_id,id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id,owner_user_id) REFERENCES users(tenant_id,id) ON DELETE SET NULL,
    UNIQUE(tenant_id,id)
);

CREATE TABLE loan_applications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    loan_lead_id uuid,
    customer_profile_id uuid,
    application_number varchar(100) NOT NULL,
    requested_amount numeric(18,2),
    approved_amount numeric(18,2),
    status varchar(60) NOT NULL DEFAULT 'submitted',
    decision_data jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(tenant_id,application_number),
    FOREIGN KEY(tenant_id,loan_lead_id) REFERENCES loan_leads(tenant_id,id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id,customer_profile_id) REFERENCES customer_profiles(tenant_id,id) ON DELETE SET NULL
);

CREATE TABLE product_recommendations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    customer_profile_id uuid NOT NULL,
    product_code varchar(120) NOT NULL,
    recommendation_reason text,
    status varchar(50) NOT NULL DEFAULT 'recommended',
    metadata jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(tenant_id,customer_profile_id) REFERENCES customer_profiles(tenant_id,id) ON DELETE CASCADE
);

CREATE TABLE outlets (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    owner_user_id uuid,
    name varchar(220) NOT NULL,
    address jsonb NOT NULL DEFAULT '{}',
    latitude numeric(10,7),
    longitude numeric(10,7),
    custom_fields jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(tenant_id,owner_user_id) REFERENCES users(tenant_id,id) ON DELETE SET NULL,
    UNIQUE(tenant_id,id)
);

CREATE TABLE routes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    assigned_to uuid,
    name varchar(180) NOT NULL,
    route_date date NOT NULL,
    status varchar(50) NOT NULL DEFAULT 'planned',
    route_data jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(tenant_id,assigned_to) REFERENCES users(tenant_id,id) ON DELETE SET NULL,
    UNIQUE(tenant_id,id)
);

CREATE TABLE field_visits (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    route_id uuid,
    outlet_id uuid NOT NULL,
    user_id uuid NOT NULL,
    check_in_at timestamptz,
    check_out_at timestamptz,
    outcome varchar(160),
    notes text,
    metadata jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(tenant_id,route_id) REFERENCES routes(tenant_id,id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id,outlet_id) REFERENCES outlets(tenant_id,id) ON DELETE CASCADE,
    FOREIGN KEY(tenant_id,user_id) REFERENCES users(tenant_id,id) ON DELETE CASCADE
);

CREATE TABLE gps_checkins (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id uuid NOT NULL,
    field_visit_id uuid,
    latitude numeric(10,7) NOT NULL,
    longitude numeric(10,7) NOT NULL,
    accuracy_meters numeric(10,2),
    recorded_at timestamptz NOT NULL DEFAULT now(),
    metadata jsonb NOT NULL DEFAULT '{}',
    FOREIGN KEY(tenant_id,user_id) REFERENCES users(tenant_id,id) ON DELETE CASCADE,
    FOREIGN KEY(tenant_id,field_visit_id) REFERENCES field_visits(tenant_id,id) ON DELETE SET NULL
);

CREATE TABLE orders (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    outlet_id uuid,
    owner_user_id uuid,
    order_number varchar(100) NOT NULL,
    status varchar(60) NOT NULL DEFAULT 'draft',
    total_amount numeric(18,2) NOT NULL DEFAULT 0,
    metadata jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(tenant_id,order_number),
    FOREIGN KEY(tenant_id,outlet_id) REFERENCES outlets(tenant_id,id) ON DELETE SET NULL,
    FOREIGN KEY(tenant_id,owner_user_id) REFERENCES users(tenant_id,id) ON DELETE SET NULL,
    UNIQUE(tenant_id,id)
);

CREATE TABLE order_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    order_id uuid NOT NULL,
    item_code varchar(120) NOT NULL,
    item_name varchar(240) NOT NULL,
    quantity numeric(18,3) NOT NULL CHECK(quantity>0),
    unit_price numeric(18,2) NOT NULL CHECK(unit_price>=0),
    line_total numeric(18,2) NOT NULL CHECK(line_total>=0),
    metadata jsonb NOT NULL DEFAULT '{}',
    FOREIGN KEY(tenant_id,order_id) REFERENCES orders(tenant_id,id) ON DELETE CASCADE
);

CREATE TABLE stock (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    item_code varchar(120) NOT NULL,
    item_name varchar(240) NOT NULL,
    quantity numeric(18,3) NOT NULL DEFAULT 0 CHECK(quantity>=0),
    metadata jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(tenant_id,item_code)
);

CREATE TABLE expenses (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id uuid NOT NULL,
    amount numeric(18,2) NOT NULL CHECK(amount>=0),
    expense_type varchar(100) NOT NULL,
    expense_date date NOT NULL,
    status varchar(50) NOT NULL DEFAULT 'submitted',
    notes text,
    receipt_object_key text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(tenant_id,user_id) REFERENCES users(tenant_id,id) ON DELETE CASCADE
);

CREATE TABLE targets (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id uuid NOT NULL,
    target_type varchar(100) NOT NULL,
    period_start date NOT NULL,
    period_end date NOT NULL,
    target_value numeric(18,2) NOT NULL DEFAULT 0,
    actual_value numeric(18,2) NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK(period_end>=period_start),
    FOREIGN KEY(tenant_id,user_id) REFERENCES users(tenant_id,id) ON DELETE CASCADE
);

CREATE TABLE audit_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE,
    actor_user_id uuid,
    actor_platform_user_id uuid,
    action varchar(120) NOT NULL,
    module varchar(100),
    entity_type varchar(100),
    entity_id uuid,
    old_data jsonb,
    new_data jsonb,
    ip_address inet,
    user_agent text,
    request_id varchar(120),
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK(actor_user_id IS NOT NULL OR actor_platform_user_id IS NOT NULL)
);


-- Updated-at triggers
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'plans','tenants','subscriptions','platform_users','module_definitions',
    'tenant_features','tenant_settings','roles','users','hierarchy_templates',
    'industry_presets','field_definitions','pipeline_definitions','workflow_definitions',
    'accounts','contacts','leads','tasks','notes','meetings','tickets','emails','messages',
    'source_connections','source_mappings','integrations','opportunities','deals',
    'quotations','proposals','forecasts','invoices','notification_templates',
    'notification_preferences','courses','counseling_sessions','batches','applications',
    'admissions','fee_structures','customer_profiles','onboarding_requests','kyc_records',
    'account_requests','service_requests','complaints','loan_leads','loan_applications',
    'outlets','routes','orders','stock','expenses','targets'
  ] LOOP
    EXECUTE format('CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON crm.%I
                    FOR EACH ROW EXECUTE FUNCTION crm.set_updated_at()',t,t);
  END LOOP;
END $$;

-- Important query indexes
CREATE INDEX idx_users_tenant_role ON users(tenant_id,role_id);
CREATE INDEX idx_users_tenant_manager ON users(tenant_id,reports_to_user_id);
CREATE INDEX idx_users_tenant_status ON users(tenant_id,status);
CREATE INDEX idx_contacts_owner ON contacts(tenant_id,owner_user_id);
CREATE INDEX idx_contacts_account ON contacts(tenant_id,account_id);
CREATE INDEX idx_leads_owner_status ON leads(tenant_id,owner_user_id,status);
CREATE INDEX idx_leads_source ON leads(tenant_id,source_id);
CREATE INDEX idx_leads_custom_fields ON leads USING GIN(custom_fields);
CREATE INDEX idx_contacts_custom_fields ON contacts USING GIN(custom_fields);
CREATE INDEX idx_activities_entity ON activities(tenant_id,entity_type,entity_id,activity_at DESC);
CREATE INDEX idx_tasks_assignee_due ON tasks(tenant_id,assigned_to,status,due_at);
CREATE INDEX idx_followups_due ON follow_ups(tenant_id,owner_user_id,status,scheduled_at);
CREATE INDEX idx_calls_entity ON calls(tenant_id,entity_type,entity_id,started_at DESC);
CREATE INDEX idx_meetings_time ON meetings(tenant_id,start_at,end_at);
CREATE INDEX idx_tickets_scope ON tickets(tenant_id,status,priority,assigned_to);
CREATE INDEX idx_ticket_messages_ticket ON ticket_messages(tenant_id,ticket_id,sent_at);
CREATE INDEX idx_integrations_status ON integrations(tenant_id,status);
CREATE INDEX idx_opportunities_pipeline ON opportunities(tenant_id,pipeline_id,stage_id,owner_user_id);
CREATE INDEX idx_deals_pipeline ON deals(tenant_id,pipeline_id,stage_id,owner_user_id);
CREATE INDEX idx_invoices_status ON invoices(tenant_id,status,due_at);
CREATE INDEX idx_notifications_user ON notifications(tenant_id,user_id,read_at,created_at DESC);
CREATE INDEX idx_kyc_status ON kyc_records(tenant_id,customer_profile_id,status);
CREATE INDEX idx_field_visits_user ON field_visits(tenant_id,user_id,check_in_at);
CREATE INDEX idx_gps_user_time ON gps_checkins(tenant_id,user_id,recorded_at DESC);
CREATE INDEX idx_audit_time ON audit_logs(tenant_id,created_at DESC);

-- RLS: fail closed without tenant context.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'subscriptions','tenant_features','tenant_settings','roles','users','hierarchy_templates',
    'user_invitations','field_definitions','pipeline_definitions','pipeline_stages',
    'workflow_definitions','workflow_versions','workflow_actions','accounts','contacts',
    'account_contacts','lead_sources','leads','lead_conversions','activities','tasks',
    'follow_ups','notes','documents','tags','contact_tags','lead_tags','calls','meetings',
    'meeting_attendees','ticket_categories','tickets','ticket_messages','ticket_attachments',
    'emails','messages','source_connections','source_mappings','lead_ingestion_logs',
    'integrations','opportunities','deals','quotations','proposals','forecasts','deal_outcomes',
    'invoices','payments','payment_transactions','notifications','notification_preferences',
    'courses','counseling_sessions','batches','applications','admissions','document_verifications',
    'fee_structures','fee_installments','customer_profiles','onboarding_requests','kyc_records',
    'account_requests','service_requests','complaints','loan_leads','loan_applications',
    'product_recommendations','outlets','routes','field_visits','gps_checkins','orders',
    'order_items','stock','expenses','targets'
  ] LOOP
    EXECUTE format('ALTER TABLE crm.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('CREATE POLICY tenant_isolation ON crm.%I
                    USING (crm.is_platform_context() OR tenant_id=crm.current_tenant_id())
                    WITH CHECK (crm.is_platform_context() OR tenant_id=crm.current_tenant_id())',t);
  END LOOP;
END $$;

ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON tenants
USING (is_platform_context() OR id=current_tenant_id())
WITH CHECK (is_platform_context() OR id=current_tenant_id());

ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY audit_isolation ON audit_logs
USING (is_platform_context() OR tenant_id=current_tenant_id())
WITH CHECK (is_platform_context() OR tenant_id=current_tenant_id());

-- Platform module catalogue
INSERT INTO module_definitions(code,name,module_type) VALUES
('core','Common CRM Core','core'),
('sales','Sales','industry'),
('education','Education','industry'),
('banking','Banking','industry'),
('field_sales','Field Sales','industry'),
('ticketing','Ticketing','common'),
('lead_ingestion','Lead Ingestion','common')
ON CONFLICT(code) DO NOTHING;

-- Runtime:
-- SELECT set_config('app.tenant_id','<TENANT_UUID>',true);
-- SELECT set_config('app.user_id','<USER_UUID>',true);
-- Trusted platform operation:
-- SELECT set_config('app.platform_context','true',true);
--
-- IMPORTANT: normal application DB role must not be table owner/superuser.
-- Secrets belong in a secret manager; credentials_ref stores only a reference.
COMMIT;
