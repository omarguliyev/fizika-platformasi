CREATE TABLE public.rfo_years (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  year integer NOT NULL UNIQUE CHECK (year > 0),
  label text NOT NULL,
  files jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(files) = 'array'),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.rfo_stages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  year_id uuid NOT NULL REFERENCES public.rfo_years(id) ON DELETE CASCADE,
  stage text NOT NULL,
  description text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (year_id, stage)
);

CREATE INDEX idx_rfo_stages_year_id ON public.rfo_stages(year_id);

ALTER TABLE public.rfo_years ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rfo_stages ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.rfo_years, public.rfo_stages FROM anon, authenticated;
GRANT SELECT ON TABLE public.rfo_years, public.rfo_stages TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.rfo_years, public.rfo_stages TO authenticated;

CREATE POLICY "Active RFO years are viewable by everyone"
  ON public.rfo_years FOR SELECT
  USING (is_active = true);

CREATE POLICY "Admins can manage RFO years"
  ON public.rfo_years FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "Active RFO stages are viewable by everyone"
  ON public.rfo_stages FOR SELECT
  USING (
    is_active = true
    AND EXISTS (
      SELECT 1
      FROM public.rfo_years AS rfo_year
      WHERE rfo_year.id = rfo_stages.year_id
        AND rfo_year.is_active = true
    )
  );

CREATE POLICY "Admins can manage RFO stages"
  ON public.rfo_stages FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE TRIGGER update_rfo_years_updated_at
  BEFORE UPDATE ON public.rfo_years
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_rfo_stages_updated_at
  BEFORE UPDATE ON public.rfo_stages
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();