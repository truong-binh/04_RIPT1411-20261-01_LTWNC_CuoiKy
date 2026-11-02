--
-- PostgreSQL database dump
--

\restrict g8yz0CmANMa1e64ExhYcukZy0b3pqMubYtFn2TinfB8yWRsPIhta4htwRZtwaEf

-- Dumped from database version 17.10 (Ubuntu 17.10-1.pgdg24.04+1)
-- Dumped by pg_dump version 17.10 (Ubuntu 17.10-1.pgdg24.04+1)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: app_users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.app_users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    email text NOT NULL,
    password_hash text NOT NULL,
    role text DEFAULT 'user'::text NOT NULL,
    full_name text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    last_sign_in_at timestamp with time zone
);


--
-- Name: departments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.departments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    kpi_group text DEFAULT 'BO'::text NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    attendance_input boolean DEFAULT false NOT NULL
);


--
-- Name: employee_contracts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.employee_contracts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_code text NOT NULL,
    contract_type text,
    contract_number text,
    sign_date date,
    start_date date,
    end_date date,
    note text,
    created_at timestamp with time zone DEFAULT now(),
    emp_code text,
    company text
);


--
-- Name: employee_files; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.employee_files (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_code text NOT NULL,
    file_name text NOT NULL,
    stored_name text NOT NULL,
    mime text,
    size bigint,
    uploaded_by text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: employee_imports; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.employee_imports (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    file_name text,
    mode text NOT NULL,
    created_count integer DEFAULT 0 NOT NULL,
    updated_count integer DEFAULT 0 NOT NULL,
    created_by text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: employees; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.employees (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_code text NOT NULL,
    full_name text NOT NULL,
    "position" text,
    department text,
    company text,
    join_date date,
    probation_end_date date,
    contract_start_date date,
    contract_type text,
    salary_grade text,
    salary_form text,
    email text,
    phone text,
    status text DEFAULT 'active'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    num_dependents integer DEFAULT 0 NOT NULL,
    employee_type text DEFAULT 'staff'::text NOT NULL,
    contract_number text,
    enroll_id integer,
    lark_user_id text,
    lark_uid text,
    lark_dept text,
    id_number text,
    id_issue_date date,
    id_issue_place text,
    probation_rate numeric,
    si_participant boolean DEFAULT true NOT NULL,
    union_member boolean DEFAULT false NOT NULL,
    kpi_group text,
    resignation_date date,
    auto_attendance boolean DEFAULT false,
    kpi_probation_rate numeric,
    avatar_url text,
    bank_account text,
    bank_name text,
    bank_holder text,
    direct_manager text,
    birth_date date,
    gender text,
    permanent_address text,
    si_from_month text,
    union_from_month text
);


--
-- Name: employees_dept_backup; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.employees_dept_backup (
    employee_code text NOT NULL,
    department text,
    company text,
    kpi_group text,
    backed_up_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Data for Name: app_users; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.app_users (id, email, password_hash, role, full_name, created_at, last_sign_in_at) FROM stdin;
\.


--
-- Data for Name: departments; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.departments (id, name, kpi_group, active, created_at, attendance_input) FROM stdin;
\.


--
-- Data for Name: employee_contracts; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.employee_contracts (id, employee_code, contract_type, contract_number, sign_date, start_date, end_date, note, created_at, emp_code, company) FROM stdin;
\.


--
-- Data for Name: employee_files; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.employee_files (id, employee_code, file_name, stored_name, mime, size, uploaded_by, created_at) FROM stdin;
\.


--
-- Data for Name: employees; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.employees (id, employee_code, full_name, "position", department, company, join_date, probation_end_date, contract_start_date, contract_type, salary_grade, salary_form, email, phone, status, created_at, updated_at, num_dependents, employee_type, contract_number, enroll_id, lark_user_id, lark_uid, lark_dept, id_number, id_issue_date, id_issue_place, probation_rate, si_participant, union_member, kpi_group, resignation_date, auto_attendance, kpi_probation_rate, avatar_url, bank_account, bank_name, bank_holder, direct_manager, birth_date, gender, permanent_address, si_from_month, union_from_month) FROM stdin;
\.


--
-- Data for Name: employees_dept_backup; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.employees_dept_backup (employee_code, department, company, kpi_group, backed_up_at) FROM stdin;
\.


--
-- Name: app_users app_users_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_users
    ADD CONSTRAINT app_users_email_key UNIQUE (email);


--
-- Name: app_users app_users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_users
    ADD CONSTRAINT app_users_pkey PRIMARY KEY (id);


--
-- Name: departments departments_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.departments
    ADD CONSTRAINT departments_name_key UNIQUE (name);


--
-- Name: departments departments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.departments
    ADD CONSTRAINT departments_pkey PRIMARY KEY (id);


--
-- Name: employee_contracts employee_contracts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_contracts
    ADD CONSTRAINT employee_contracts_pkey PRIMARY KEY (id);


--
-- Name: employee_files employee_files_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_files
    ADD CONSTRAINT employee_files_pkey PRIMARY KEY (id);


--
-- Name: employee_imports employee_imports_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_imports
    ADD CONSTRAINT employee_imports_pkey PRIMARY KEY (id);


--
-- Name: employees_dept_backup employees_dept_backup_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employees_dept_backup
    ADD CONSTRAINT employees_dept_backup_pkey PRIMARY KEY (employee_code);


--
-- Name: employees employees_employee_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employees
    ADD CONSTRAINT employees_employee_code_key UNIQUE (employee_code);


--
-- Name: employees employees_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employees
    ADD CONSTRAINT employees_pkey PRIMARY KEY (id);


--
-- Name: idx_emp_contracts_code; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_emp_contracts_code ON public.employee_contracts USING btree (employee_code);


--
-- Name: idx_employee_files_code; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_employee_files_code ON public.employee_files USING btree (employee_code);


--
-- Name: idx_employees_company; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_employees_company ON public.employees USING btree (company);


--
-- Name: idx_employees_department; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_employees_department ON public.employees USING btree (department);


--
-- Name: idx_employees_enroll; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_employees_enroll ON public.employees USING btree (enroll_id);


--
-- Name: employees trg_employees_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_employees_updated BEFORE UPDATE ON public.employees FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: employee_files employee_files_employee_code_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_files
    ADD CONSTRAINT employee_files_employee_code_fkey FOREIGN KEY (employee_code) REFERENCES public.employees(employee_code) ON DELETE CASCADE;


--
-- Name: employees; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;

--
-- PostgreSQL database dump complete
--

\unrestrict g8yz0CmANMa1e64ExhYcukZy0b3pqMubYtFn2TinfB8yWRsPIhta4htwRZtwaEf

