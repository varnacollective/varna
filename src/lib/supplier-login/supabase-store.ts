import "server-only";
import { z } from "zod/v4";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { StoredCode, SupplierLoginStore } from "./login";

const CodeRow = z.object({
  id: z.string(),
  code_hash: z.string(),
  salt: z.string(),
  created_at: z.string(),
  expires_at: z.string(),
  used_at: z.string().nullable(),
});

/** Where a login's codes and sessions live. The "invitation id" is the column `key`. */
export interface LoginTables {
  codes: string;
  sessions: string;
  key: string;
  useTry: string;
}

/** Supplier login (the default). */
export const SUPPLIER_TABLES: LoginTables = {
  codes: "supplier_login_codes",
  sessions: "supplier_sessions",
  key: "invitation_id",
  useTry: "supplier_login_use_try",
};

/** Hotel login, for the missing-emails link. */
export const HOTEL_TABLES: LoginTables = {
  codes: "hotel_login_codes",
  sessions: "hotel_sessions",
  key: "request_id",
  useTry: "hotel_login_use_try",
};

/** Login codes and sessions in Supabase (service role only). */
export class SupabaseLoginStore implements SupplierLoginStore {
  constructor(
    private readonly db: SupabaseClient,
    private readonly t: LoginTables = SUPPLIER_TABLES,
  ) {}

  async countCodesSince(invitationId: string, since: Date): Promise<number> {
    const { count, error } = await this.db
      .from(this.t.codes)
      .select("id", { count: "exact", head: true })
      .eq(this.t.key, invitationId)
      .gte("created_at", since.toISOString());
    if (error) throw new Error(`Counting login codes failed: ${error.message}`);
    return count ?? 0;
  }

  async latestCode(invitationId: string): Promise<StoredCode | null> {
    const { data, error } = await this.db
      .from(this.t.codes)
      .select("id, code_hash, salt, created_at, expires_at, used_at")
      .eq(this.t.key, invitationId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle<unknown>();
    if (error) throw new Error(`Reading the login code failed: ${error.message}`);
    if (!data) return null;
    const row = CodeRow.parse(data);
    return {
      id: row.id,
      codeHash: row.code_hash,
      salt: row.salt,
      createdAt: new Date(row.created_at),
      expiresAt: new Date(row.expires_at),
      usedAt: row.used_at ? new Date(row.used_at) : null,
    };
  }

  async countTriesSince(invitationId: string, since: Date): Promise<number> {
    const { data, error } = await this.db
      .from(this.t.codes)
      .select("tries")
      .eq(this.t.key, invitationId)
      .gte("created_at", since.toISOString())
      .overrideTypes<{ tries: number }[], { merge: false }>();
    if (error) throw new Error(`Counting login tries failed: ${error.message}`);
    return data.reduce((sum, row) => sum + row.tries, 0);
  }

  async insertCode(code: { invitationId: string; codeHash: string; salt: string; expiresAt: Date }): Promise<void> {
    const { error } = await this.db.from(this.t.codes).insert({
      [this.t.key]: code.invitationId,
      code_hash: code.codeHash,
      salt: code.salt,
      expires_at: code.expiresAt.toISOString(),
    });
    if (error) throw new Error(`Saving the login code failed: ${error.message}`);
  }

  async useTry(codeId: string, maxTries: number, now: Date): Promise<boolean> {
    const { data, error } = await this.db
      .rpc(this.t.useTry, { p_code_id: codeId, p_max_tries: maxTries, p_now: now.toISOString() })
      .overrideTypes<unknown, { merge: false }>();
    if (error) throw new Error(`Counting a login try failed: ${error.message}`);
    return data === true;
  }

  async markUsed(codeId: string, now: Date): Promise<boolean> {
    const { data, error } = await this.db
      .from(this.t.codes)
      .update({ used_at: now.toISOString() })
      .eq("id", codeId)
      .is("used_at", null)
      .select("id")
      .overrideTypes<{ id: string }[], { merge: false }>();
    if (error) throw new Error(`Marking the login code used failed: ${error.message}`);
    return data.length === 1;
  }

  async insertSession(session: { invitationId: string; tokenHash: string; expiresAt: Date }): Promise<void> {
    const { error } = await this.db.from(this.t.sessions).insert({
      [this.t.key]: session.invitationId,
      token_hash: session.tokenHash,
      expires_at: session.expiresAt.toISOString(),
    });
    if (error) throw new Error(`Saving the session failed: ${error.message}`);
  }

  async deleteSession(invitationId: string, tokenHash: string): Promise<void> {
    const { error } = await this.db
      .from(this.t.sessions)
      .delete()
      .eq(this.t.key, invitationId)
      .eq("token_hash", tokenHash);
    if (error) throw new Error(`Ending the session failed: ${error.message}`);
  }

  async hasSession(invitationId: string, tokenHash: string, now: Date): Promise<boolean> {
    const { data, error } = await this.db
      .from(this.t.sessions)
      .select("id")
      .eq(this.t.key, invitationId)
      .eq("token_hash", tokenHash)
      .gt("expires_at", now.toISOString())
      .limit(1)
      .overrideTypes<{ id: string }[], { merge: false }>();
    if (error) throw new Error(`Reading the session failed: ${error.message}`);
    return data.length === 1;
  }
}
