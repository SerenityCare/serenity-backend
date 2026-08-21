import { supabase } from "../config/db.js";

export async function optionalCareUser(req, res, next) {
  const authorization = req.get("authorization") || "";
  if (!authorization) return next();
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return res.status(401).json({ error: "Invalid authorization header" });
  }
  const { data, error } = await supabase.auth.getUser(match[1]);
  if (error || !data?.user) {
    return res.status(401).json({ error: "Authentication required" });
  }
  req.authUser = data.user;
  return next();
}
