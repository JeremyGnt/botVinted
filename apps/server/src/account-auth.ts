import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

export interface AuthIdentity {
  id: string;
  email: string;
}

export interface SignUpResult {
  identity: AuthIdentity;
  authenticated: boolean;
}

export interface AccountAuth {
  signIn(email: string, password: string): Promise<AuthIdentity>;
  signUp(email: string, password: string): Promise<SignUpResult>;
}

export class AccountAuthError extends Error {
  constructor(public code: "INVALID_CREDENTIALS" | "EMAIL_NOT_CONFIRMED" | "ACCOUNT_EXISTS" | "SIGNUP_DISABLED" | "AUTH_UNAVAILABLE") {
    super(code);
  }
}

function authError(error: { code?: string; message: string; status?: number } | null): AccountAuthError {
  const code = error?.code?.toLocaleLowerCase() ?? "";
  const message = error?.message.toLocaleLowerCase() ?? "";
  if (code.includes("email_not_confirmed") || message.includes("email not confirmed")) {
    return new AccountAuthError("EMAIL_NOT_CONFIRMED");
  }
  if (code.includes("invalid_credentials") || message.includes("invalid login credentials")) {
    return new AccountAuthError("INVALID_CREDENTIALS");
  }
  if (code.includes("user_already_exists") || message.includes("already registered")) {
    return new AccountAuthError("ACCOUNT_EXISTS");
  }
  if (code.includes("signup_disabled") || message.includes("signups not allowed")) {
    return new AccountAuthError("SIGNUP_DISABLED");
  }
  return new AccountAuthError("AUTH_UNAVAILABLE");
}

export class SupabaseAccountAuth implements AccountAuth {
  constructor(
    private readonly url: string,
    private readonly publishableKey: string,
    private readonly appUrl: string
  ) {}

  private client() {
    // A client per operation prevents one concurrent login from sharing auth
    // state with another request. Tokens never leave this backend process.
    return createClient(this.url, this.publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    });
  }

  async signIn(email: string, password: string): Promise<AuthIdentity> {
    const { data, error } = await this.client().auth.signInWithPassword({ email, password });
    if (error || !data.user?.email) throw authError(error);
    return { id: data.user.id, email: data.user.email.toLocaleLowerCase() };
  }

  async signUp(email: string, password: string): Promise<SignUpResult> {
    const { data, error } = await this.client().auth.signUp({
      email,
      password,
      options: { emailRedirectTo: this.appUrl }
    });
    if (error || !data.user?.email) throw authError(error);
    return {
      identity: { id: data.user.id, email: data.user.email.toLocaleLowerCase() },
      authenticated: Boolean(data.session)
    };
  }
}

interface MemoryAccount extends AuthIdentity {
  password: string;
  confirmed: boolean;
}

export class MemoryAccountAuth implements AccountAuth {
  private readonly accounts = new Map<string, MemoryAccount>();

  constructor(accounts: Array<AuthIdentity & { password: string; confirmed?: boolean }> = []) {
    for (const account of accounts) {
      this.accounts.set(account.email.toLocaleLowerCase(), { ...account, email: account.email.toLocaleLowerCase(), confirmed: account.confirmed ?? true });
    }
  }

  async signIn(email: string, password: string): Promise<AuthIdentity> {
    const account = this.accounts.get(email.toLocaleLowerCase());
    if (!account || account.password !== password) throw new AccountAuthError("INVALID_CREDENTIALS");
    if (!account.confirmed) throw new AccountAuthError("EMAIL_NOT_CONFIRMED");
    return { id: account.id, email: account.email };
  }

  async signUp(email: string, password: string): Promise<SignUpResult> {
    const normalizedEmail = email.toLocaleLowerCase();
    if (this.accounts.has(normalizedEmail)) throw new AccountAuthError("ACCOUNT_EXISTS");
    const identity = { id: randomUUID(), email: normalizedEmail };
    this.accounts.set(normalizedEmail, { ...identity, password, confirmed: true });
    return { identity, authenticated: true };
  }
}
