-- Migration: Admin Dashboard Stats RPC
-- Efficiently aggregate dashboard stats in a single database query to avoid connection saturation

CREATE OR REPLACE FUNCTION public.get_admin_dashboard_stats(p_month_start timestamptz)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'resource_count', (SELECT count(*) FROM public.resources)::int,
    'resources_this_month', (SELECT count(*) FROM public.resources WHERE created_at >= p_month_start)::int,
    'pdf_count', (SELECT count(*) FROM public.resources WHERE resource_type IN ('PDF', 'BOOK', 'PAST_PAPER'))::int,
    'user_count', (SELECT count(*) FROM public.profiles)::int,
    'users_this_month', (SELECT count(*) FROM public.profiles WHERE created_at >= p_month_start)::int
  );
$$;

REVOKE ALL ON FUNCTION public.get_admin_dashboard_stats(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_admin_dashboard_stats(timestamptz) TO authenticated, service_role;
