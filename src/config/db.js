import { createClient } from "@supabase/supabase-js";
import { env } from "./env.js";

const supabaseKey = env.supabaseServiceRoleKey || env.supabaseAnonKey;

export const supabase = createClient(env.supabaseUrl, supabaseKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false
  }
});

function applyFilters(builder, filters = {}) {
  let next = builder;

  for (const [key, value] of Object.entries(filters)) {
    if (value === null || value === undefined) continue;
    next = next.eq(key, value);
  }

  return next;
}

export async function selectRows({
  table,
  columns = "*",
  filters = {},
  orderBy = null,
  ascending = true,
  limit = null,
  single = false,
  maybeSingle = false
}) {
  let query = supabase.from(table).select(columns);
  query = applyFilters(query, filters);

  if (orderBy) {
    query = query.order(orderBy, { ascending });
  }

  if (typeof limit === "number") {
    query = query.limit(limit);
  }

  if (single) {
    const { data, error } = await query.single();
    if (error) {
      console.error("[SUPABASE SELECT ERROR]", table, error);
      throw new Error(`[${table}] ${error.message}`);
    }
    return data;
  }

  if (maybeSingle) {
    const { data, error } = await query.maybeSingle();
    if (error) {
      console.error("[SUPABASE SELECT ERROR]", table, error);
      throw new Error(`[${table}] ${error.message}`);
    }
    return data;
  }

  const { data, error } = await query;

  if (error) {
    console.error("[SUPABASE SELECT ERROR]", table, error);
    throw new Error(`[${table}] ${error.message}`);
  }

  return data || [];
}

export async function insertRows(table, rows, { select = true } = {}) {
  let query = supabase.from(table).insert(rows);

  if (select) {
    query = query.select();
  }

  const { data, error } = await query;

  if (error) {
    console.error("[SUPABASE INSERT ERROR]", table, error);
    throw new Error(`[${table}] ${error.message}`);
  }

  return data || [];
}

export async function updateRows(table, values, filters = {}, { select = true } = {}) {
  let query = supabase.from(table).update(values);
  query = applyFilters(query, filters);

  if (select) {
    query = query.select();
  }

  const { data, error } = await query;

  if (error) {
    console.error("[SUPABASE UPDATE ERROR]", table, error);
    throw new Error(`[${table}] ${error.message}`);
  }

  return data || [];
}

export async function deleteRows(table, filters = {}, { select = false } = {}) {
  let query = supabase.from(table).delete();
  query = applyFilters(query, filters);

  if (select) {
    query = query.select();
  }

  const { data, error } = await query;

  if (error) {
    console.error("[SUPABASE DELETE ERROR]", table, error);
    throw new Error(`[${table}] ${error.message}`);
  }

  return data || [];
}