import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

// No-op Supabase client used when Supabase is not configured.
// All queries resolve to empty data with no error so pages degrade gracefully
// instead of crashing with empty/opaque errors.
function createDegradedClient(): any {
  const emptyResult = { data: null, error: null };
  const emptyListResult = { data: [], error: null };

  const queryBuilder: any = {
    select: () => queryBuilder,
    eq: () => queryBuilder,
    neq: () => queryBuilder,
    in: () => queryBuilder,
    ilike: () => queryBuilder,
    order: () => queryBuilder,
    limit: () => queryBuilder,
    offset: () => queryBuilder,
    range: () => queryBuilder,
    maybeSingle: () => Promise.resolve(emptyResult),
    single: () => Promise.resolve(emptyResult),
    insert: () => queryBuilder,
    update: () => queryBuilder,
    delete: () => queryBuilder,
    then: (onFulfilled: any) => Promise.resolve(emptyResult).then(onFulfilled),
  };

  return {
    from: () => queryBuilder,
    rpc: () => Promise.resolve(emptyListResult),
    auth: {
      getUser: () => Promise.resolve({ data: { user: null }, error: null }),
    },
  };
}

export const createClient = (cookieStore: Awaited<ReturnType<typeof cookies>>): SupabaseClient => {
  if (!supabaseUrl || !supabaseKey) {
    return createDegradedClient();
  }
  if (
    supabaseUrl.includes("your-supabase-project-url") ||
    supabaseKey.includes("your-supabase-publishable-key")
  ) {
    return createDegradedClient();
  }

  return createServerClient(
    supabaseUrl,
    supabaseKey,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // The `setAll` method was called from a Server Component.
            // This can be ignored if you have middleware refreshing
            // user sessions.
          }
        },
      },
    },
  );
};
