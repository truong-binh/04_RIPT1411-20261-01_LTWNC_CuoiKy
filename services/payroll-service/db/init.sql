--
-- PostgreSQL database dump
--

\restrict XndKcBZLEtG4BKfX9c1ngvhsVbFahFpaw8LRLyA82E62eFLiRYtmof350X3UebP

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
-- Name: arrears_details; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.arrears_details (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    month text NOT NULL,
    employee_code text,
    full_name text,
    "position" text,
    department text,
    amount_shortage numeric DEFAULT 0,
    amount_excess numeric DEFAULT 0,
    note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: contractor_salaries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.contractor_salaries (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_code text NOT NULL,
    month text NOT NULL,
    company text DEFAULT ''::text NOT NULL,
    salary_monthly numeric,
    salary_hourly numeric,
    standard_days numeric,
    work_days numeric,
    work_hours numeric,
    total_income numeric,
    other_plus numeric,
    advance_paid numeric,
    pre_tax_income numeric,
    personal_income_tax numeric,
    net_received numeric,
    company_cost numeric,
    note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: ebitda_bonuses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ebitda_bonuses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    month text NOT NULL,
    employee_code text,
    full_name text,
    "position" text,
    company text,
    department text,
    role text,
    join_date date,
    bonus numeric DEFAULT 0,
    deduction numeric DEFAULT 0,
    final_bonus numeric DEFAULT 0,
    note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: kpi_details; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.kpi_details (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    month text NOT NULL,
    sheet text NOT NULL,
    employee_code text,
    full_name text,
    data jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: kpi_imports; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.kpi_imports (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    month text NOT NULL,
    file_name text,
    row_count integer DEFAULT 0 NOT NULL,
    created_by text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: payroll_adjustments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payroll_adjustments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    month text NOT NULL,
    employee_code text NOT NULL,
    kind text NOT NULL,
    name text NOT NULL,
    amount numeric NOT NULL,
    note text,
    created_by text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT payroll_adjustments_amount_check CHECK ((amount >= (0)::numeric)),
    CONSTRAINT payroll_adjustments_kind_check CHECK ((kind = ANY (ARRAY['bonus'::text, 'arrears_plus'::text, 'arrears_minus'::text, 'deduction'::text])))
);


--
-- Name: payroll_inputs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payroll_inputs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_code text NOT NULL,
    month text NOT NULL,
    kpi_percent numeric DEFAULT 1,
    business_bonus numeric DEFAULT 0,
    incentive_bonus numeric DEFAULT 0,
    other_deduction numeric DEFAULT 0,
    arrears numeric DEFAULT 0,
    arrears_note text,
    advance_paid numeric DEFAULT 0,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    kpi_score numeric,
    import_bonus numeric,
    import_id uuid
);


--
-- Name: payroll_period_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payroll_period_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    month text NOT NULL,
    action text NOT NULL,
    actor text,
    note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: payroll_periods; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payroll_periods (
    month text NOT NULL,
    standard_workdays numeric,
    note text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    status text DEFAULT 'draft'::text NOT NULL,
    submitted_by text,
    submitted_at timestamp with time zone,
    reviewed_by text,
    reviewed_at timestamp with time zone,
    approved_by text,
    approved_at timestamp with time zone
);


--
-- Name: payroll_policies; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payroll_policies (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    effective_from date NOT NULL,
    params jsonb NOT NULL,
    note text,
    created_by text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: salary_changes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.salary_changes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    month text,
    employee_code text,
    full_name text,
    "position" text,
    department text,
    change_type text,
    note text,
    effective_date date,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: salary_grades; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.salary_grades (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    grade text NOT NULL,
    group_name text,
    title text NOT NULL,
    steps jsonb DEFAULT '{}'::jsonb NOT NULL,
    allowance_phone numeric,
    allowance_fuel numeric,
    allowance_attendance numeric,
    allowance_meal_per_day numeric,
    allowance_responsibility numeric,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: salary_records; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.salary_records (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_code text NOT NULL,
    month text NOT NULL,
    company text DEFAULT ''::text NOT NULL,
    agreed_salary numeric,
    base_salary numeric,
    insurance_salary numeric,
    allowance_phone numeric,
    allowance_fuel numeric,
    allowance_attendance numeric,
    allowance_responsibility numeric,
    allowance_meal_per_day numeric,
    kpi_salary_target numeric,
    standard_workdays numeric,
    paid_workdays numeric,
    salary_by_workdays numeric,
    total_allowance numeric,
    kpi_percent numeric,
    kpi_salary_actual numeric,
    business_bonus numeric,
    incentive_bonus numeric,
    other_deduction numeric,
    total_bonus numeric,
    arrears numeric,
    arrears_note text,
    total_income numeric,
    social_insurance_total numeric,
    social_insurance_employee numeric,
    union_fee_employee numeric,
    personal_income_tax numeric,
    net_income numeric,
    advance_paid numeric,
    final_received numeric,
    company_cost numeric,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    source text DEFAULT 'excel'::text NOT NULL,
    policy_id uuid,
    calc_detail jsonb
);


--
-- Data for Name: arrears_details; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.arrears_details (id, month, employee_code, full_name, "position", department, amount_shortage, amount_excess, note, created_at) FROM stdin;
\.


--
-- Data for Name: contractor_salaries; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.contractor_salaries (id, employee_code, month, company, salary_monthly, salary_hourly, standard_days, work_days, work_hours, total_income, other_plus, advance_paid, pre_tax_income, personal_income_tax, net_received, company_cost, note, created_at) FROM stdin;
\.


--
-- Data for Name: ebitda_bonuses; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.ebitda_bonuses (id, month, employee_code, full_name, "position", company, department, role, join_date, bonus, deduction, final_bonus, note, created_at) FROM stdin;
\.


--
-- Data for Name: kpi_details; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.kpi_details (id, month, sheet, employee_code, full_name, data, created_at) FROM stdin;
\.


--
-- Data for Name: kpi_imports; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.kpi_imports (id, month, file_name, row_count, created_by, created_at) FROM stdin;
\.


--
-- Data for Name: payroll_adjustments; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.payroll_adjustments (id, month, employee_code, kind, name, amount, note, created_by, created_at) FROM stdin;
\.


--
-- Data for Name: payroll_inputs; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.payroll_inputs (id, employee_code, month, kpi_percent, business_bonus, incentive_bonus, other_deduction, arrears, arrears_note, advance_paid, created_at, kpi_score, import_bonus, import_id) FROM stdin;
\.


--
-- Data for Name: payroll_period_logs; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.payroll_period_logs (id, month, action, actor, note, created_at) FROM stdin;
\.


--
-- Data for Name: payroll_periods; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.payroll_periods (month, standard_workdays, note, updated_at, status, submitted_by, submitted_at, reviewed_by, reviewed_at, approved_by, approved_at) FROM stdin;
\.


--
-- Data for Name: payroll_policies; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.payroll_policies (id, effective_from, params, note, created_by, created_at) FROM stdin;
\.


--
-- Data for Name: salary_grades; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.salary_grades (id, grade, group_name, title, steps, allowance_phone, allowance_fuel, allowance_attendance, allowance_meal_per_day, allowance_responsibility, created_at) FROM stdin;
\.


--
-- Data for Name: salary_records; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.salary_records (id, employee_code, month, company, agreed_salary, base_salary, insurance_salary, allowance_phone, allowance_fuel, allowance_attendance, allowance_responsibility, allowance_meal_per_day, kpi_salary_target, standard_workdays, paid_workdays, salary_by_workdays, total_allowance, kpi_percent, kpi_salary_actual, business_bonus, incentive_bonus, other_deduction, total_bonus, arrears, arrears_note, total_income, social_insurance_total, social_insurance_employee, union_fee_employee, personal_income_tax, net_income, advance_paid, final_received, company_cost, created_at, source, policy_id, calc_detail) FROM stdin;
\.


--
-- Name: arrears_details arrears_details_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.arrears_details
    ADD CONSTRAINT arrears_details_pkey PRIMARY KEY (id);


--
-- Name: contractor_salaries contractor_salaries_employee_code_month_company_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contractor_salaries
    ADD CONSTRAINT contractor_salaries_employee_code_month_company_key UNIQUE (employee_code, month, company);


--
-- Name: contractor_salaries contractor_salaries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contractor_salaries
    ADD CONSTRAINT contractor_salaries_pkey PRIMARY KEY (id);


--
-- Name: ebitda_bonuses ebitda_bonuses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ebitda_bonuses
    ADD CONSTRAINT ebitda_bonuses_pkey PRIMARY KEY (id);


--
-- Name: kpi_details kpi_details_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kpi_details
    ADD CONSTRAINT kpi_details_pkey PRIMARY KEY (id);


--
-- Name: kpi_imports kpi_imports_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kpi_imports
    ADD CONSTRAINT kpi_imports_pkey PRIMARY KEY (id);


--
-- Name: payroll_adjustments payroll_adjustments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_adjustments
    ADD CONSTRAINT payroll_adjustments_pkey PRIMARY KEY (id);


--
-- Name: payroll_inputs payroll_inputs_employee_code_month_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_inputs
    ADD CONSTRAINT payroll_inputs_employee_code_month_key UNIQUE (employee_code, month);


--
-- Name: payroll_inputs payroll_inputs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_inputs
    ADD CONSTRAINT payroll_inputs_pkey PRIMARY KEY (id);


--
-- Name: payroll_period_logs payroll_period_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_period_logs
    ADD CONSTRAINT payroll_period_logs_pkey PRIMARY KEY (id);


--
-- Name: payroll_periods payroll_periods_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_periods
    ADD CONSTRAINT payroll_periods_pkey PRIMARY KEY (month);


--
-- Name: payroll_policies payroll_policies_effective_from_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_policies
    ADD CONSTRAINT payroll_policies_effective_from_key UNIQUE (effective_from);


--
-- Name: payroll_policies payroll_policies_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_policies
    ADD CONSTRAINT payroll_policies_pkey PRIMARY KEY (id);


--
-- Name: salary_changes salary_changes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salary_changes
    ADD CONSTRAINT salary_changes_pkey PRIMARY KEY (id);


--
-- Name: salary_grades salary_grades_grade_title_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salary_grades
    ADD CONSTRAINT salary_grades_grade_title_key UNIQUE (grade, title);


--
-- Name: salary_grades salary_grades_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salary_grades
    ADD CONSTRAINT salary_grades_pkey PRIMARY KEY (id);


--
-- Name: salary_records salary_records_employee_code_month_company_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salary_records
    ADD CONSTRAINT salary_records_employee_code_month_company_key UNIQUE (employee_code, month, company);


--
-- Name: salary_records salary_records_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salary_records
    ADD CONSTRAINT salary_records_pkey PRIMARY KEY (id);


--
-- Name: idx_arrears_code; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_arrears_code ON public.arrears_details USING btree (employee_code);


--
-- Name: idx_ebitda_code; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ebitda_code ON public.ebitda_bonuses USING btree (employee_code);


--
-- Name: idx_kpi_details_code; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_kpi_details_code ON public.kpi_details USING btree (employee_code);


--
-- Name: idx_kpi_details_month; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_kpi_details_month ON public.kpi_details USING btree (month);


--
-- Name: idx_payroll_adj_month; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payroll_adj_month ON public.payroll_adjustments USING btree (month);


--
-- Name: idx_payroll_logs_month; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payroll_logs_month ON public.payroll_period_logs USING btree (month);


--
-- Name: idx_salary_changes_code; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_salary_changes_code ON public.salary_changes USING btree (employee_code);


--
-- Name: idx_salary_month; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_salary_month ON public.salary_records USING btree (month);


--
-- Name: arrears_details; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.arrears_details ENABLE ROW LEVEL SECURITY;

--
-- Name: contractor_salaries; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.contractor_salaries ENABLE ROW LEVEL SECURITY;

--
-- Name: ebitda_bonuses; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ebitda_bonuses ENABLE ROW LEVEL SECURITY;

--
-- Name: kpi_details; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.kpi_details ENABLE ROW LEVEL SECURITY;

--
-- Name: payroll_inputs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.payroll_inputs ENABLE ROW LEVEL SECURITY;

--
-- Name: salary_changes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.salary_changes ENABLE ROW LEVEL SECURITY;

--
-- Name: salary_grades; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.salary_grades ENABLE ROW LEVEL SECURITY;

--
-- Name: salary_records; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.salary_records ENABLE ROW LEVEL SECURITY;

--
-- PostgreSQL database dump complete
--

\unrestrict XndKcBZLEtG4BKfX9c1ngvhsVbFahFpaw8LRLyA82E62eFLiRYtmof350X3UebP

