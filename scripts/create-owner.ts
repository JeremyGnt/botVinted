import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL;
const serviceRole = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
const email = process.env.OWNER_EMAIL?.toLocaleLowerCase();

if (!url || !serviceRole || !email) {
  throw new Error("SUPABASE_URL, SUPABASE_SECRET_KEY et OWNER_EMAIL sont requis");
}

const supabase = createClient(url, serviceRole, { auth: { persistSession: false } });
const { data: listed, error: listError } = await supabase.auth.admin.listUsers();
if (listError) throw listError;
let user = listed.users.find((candidate) => candidate.email?.toLocaleLowerCase() === email);
if (!user) {
  const { data, error } = await supabase.auth.admin.createUser({ email, email_confirm: true });
  if (error) throw error;
  user = data.user;
}
const { error: profileError } = await supabase.from("profiles").upsert({ id: user.id, email, is_owner: true });
if (profileError) throw profileError;
const { error: settingsError } = await supabase.from("user_settings").upsert({ owner_id: user.id });
if (settingsError) throw settingsError;
console.log(`Propriétaire prêt : ${email} (${user.id})`);
