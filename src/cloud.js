// Optional Supabase integration: cloud accounts (email + password) and cloud saves.
// Turned on by setting VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY at build time (see SUPABASE.md).
// Without them the game uses local IndexedDB accounts only.

const env = (import.meta && import.meta.env) || {};
const URL = env.VITE_SUPABASE_URL || '';
const KEY = env.VITE_SUPABASE_ANON_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY || '';

export const cloudEnabled = Boolean(URL && KEY);

let clientPromise = null;
// the Supabase library is only downloaded when cloud saves are configured
function client() {
  if (!cloudEnabled) return Promise.reject(new Error('Cloud saves are not configured.'));
  if (!clientPromise) {
    clientPromise = import('@supabase/supabase-js').then(({ createClient }) => createClient(URL, KEY, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: 'spacestar-auth' },
    }));
  }
  return clientPromise;
}

const cleanName = (s) => String(s || '').trim().slice(0, 24);

function toAccount(user) {
  const name = cleanName(user.user_metadata?.commander) || (user.email || 'Commander').split('@')[0];
  return { username: 'cloud:' + user.id, display: name, cloud: true, userId: user.id, email: user.email };
}

function friendly(error) {
  const m = error?.message || String(error);
  if (/Invalid login credentials/i.test(m)) return 'Wrong email or password.';
  if (/Email not confirmed/i.test(m)) return 'Please confirm your email first (check your inbox), then log in.';
  if (/already registered|already exists/i.test(m)) return 'That email already has an account. Log in instead.';
  if (/Password should be/i.test(m)) return m;
  if (/fetch|network/i.test(m)) return 'Could not reach the cloud server. Check your connection, or play as a guest.';
  return m;
}

export async function signUp(email, password, commander) {
  const name = cleanName(commander);
  if (!/^[A-Za-z0-9_\- ]{3,24}$/.test(name)) throw new Error('Commander name must be 3–24 letters, numbers, spaces, - or _.');
  const sb = await client();
  const { data, error } = await sb.auth.signUp({
    email: String(email).trim(), password,
    options: { data: { commander: name }, emailRedirectTo: location.origin + '/play/' },
  });
  if (error) throw new Error(friendly(error));
  if (!data.session) return { needsConfirm: true };
  return { account: toAccount(data.user) };
}

export async function signIn(email, password) {
  const sb = await client();
  const { data, error } = await sb.auth.signInWithPassword({ email: String(email).trim(), password });
  if (error) throw new Error(friendly(error));
  return toAccount(data.user);
}

export async function currentAccount() {
  if (!cloudEnabled) return null;
  try {
    const sb = await client();
    const { data } = await sb.auth.getSession();
    return data.session ? toAccount(data.session.user) : null;
  } catch {
    return null;
  }
}

export async function signOut() {
  if (!cloudEnabled) return;
  try { const sb = await client(); await sb.auth.signOut(); } catch { /* ignore */ }
}

export async function resetPassword(email) {
  const sb = await client();
  const { error } = await sb.auth.resetPasswordForEmail(String(email).trim(), { redirectTo: location.origin + '/play/' });
  if (error) throw new Error(friendly(error));
}

export async function loadCloudSave(account) {
  const sb = await client();
  const { data, error } = await sb.from('spacestar_saves').select('data, saved_at').eq('user_id', account.userId).maybeSingle();
  if (error) throw new Error(friendly(error));
  return data ? { data: data.data, savedAt: Number(data.saved_at) || 0 } : null;
}

export async function writeCloudSave(account, state) {
  const sb = await client();
  const row = { user_id: account.userId, commander: cleanName(account.display) || 'Commander', data: state, saved_at: state.savedAt || Date.now(), updated_at: new Date().toISOString() };
  const { error } = await sb.from('spacestar_saves').upsert(row, { onConflict: 'user_id' });
  if (error) throw new Error(friendly(error));
  // leaderboard row (public): only a few headline numbers
  const score = {
    user_id: account.userId, commander: row.commander,
    kills: state.stats?.kills || 0, waves: state.wavesRepelled || 0, ships: (state.ships || []).length, updated_at: row.updated_at,
  };
  await sb.from('spacestar_leaderboard').upsert(score, { onConflict: 'user_id' });
}

export async function deleteCloudSave(account) {
  const sb = await client();
  await sb.from('spacestar_saves').delete().eq('user_id', account.userId);
}

export async function leaderboard(limit = 20) {
  const sb = await client();
  const { data, error } = await sb.from('spacestar_leaderboard').select('commander, kills, waves, ships').order('kills', { ascending: false }).limit(limit);
  if (error) throw new Error(friendly(error));
  return data || [];
}
