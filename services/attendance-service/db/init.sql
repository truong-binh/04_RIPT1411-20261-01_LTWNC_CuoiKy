--
-- PostgreSQL database dump
--

\restrict 0hoCw2BxSWvsUHVtHtwrH8Be07zzQvOPuPUfb2gdfZSbrQh1Vely77kA1MrrQGY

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
-- Name: app_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.app_settings (
    key text NOT NULL,
    value jsonb DEFAULT '{}'::jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now()
);


--
-- Name: attendance_daily; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.attendance_daily (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_code text NOT NULL,
    work_date date NOT NULL,
    check_in time without time zone,
    check_out time without time zone,
    worked_minutes integer,
    diff_minutes integer,
    late boolean DEFAULT false,
    status text DEFAULT 'X'::text,
    source text DEFAULT 'device'::text,
    note text,
    punches jsonb DEFAULT '[]'::jsonb,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    lark_pushed boolean DEFAULT false NOT NULL
);


--
-- Name: attendance_records; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.attendance_records (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_code text NOT NULL,
    month text NOT NULL,
    days jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    diff_adjust integer DEFAULT 0 NOT NULL
);


--
-- Name: attendance_summary; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.attendance_summary (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_code text NOT NULL,
    month text NOT NULL,
    total_work_days numeric DEFAULT 0,
    total_leave_days numeric DEFAULT 0,
    unpaid_leave_days numeric DEFAULT 0,
    late_days numeric DEFAULT 0,
    meal_days numeric DEFAULT 0,
    total_paid_days numeric DEFAULT 0,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: device_sync_state; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.device_sync_state (
    device_sn text NOT NULL,
    last_log_time timestamp with time zone,
    last_synced_at timestamp with time zone,
    total_synced integer DEFAULT 0
);


--
-- Data for Name: app_settings; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.app_settings (key, value, updated_at) FROM stdin;
\.


--
-- Data for Name: attendance_daily; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.attendance_daily (id, employee_code, work_date, check_in, check_out, worked_minutes, diff_minutes, late, status, source, note, punches, updated_at, lark_pushed) FROM stdin;
\.


--
-- Data for Name: attendance_records; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.attendance_records (id, employee_code, month, days, created_at, diff_adjust) FROM stdin;
\.


--
-- Data for Name: attendance_summary; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.attendance_summary (id, employee_code, month, total_work_days, total_leave_days, unpaid_leave_days, late_days, meal_days, total_paid_days, created_at) FROM stdin;
\.


--
-- Data for Name: device_sync_state; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.device_sync_state (device_sn, last_log_time, last_synced_at, total_synced) FROM stdin;
\.


--
-- Name: app_settings app_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_settings
    ADD CONSTRAINT app_settings_pkey PRIMARY KEY (key);


--
-- Name: attendance_daily attendance_daily_employee_code_work_date_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_daily
    ADD CONSTRAINT attendance_daily_employee_code_work_date_key UNIQUE (employee_code, work_date);


--
-- Name: attendance_daily attendance_daily_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_daily
    ADD CONSTRAINT attendance_daily_pkey PRIMARY KEY (id);


--
-- Name: attendance_records attendance_records_employee_code_month_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_records
    ADD CONSTRAINT attendance_records_employee_code_month_key UNIQUE (employee_code, month);


--
-- Name: attendance_records attendance_records_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_records
    ADD CONSTRAINT attendance_records_pkey PRIMARY KEY (id);


--
-- Name: attendance_summary attendance_summary_employee_code_month_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_summary
    ADD CONSTRAINT attendance_summary_employee_code_month_key UNIQUE (employee_code, month);


--
-- Name: attendance_summary attendance_summary_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_summary
    ADD CONSTRAINT attendance_summary_pkey PRIMARY KEY (id);


--
-- Name: device_sync_state device_sync_state_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.device_sync_state
    ADD CONSTRAINT device_sync_state_pkey PRIMARY KEY (device_sn);


--
-- Name: idx_att_daily_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_att_daily_date ON public.attendance_daily USING btree (work_date);


--
-- Name: attendance_records; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;

--
-- Name: attendance_summary; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.attendance_summary ENABLE ROW LEVEL SECURITY;

--
-- PostgreSQL database dump complete
--

\unrestrict 0hoCw2BxSWvsUHVtHtwrH8Be07zzQvOPuPUfb2gdfZSbrQh1Vely77kA1MrrQGY

