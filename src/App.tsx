import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent, ReactNode, CSSProperties } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  CalendarDays, Check, CheckCircle2, ChevronRight, Circle, ClipboardList, Clock3,
  Copy, Home, ListChecks, LoaderCircle, LogOut, Plus, ShoppingBasket, Sparkles,
  Users, X, Trash2, Pencil, ArrowRight, AlertCircle, RefreshCw, Mail, ChevronLeft, Settings, ImagePlus, Palette,
} from 'lucide-react';
import { isSupabaseConfigured, supabase } from './supabase';

type Tab = 'home' | 'calendar' | 'shopping' | 'tasks' | 'family' | 'settings';
type ShoppingItem = {
  id: string; household_id: string; name: string; quantity: string | null;
  is_bought: boolean; created_at: string; created_by: string;
};
type Appointment = {
  id: string; household_id: string; title: string; starts_on: string; ends_on?: string | null;
  starts_at: string | null; assigned_to: string | null; created_at: string;
};
type Task = {
  id: string; household_id: string; title: string; due_on: string | null;
  assigned_to: string | null; is_done: boolean; created_at: string;
};
type Member = { id: string; name: string; role: 'owner' | 'member' };
type Household = { id: string; name: string; invite_code: string };
type EntryKind = 'shopping' | 'appointment' | 'task';
type Entry = ShoppingItem | Appointment | Task;

const nav: { id: Tab; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Početna', icon: Home },
  { id: 'calendar', label: 'Termini', icon: CalendarDays },
  { id: 'shopping', label: 'Kupovina', icon: ShoppingBasket },
  { id: 'tasks', label: 'Zadaci', icon: ListChecks },
  { id: 'family', label: 'Porodica', icon: Users },
  { id: 'settings', label: 'Postavke', icon: Settings },
];

const todayISO = () => {
  const d = new Date();
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
};

const defaultFamilyLogo = '/family-heart-logo.webp';

const formatDate = (value: string) => {
  const date = new Date(value + 'T12:00:00');
  const weekdays = ['nedjelja', 'ponedjeljak', 'utorak', 'srijeda', 'četvrtak', 'petak', 'subota'];
  const months = ['januar', 'februar', 'mart', 'april', 'maj', 'juni', 'juli', 'august', 'septembar', 'oktobar', 'novembar', 'decembar'];
  return `${weekdays[date.getDay()]}, ${date.getDate()}. ${months[date.getMonth()]}`;
};

const friendlyError = (error: unknown) =>
  error instanceof Error ? error.message : 'Došlo je do greške. Pokušaj ponovo.';

function ConnectedApp() {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [household, setHousehold] = useState<Household | null>(null);
  const [householdLoading, setHouseholdLoading] = useState(false);
  const [dataLoading, setDataLoading] = useState(false);
  const [tab, setTab] = useState<Tab>('home');
  const [items, setItems] = useState<ShoppingItem[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [notice, setNotice] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [familyLogo, setFamilyLogo] = useState(() => localStorage.getItem('zajedno-family-logo') || defaultFamilyLogo);
  const [familyColor, setFamilyColor] = useState(() => localStorage.getItem('zajedno-family-color') || '#7958d8');
  const [dialog, setDialog] = useState<{ kind: EntryKind; entry?: Entry } | null>(null);
  const db = supabase;

  useEffect(() => {
    if (!db) {
      setAuthLoading(false);
      return;
    }
    let active = true;
    db.auth.getSession().then(({ data }) => {
      if (active) {
        setUser(data.session?.user ?? null);
        setAuthLoading(false);
      }
    });
    const { data: listener } = db.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      setAuthLoading(false);
      setHousehold(null);
      setItems([]);
      setAppointments([]);
      setTasks([]);
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [db]);

  const loadHousehold = useCallback(async (userId: string) => {
    if (!db) return;
    setHouseholdLoading(true);
    setErrorMessage('');
    try {
      const { data: memberRow, error: memberError } = await db
        .from('household_members')
        .select('household_id')
        .eq('user_id', userId)
        .limit(1)
        .maybeSingle();
      if (memberError) throw memberError;
      if (!memberRow) {
        setHousehold(null);
        setMembers([]);
        return;
      }
      const { data, error } = await db
        .from('households')
        .select('id, name, invite_code')
        .eq('id', memberRow.household_id)
        .single();
      if (error) throw error;
      setHousehold(data as Household);
    } catch (error) {
      setErrorMessage(friendlyError(error));
    } finally {
      setHouseholdLoading(false);
    }
  }, [db]);

  useEffect(() => {
    if (user) void loadHousehold(user.id);
    else {
      setHousehold(null);
      setHouseholdLoading(false);
    }
  }, [user, loadHousehold]);

  const loadData = useCallback(async (householdId: string) => {
    if (!db) return;
    setDataLoading(true);
    setErrorMessage('');
    try {
      const [shoppingResult, appointmentResult, taskResult, memberResult] = await Promise.all([
        db.from('shopping_items').select('*').eq('household_id', householdId).order('is_bought', { ascending: true }).order('created_at', { ascending: false }),
        db.from('appointments').select('*').eq('household_id', householdId).order('starts_on', { ascending: true }).order('starts_at', { ascending: true }),
        db.from('tasks').select('*').eq('household_id', householdId).order('is_done', { ascending: true }).order('due_on', { ascending: true, nullsFirst: false }).order('created_at', { ascending: false }),
        db.from('household_members').select('user_id, role, profiles(display_name)').eq('household_id', householdId),
      ]);
      if (shoppingResult.error) throw shoppingResult.error;
      if (appointmentResult.error) throw appointmentResult.error;
      if (taskResult.error) throw taskResult.error;
      if (memberResult.error) throw memberResult.error;
      setItems((shoppingResult.data ?? []) as ShoppingItem[]);
      setAppointments((appointmentResult.data ?? []) as Appointment[]);
      setTasks((taskResult.data ?? []) as Task[]);
      setMembers((memberResult.data ?? []).map((row: { user_id: string; role: 'owner' | 'member'; profiles: { display_name: string } | { display_name: string }[] | null }) => {
        const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
        return { id: row.user_id, name: profile?.display_name || 'Član porodice', role: row.role };
      }).sort((a, b) => a.role === 'owner' ? -1 : b.role === 'owner' ? 1 : a.name.localeCompare(b.name, 'bs')));
    } catch (error) {
      setErrorMessage(friendlyError(error));
    } finally {
      setDataLoading(false);
    }
  }, [db]);

  useEffect(() => {
    if (!household) return;
    void loadData(household.id);
    if (!db) return;
    const channel = db.channel('family-' + household.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shopping_items', filter: 'household_id=eq.' + household.id }, () => void loadData(household.id))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'appointments', filter: 'household_id=eq.' + household.id }, () => void loadData(household.id))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks', filter: 'household_id=eq.' + household.id }, () => void loadData(household.id))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'household_members', filter: 'household_id=eq.' + household.id }, () => void loadData(household.id))
      .subscribe();
    return () => { void db.removeChannel(channel); };
  }, [household, db, loadData]);

  const showNotice = (message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(''), 2800);
  };

  const createHousehold = async (name: string, displayName: string) => {
    if (!db || !user) return;
    const { data, error } = await db.rpc('create_household', {
      p_name: name, p_display_name: displayName,
    });
    if (error) throw error;
    await loadHousehold(user.id);
    showNotice('Porodica je napravljena.');
    return data;
  };

  const joinHousehold = async (code: string, displayName: string) => {
    if (!db || !user) return;
    const { error } = await db.rpc('join_household', {
      p_invite_code: code, p_display_name: displayName,
    });
    if (error) throw error;
    await loadHousehold(user.id);
    showNotice('Pridružio/la si se porodici.');
  };

  const handleSignOut = async () => {
    if (!db) return;
    await db.auth.signOut();
    setHousehold(null);
  };

  const submitEntry = async (kind: EntryKind, payload: Record<string, string | boolean | null>, entry?: Entry) => {
    if (!db || !household || !user) return;
    setErrorMessage('');
    try {
      if (kind === 'shopping') {
        const row = {
          household_id: household.id,
          name: String(payload.name || '').trim(),
          quantity: String(payload.quantity || '').trim() || null,
          created_by: user.id,
        };
        if (entry) {
          const { error } = await db.from('shopping_items').update({ name: row.name, quantity: row.quantity }).eq('id', entry.id);
          if (error) throw error;
        } else {
          const { error } = await db.from('shopping_items').insert(row);
          if (error) throw error;
        }
      } else if (kind === 'appointment') {
        const row = {
          household_id: household.id,
          title: String(payload.title || '').trim(),
          starts_on: String(payload.starts_on || ''),
          ends_on: String(payload.ends_on || payload.starts_on || ''),
          starts_at: String(payload.starts_at || '') || null,
          assigned_to: String(payload.assigned_to || '') || null,
          created_by: user.id,
        };
        if (entry) {
          const { error } = await db.from('appointments').update(row).eq('id', entry.id);
          if (error) throw error;
        } else {
          const { error } = await db.from('appointments').insert(row);
          if (error) throw error;
        }
      } else {
        const row = {
          household_id: household.id,
          title: String(payload.title || '').trim(),
          due_on: String(payload.due_on || '') || null,
          assigned_to: String(payload.assigned_to || '') || null,
          created_by: user.id,
        };
        if (entry) {
          const { error } = await db.from('tasks').update(row).eq('id', entry.id);
          if (error) throw error;
        } else {
          const { error } = await db.from('tasks').insert(row);
          if (error) throw error;
        }
      }
      setDialog(null);
      showNotice(entry ? 'Izmjene su sačuvane.' : 'Dodano je.');
      await loadData(household.id);
    } catch (error) {
      setErrorMessage(friendlyError(error));
    }
  };

  const deleteEntry = async (kind: EntryKind, id: string) => {
    if (!db || !household) return;
    const table = kind === 'shopping' ? 'shopping_items' : kind === 'appointment' ? 'appointments' : 'tasks';
    const { error } = await db.from(table).delete().eq('id', id).eq('household_id', household.id);
    if (error) setErrorMessage(friendlyError(error));
    else {
      showNotice('Stavka je obrisana.');
      await loadData(household.id);
    }
  };

  const toggleShopping = async (item: ShoppingItem) => {
    if (!db || !household) return;
    const { error } = await db.from('shopping_items').update({ is_bought: !item.is_bought }).eq('id', item.id).eq('household_id', household.id);
    if (error) setErrorMessage(friendlyError(error));
    else await loadData(household.id);
  };

  const toggleTask = async (task: Task) => {
    if (!db || !household) return;
    const { error } = await db.from('tasks').update({ is_done: !task.is_done }).eq('id', task.id).eq('household_id', household.id);
    if (error) setErrorMessage(friendlyError(error));
    else await loadData(household.id);
  };

  const memberName = (id: string | null) => members.find((member) => member.id === id)?.name ?? '';
  const pendingTasks = useMemo(() => tasks.filter((task) => !task.is_done), [tasks]);
  const openItems = useMemo(() => items.filter((item) => !item.is_bought), [items]);
  const upcoming = useMemo(() => appointments.filter((appointment) => (appointment.ends_on || appointment.starts_on) >= todayISO()).slice(0, 3), [appointments]);

  if (!isSupabaseConfigured || !db) return <SetupConfig />;
  if (authLoading) return <FullScreenLoading label="Učitavam aplikaciju…" />;
  if (!user) return <AuthScreen />;
  if (householdLoading) return <FullScreenLoading label="Učitavam porodični prostor…" />;
  if (!household) return <FamilySetup onCreate={createHousehold} onJoin={joinHousehold} error={errorMessage} />;
  if (dataLoading && !items.length && !appointments.length && !tasks.length) {
    return <FullScreenLoading label="Učitavam vaše podatke…" />;
  }

  return (
    <div className="app-shell" style={{ '--purple': familyColor, '--purple-dark': familyColor } as CSSProperties}>
      <aside className="sidebar">
        <Brand logo={familyLogo} />
        <div className="sidebar-family"><div className="family-avatar"><Home size={18} /></div><div><span>Porodični prostor</span><strong>{household.name}</strong></div></div>
        <nav className="side-nav" aria-label="Glavna navigacija">
          {nav.map((item) => <NavButton key={item.id} item={item} active={tab === item.id} onClick={() => setTab(item.id)} />)}
        </nav>
        <div className="sidebar-bottom">
          <div className="privacy-note"><span className="privacy-dot" />Podaci su vidljivi samo članovima vaše porodice.</div>
          <button className="account-button" onClick={handleSignOut}><span className="account-avatar">{(user.email?.[0] || 'P').toUpperCase()}</span><span className="account-info"><strong>{user.email}</strong><small>Odjava</small></span><LogOut size={17} /></button>
        </div>
      </aside>

      <main className="main-area">
        <header className="mobile-header">
          <Brand compact logo={familyLogo} />
          <button className="mobile-user" onClick={handleSignOut} aria-label="Odjava">{(user.email?.[0] || 'P').toUpperCase()}</button>
        </header>
        <div className="content-wrap">
          <div className="page-topline">
            <div><p className="eyebrow">{formatDate(todayISO())}</p><h1>{tabTitle(tab)}</h1></div>
          {tab !== 'home' && tab !== 'family' && tab !== 'settings' && <button className="button button-primary top-add" onClick={() => setDialog({ kind: tab === 'shopping' ? 'shopping' : tab === 'tasks' ? 'task' : 'appointment' })}><Plus size={18} />{tab === 'shopping' ? 'Dodaj namirnicu' : tab === 'tasks' ? 'Novi zadatak' : 'Novi termin'}</button>}
          </div>
          {errorMessage && <div className="alert alert-error"><AlertCircle size={18} /><span>{errorMessage}</span><button onClick={() => household && void loadData(household.id)} aria-label="Pokušaj ponovo"><RefreshCw size={16} /></button></div>}
          {notice && <div className="toast"><CheckCircle2 size={17} />{notice}</div>}
          {dataLoading && <div className="sync-status"><span className="tiny-spinner" />Sinhronizujem podatke…</div>}
          {tab === 'home' && <HomeView appointments={upcoming} items={openItems} tasks={pendingTasks} memberName={memberName} onNavigate={setTab} onAdd={(kind) => setDialog({ kind })} />}
          {tab === 'calendar' && <CalendarView appointments={appointments} memberName={memberName} onAdd={() => setDialog({ kind: 'appointment' })} onEdit={(entry) => setDialog({ kind: 'appointment', entry })} onDelete={(id) => void deleteEntry('appointment', id)} />}
          {tab === 'shopping' && <ShoppingView items={items} onAdd={() => setDialog({ kind: 'shopping' })} onEdit={(entry) => setDialog({ kind: 'shopping', entry })} onDelete={(id) => void deleteEntry('shopping', id)} onToggle={(entry) => void toggleShopping(entry)} />}
          {tab === 'tasks' && <TasksView tasks={tasks} memberName={memberName} onAdd={() => setDialog({ kind: 'task' })} onEdit={(entry) => setDialog({ kind: 'task', entry })} onDelete={(id) => void deleteEntry('task', id)} onToggle={(entry) => void toggleTask(entry)} />}
          {tab === 'family' && <FamilyView household={household} members={members} email={user.email || ''} onSignOut={handleSignOut} onRefresh={() => void loadData(household.id)} />}
          {tab === 'settings' && <SettingsView logo={familyLogo} color={familyColor} email={user.email || ''} onLogo={setFamilyLogo} onColor={setFamilyColor} onFamily={() => setTab('family')} onSignOut={handleSignOut} />}
        </div>
      </main>

      <nav className="bottom-nav" aria-label="Navigacija">
        {nav.map((item) => <NavButton key={item.id} item={item} active={tab === item.id} onClick={() => setTab(item.id)} compact />)}
      </nav>
      {dialog && <EntryDialog kind={dialog.kind} entry={dialog.entry} members={members} onClose={() => setDialog(null)} onSave={(payload) => submitEntry(dialog.kind, payload, dialog.entry)} />}
    </div>
  );
}

function addDaysISO(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

type DemoData = {
  items: ShoppingItem[];
  appointments: Appointment[];
  tasks: Task[];
  members: Member[];
};

const demoHousehold: Household = {
  id: 'local-household',
  name: 'Naša porodica',
  invite_code: '',
};

function makeDemoId() {
  return globalThis.crypto?.randomUUID?.() || 'local-' + Date.now() + '-' + Math.random().toString(16).slice(2);
}

function createStarterData(): DemoData {
  const createdAt = new Date().toISOString();
  return {
    items: [
      { id: 'starter-item-bread', household_id: demoHousehold.id, name: 'Hljeb', quantity: '1 kom', is_bought: false, created_at: createdAt, created_by: 'local-self' },
      { id: 'starter-item-milk', household_id: demoHousehold.id, name: 'Mlijeko', quantity: '2 l', is_bought: false, created_at: createdAt, created_by: 'local-self' },
      { id: 'starter-item-apples', household_id: demoHousehold.id, name: 'Jabuke', quantity: '1 kg', is_bought: true, created_at: createdAt, created_by: 'local-self' },
    ],
    appointments: [
      { id: 'starter-appointment-walk', household_id: demoHousehold.id, title: 'Porodična šetnja', starts_on: addDaysISO(2), starts_at: '10:00', assigned_to: null, created_at: createdAt },
      { id: 'starter-appointment-plan', household_id: demoHousehold.id, title: 'Dogovor za vikend', starts_on: addDaysISO(4), starts_at: '18:00', assigned_to: 'local-member', created_at: createdAt },
    ],
    tasks: [
      { id: 'starter-task-shop', household_id: demoHousehold.id, title: 'Dopuniti listu za kupovinu', due_on: addDaysISO(1), assigned_to: 'local-member', is_done: false, created_at: createdAt },
      { id: 'starter-task-calendar', household_id: demoHousehold.id, title: 'Pregledati porodični kalendar', due_on: null, assigned_to: null, is_done: false, created_at: createdAt },
    ],
    members: [
      { id: 'local-self', name: 'Ja', role: 'owner' },
      { id: 'local-member', name: 'Član porodice', role: 'member' },
    ],
  };
}

function readDemoData(): DemoData {
  try {
    const saved = window.localStorage.getItem('zajedno-local-demo-v1');
    if (saved) {
      const parsed = JSON.parse(saved) as Partial<DemoData>;
      if (Array.isArray(parsed.items) && Array.isArray(parsed.appointments) && Array.isArray(parsed.tasks) && Array.isArray(parsed.members)) {
        return parsed as DemoData;
      }
    }
  } catch {
    // Invalid local demo data is replaced with the starter example.
  }
  return createStarterData();
}

function App() {
  if (!isSupabaseConfigured || !supabase) return <LocalDemoApp />;
  return <ConnectedApp />;
}

function LocalDemoApp() {
  const [data, setData] = useState<DemoData>(() => readDemoData());
  const [tab, setTab] = useState<Tab>('home');
  const [notice, setNotice] = useState('');
  const [familyLogo, setFamilyLogo] = useState(() => localStorage.getItem('zajedno-family-logo') || defaultFamilyLogo);
  const [familyColor, setFamilyColor] = useState(() => localStorage.getItem('zajedno-family-color') || '#7958d8');
  const [dialog, setDialog] = useState<{ kind: EntryKind; entry?: Entry } | null>(null);
  const items = data.items;
  const appointments = data.appointments.filter((item) => (item.ends_on || item.starts_on) >= todayISO()).sort((a, b) => a.starts_on.localeCompare(b.starts_on) || (a.starts_at || '').localeCompare(b.starts_at || ''));
  const tasks = data.tasks;
  const members = data.members;
  const showNotice = (message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(''), 2600);
  };

  useEffect(() => {
    try {
      window.localStorage.setItem('zajedno-local-demo-v1', JSON.stringify(data));
    } catch {
      setNotice('Preglednik nije mogao sačuvati promjene.');
    }
  }, [data]);

  const memberName = (id: string | null) => members.find((member) => member.id === id)?.name ?? '';
  const openItems = items.filter((item) => !item.is_bought);
  const pendingTasks = tasks.filter((task) => !task.is_done);

  const saveEntry = async (kind: EntryKind, payload: Record<string, string | boolean | null>, entry?: Entry) => {
    const now = new Date().toISOString();
    setData((current) => {
      if (kind === 'shopping') {
        if (entry) return { ...current, items: current.items.map((item) => item.id === entry.id ? { ...item, name: String(payload.name || '').trim(), quantity: String(payload.quantity || '').trim() || null } : item) };
        const item: ShoppingItem = { id: makeDemoId(), household_id: demoHousehold.id, name: String(payload.name || '').trim(), quantity: String(payload.quantity || '').trim() || null, is_bought: false, created_at: now, created_by: 'local-self' };
        return { ...current, items: [item, ...current.items] };
      }
      if (kind === 'appointment') {
        const value = { title: String(payload.title || '').trim(), starts_on: String(payload.starts_on || ''), ends_on: String(payload.ends_on || payload.starts_on || ''), starts_at: String(payload.starts_at || '') || null, assigned_to: String(payload.assigned_to || '') || null };
        if (entry) return { ...current, appointments: current.appointments.map((item) => item.id === entry.id ? { ...item, ...value } : item) };
        const appointment: Appointment = { id: makeDemoId(), household_id: demoHousehold.id, ...value, created_at: now };
        return { ...current, appointments: [...current.appointments, appointment] };
      }
      const value = { title: String(payload.title || '').trim(), due_on: String(payload.due_on || '') || null, assigned_to: String(payload.assigned_to || '') || null };
      if (entry) return { ...current, tasks: current.tasks.map((item) => item.id === entry.id ? { ...item, ...value } : item) };
      const task: Task = { id: makeDemoId(), household_id: demoHousehold.id, ...value, is_done: false, created_at: now };
      return { ...current, tasks: [task, ...current.tasks] };
    });
    setDialog(null);
    showNotice(entry ? 'Izmjene su sačuvane na ovom uređaju.' : 'Dodano je na ovom uređaju.');
  };

  const deleteEntry = (kind: EntryKind, id: string) => {
    if (!window.confirm('Želiš li obrisati ovu stavku?')) return;
    setData((current) => kind === 'shopping'
      ? { ...current, items: current.items.filter((item) => item.id !== id) }
      : kind === 'appointment'
        ? { ...current, appointments: current.appointments.filter((item) => item.id !== id) }
        : { ...current, tasks: current.tasks.filter((item) => item.id !== id) });
    showNotice('Stavka je obrisana.');
  };

  const toggleShopping = (item: ShoppingItem) => setData((current) => ({
    ...current, items: current.items.map((row) => row.id === item.id ? { ...row, is_bought: !row.is_bought } : row),
  }));
  const toggleTask = (task: Task) => setData((current) => ({
    ...current, tasks: current.tasks.map((row) => row.id === task.id ? { ...row, is_done: !row.is_done } : row),
  }));
  return (
    <div className="app-shell local-app-shell" style={{ '--purple': familyColor, '--purple-dark': familyColor } as CSSProperties}>
      <aside className="sidebar">
        <Brand logo={familyLogo} />
        <div className="sidebar-family"><div className="family-avatar"><Home size={18} /></div><div><span>Porodični prostor</span><strong>{demoHousehold.name}</strong></div></div>
        <nav className="side-nav" aria-label="Glavna navigacija">
          {nav.map((item) => <NavButton key={item.id} item={item} active={tab === item.id} onClick={() => setTab(item.id)} />)}
        </nav>
        <div className="sidebar-bottom">
          <div className="privacy-note"><span className="privacy-dot" />Porodični planer</div>
          <div className="local-account"><span className="account-avatar">P</span><span className="account-info"><strong>{demoHousehold.name}</strong><small>Porodični prostor</small></span></div>
        </div>
      </aside>

      <main className="main-area">
        <header className="mobile-header">
          <Brand compact logo={familyLogo} />
          <span className="mobile-local-badge" aria-hidden="true" />
        </header>
        <div className="content-wrap">
          <div className="page-topline">
            <div><p className="eyebrow">{formatDate(todayISO())}</p><h1>{tabTitle(tab)}</h1></div>
            {tab !== 'home' && tab !== 'family' && tab !== 'settings' && <button className="button button-primary top-add" onClick={() => setDialog({ kind: tab === 'shopping' ? 'shopping' : tab === 'tasks' ? 'task' : 'appointment' })}><Plus size={18} />{tab === 'shopping' ? 'Dodaj namirnicu' : tab === 'tasks' ? 'Novi zadatak' : 'Novi termin'}</button>}
          </div>
          {tab === 'home' && <div className="local-mode-banner"><span className="local-mode-icon"><AlertCircle size={18} /></span><div><strong>Lokalni pregled</strong><span>Podaci iz ovog lokalnog prikaza ostaju u ovom pregledniku. Kada se aplikacija otvori s Supabase postavkama, podaci se dijele online.</span></div></div>}
          {notice && <div className="toast"><CheckCircle2 size={17} />{notice}</div>}
          {tab === 'home' && <HomeView appointments={appointments.slice(0, 3)} items={openItems} tasks={pendingTasks} memberName={memberName} onNavigate={setTab} onAdd={(kind) => setDialog({ kind })} />}
          {tab === 'calendar' && <CalendarView appointments={appointments} memberName={memberName} onAdd={() => setDialog({ kind: 'appointment' })} onEdit={(entry) => setDialog({ kind: 'appointment', entry })} onDelete={(id) => deleteEntry('appointment', id)} />}
          {tab === 'shopping' && <ShoppingView items={items} onAdd={() => setDialog({ kind: 'shopping' })} onEdit={(entry) => setDialog({ kind: 'shopping', entry })} onDelete={(id) => deleteEntry('shopping', id)} onToggle={toggleShopping} />}
          {tab === 'tasks' && <TasksView tasks={tasks} memberName={memberName} onAdd={() => setDialog({ kind: 'task' })} onEdit={(entry) => setDialog({ kind: 'task', entry })} onDelete={(id) => deleteEntry('task', id)} onToggle={toggleTask} />}
          {tab === 'family' && <LocalFamilyView data={data} />}
          {tab === 'settings' && <SettingsView logo={familyLogo} color={familyColor} email="Lokalni pregled" onLogo={setFamilyLogo} onColor={setFamilyColor} onFamily={() => setTab('family')} />}
        </div>
      </main>

      <nav className="bottom-nav" aria-label="Navigacija">
        {nav.map((item) => <NavButton key={item.id} item={item} active={tab === item.id} onClick={() => setTab(item.id)} compact />)}
      </nav>
      {dialog && <EntryDialog kind={dialog.kind} entry={dialog.entry} members={members} onClose={() => setDialog(null)} onSave={(payload) => saveEntry(dialog.kind, payload, dialog.entry)} />}
    </div>
  );
}

function LocalFamilyView({ data }: { data: DemoData }) {
  return <div className="family-page">
    <section className="family-hero"><div className="family-hero-icon"><Users size={24} /></div><div><span className="eyebrow">Porodični prostor</span><h2>{demoHousehold.name}</h2><p>Članovi i zajednički porodični planovi.</p></div></section>
    <div className="family-columns">
      <section className="surface-card family-members-card"><div className="section-head"><div><h3>Članovi porodice</h3><p>Osobe u ovom prostoru.</p></div></div>
        <div className="member-list">{data.members.map((member, index) => <div className="member-row" key={member.id}><span className={'member-avatar member-color-' + (index % 4)}>{member.name.slice(0, 1).toUpperCase()}</span><div><strong>{member.name}</strong><span>{member.role === 'owner' ? 'Vlasnik prostora' : 'Član porodice'}</span></div></div>)}</div>
      </section>
    </div>
  </div>;
}

function tabTitle(tab: Tab) {
  return ({ home: 'Dobar dan!', calendar: 'Porodični termini', shopping: 'Lista za kupovinu', tasks: 'Zadaci', family: 'Naša porodica', settings: 'Postavke porodice' })[tab];
}

function Brand({ compact = false, logo = '' }: { compact?: boolean; logo?: string }) {
  return <div className={'brand' + (compact ? ' brand-compact' : '')}>{logo ? <img className="brand-logo" src={logo} alt="Porodični logo" /> : <div className="brand-mark"><span className="brand-heart">♥</span><span className="brand-person brand-person-one" /><span className="brand-person brand-person-two" /></div>}<span>Zajedno</span></div>;
}

function NavButton({ item, active, onClick, compact = false }: { item: typeof nav[number]; active: boolean; onClick: () => void; compact?: boolean }) {
  const Icon = item.icon;
  return <button className={'nav-button' + (active ? ' active' : '') + (compact ? ' compact' : '')} onClick={onClick}><Icon size={20} strokeWidth={active ? 2.3 : 1.8} /><span>{item.label}</span></button>;
}

function FullScreenLoading({ label }: { label: string }) {
  return <div className="center-screen"><div className="loading-mark"><LoaderCircle className="spin" size={27} /></div><strong>{label}</strong><span>Sačekaj trenutak.</span></div>;
}

function SetupConfig() {
  return <div className="center-screen config-screen"><div className="loading-mark"><Sparkles size={25} /></div><h1>Još jedan mali korak</h1><p>Aplikaciju treba povezati sa Supabase projektom prije prijave i sinhronizacije.</p><div className="config-card"><strong>Dodaj ove vrijednosti u .env.local:</strong><code>VITE_SUPABASE_URL=…</code><code>VITE_SUPABASE_ANON_KEY=…</code><small>Detaljni koraci su u README.md. Koristi samo javni anon/publishable ključ, nikad service-role ključ.</small></div></div>;
}

function AuthScreen() {
  const [mode, setMode] = useState<'login' | 'signup'>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true); setError(''); setMessage('');
    try {
      if (mode === 'signup') {
        const { data, error: authError } = await supabase.auth.signUp({ email, password });
        if (authError) throw authError;
        if (!data.session) setMessage('Provjeri email i potvrdi račun, pa se prijavi.');
      } else {
        const { error: authError } = await supabase.auth.signInWithPassword({ email, password });
        if (authError) throw authError;
      }
    } catch (err) {
      setError(friendlyError(err));
    } finally { setBusy(false); }
  };
  return <div className="auth-layout">
    <div className="auth-intro"><Brand /><div className="auth-copy"><span className="tag"><Sparkles size={15} />Porodični planer</span><h1>Manje dogovaranja.<br /><em>Više vremena zajedno.</em></h1><p>Termini, kupovina i zadaci na jednom mjestu — uvijek usklađeni za sve članove porodice.</p><div className="auth-points"><span><Check size={17} /> Jednostavno za cijelu porodicu</span><span><Check size={17} /> Dijeljeno između vaših uređaja</span><span><Check size={17} /> Bez fotografija i osjetljivih dokumenata</span></div></div><div className="auth-foot">Napravljen za svakodnevni porodični život.</div></div>
    <div className="auth-form-side"><form className="auth-card" onSubmit={(event) => void submit(event)}>
      <div className="auth-card-icon"><Users size={21} /></div><h2>{mode === 'signup' ? 'Napravi svoj račun' : 'Dobro došao/la nazad'}</h2><p>{mode === 'signup' ? 'Zatim napravi porodični prostor ili se pridruži postojećem.' : 'Prijavi se da otvoriš porodični prostor.'}</p>
      <label>Email adresa<input type="email" autoComplete="email" placeholder="ime@email.com" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
      <label>Lozinka<input type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} placeholder="Najmanje 6 znakova" value={password} onChange={(e) => setPassword(e.target.value)} minLength={6} required /></label>
      {error && <div className="inline-error"><AlertCircle size={16} />{error}</div>}
      {message && <div className="inline-success"><Mail size={16} />{message}</div>}
      <button className="button button-primary full-button" disabled={busy}>{busy ? <LoaderCircle className="spin" size={18} /> : null}{mode === 'signup' ? 'Napravi račun' : 'Prijavi se'}<ArrowRight size={17} /></button>
      <div className="auth-switch">{mode === 'signup' ? 'Već imaš račun?' : 'Još nemaš račun?'} <button type="button" onClick={() => { setMode(mode === 'signup' ? 'login' : 'signup'); setError(''); setMessage(''); }}>{mode === 'signup' ? 'Prijavi se' : 'Napravi račun'}</button></div>
      <div className="auth-security"><span className="privacy-dot" />Podaci se čuvaju u zaštićenom porodičnom prostoru.</div>
    </form></div>
  </div>;
}

function FamilySetup({ onCreate, onJoin, error }: { onCreate: (name: string, displayName: string) => Promise<unknown>; onJoin: (code: string, displayName: string) => Promise<void>; error: string }) {
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [familyName, setFamilyName] = useState('Naša porodica');
  const [displayName, setDisplayName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState('');
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setLocalError('');
    try {
      if (mode === 'create') await onCreate(familyName.trim() || 'Naša porodica', displayName.trim());
      else await onJoin(inviteCode.trim(), displayName.trim());
    } catch (err) { setLocalError(friendlyError(err)); }
    finally { setBusy(false); }
  };
  return <div className="onboarding">
    <Brand compact />
    <div className="onboard-card"><div className="onboard-illustration"><div className="illus-home"><Home size={29} /></div><div className="illus-person p1">A</div><div className="illus-person p2">M</div><div className="illus-spark"><Sparkles size={16} /></div></div>
      <span className="eyebrow">Vaš mali zajednički prostor</span><h1>{mode === 'create' ? 'Počnimo od vaše porodice' : 'Pridruži se porodici'}</h1><p className="onboard-lead">Jednostavan pregled termina, kupovine i zadataka koji su važni svima.</p>
      <div className="segmented"><button className={mode === 'create' ? 'selected' : ''} onClick={() => { setMode('create'); setLocalError(''); }}>Napravi prostor</button><button className={mode === 'join' ? 'selected' : ''} onClick={() => { setMode('join'); setLocalError(''); }}>Imam pozivni kod</button></div>
      <form onSubmit={(event) => void submit(event)} className="onboard-form">
        <label>Tvoje ime<input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Kako da te zovemo?" maxLength={40} required /></label>
        {mode === 'create' ? <label>Naziv porodice<input value={familyName} onChange={(e) => setFamilyName(e.target.value)} maxLength={50} required /></label> : <label>Pozivni kod<input value={inviteCode} onChange={(e) => setInviteCode(e.target.value.toUpperCase())} placeholder="Npr. A18C4F92D6B0735E" maxLength={16} required /></label>}
        {(localError || error) && <div className="inline-error"><AlertCircle size={16} />{localError || error}</div>}
        <button className="button button-primary full-button" disabled={busy}>{busy ? <LoaderCircle className="spin" size={18} /> : null}{mode === 'create' ? 'Napravi porodični prostor' : 'Pridruži se'}<ArrowRight size={17} /></button>
      </form>
      <div className="onboard-note"><Users size={16} />Samo osobe s pozivnim kodom mogu se pridružiti vašem prostoru.</div>
    </div>
    <p className="onboard-bottom">Zajedno olakšava male dogovore svakog dana.</p>
  </div>;
}

function HomeView({ appointments, items, tasks, memberName, onNavigate, onAdd }: {
  appointments: Appointment[]; items: ShoppingItem[]; tasks: Task[];
  memberName: (id: string | null) => string; onNavigate: (tab: Tab) => void; onAdd: (kind: EntryKind) => void;
}) {
  return <div className="home-view">
    <section className="welcome-card"><div className="welcome-decoration deco-one" /><div className="welcome-decoration deco-two" /><div className="welcome-text"><h2>Dobar dan!</h2><p>Sve porodične obaveze, pregledno na jednom mjestu.</p></div><div className="welcome-family-art" aria-hidden="true"><div className="welcome-calendar-art"><span>porodični planer</span><strong>✓</strong><i /><i /><i /><i /><b><CalendarDays size={28} /></b></div><Sparkles className="welcome-art-spark" size={27} /></div></section>
    <div className="dashboard-grid">
      <section className="surface-card"><CardHeading icon={<CalendarDays size={18} />} title="Sljedeći termini" action="Svi termini" onAction={() => onNavigate('calendar')} />
        {appointments.length ? <div className="mini-list">{appointments.slice(0, 3).map((item) => <div className="mini-row" key={item.id}><DateTile date={item.starts_on} /><div className="mini-copy"><strong>{item.title}</strong><span>{item.starts_at || 'Vrijeme nije navedeno'}{memberName(item.assigned_to) ? ' · ' + memberName(item.assigned_to) : ''}</span></div></div>)}</div> : <EmptyState icon={<CalendarDays size={19} />} title="Još nema termina" text="Dodaj termin da ga svi u porodici mogu vidjeti." action="Dodaj termin" onClick={() => onAdd('appointment')} />}
      </section>
      <section className="surface-card"><CardHeading icon={<ShoppingBasket size={18} />} title="Za kupovinu" action="Otvori listu" onAction={() => onNavigate('shopping')} />
        {items.length ? <div className="mini-list">{items.slice(0, 3).map((item) => <div className="shopping-mini" key={item.id}><span className="check-dot" /><span>{item.name}</span>{item.quantity && <small>{item.quantity}</small>}</div>)}</div> : <EmptyState icon={<ShoppingBasket size={19} />} title="Lista je prazna" text="Dodajte namirnice koje trebate." action="Dodaj stavku" onClick={() => onAdd('shopping')} />}
      </section>
      <section className="surface-card"><CardHeading icon={<ClipboardList size={18} />} title="Otvoreni zadaci" action="Svi zadaci" onAction={() => onNavigate('tasks')} />
        {tasks.length ? <div className="mini-list">{tasks.slice(0, 3).map((task) => <div className="task-mini" key={task.id}><span className="task-check"><Circle size={18} /></span><div><strong>{task.title}</strong><span>{task.due_on ? 'Rok ' + formatDate(task.due_on) : 'Bez roka'}{memberName(task.assigned_to) ? ' · ' + memberName(task.assigned_to) : ''}</span></div></div>)}</div> : <EmptyState icon={<CheckCircle2 size={19} />} title="Sve je završeno" text="Nema otvorenih zadataka." action="Dodaj zadatak" onClick={() => onAdd('task')} />}
      </section>
    </div>
  </div>;
}

function CardHeading({ icon, title, action, onAction }: { icon: ReactNode; title: string; action: string; onAction: () => void }) {
  return <div className="card-heading"><div><span className="card-heading-icon">{icon}</span><h3>{title}</h3></div><button onClick={onAction}>{action}<ChevronRight size={15} /></button></div>;
}

function DateTile({ date }: { date: string }) {
  const d = new Date(date + 'T12:00:00');
  const months = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
  return <div className="date-tile"><span>{months[d.getMonth()]}</span><strong>{d.getDate()}</strong></div>;
}

function EmptyState({ icon, title, text, action, onClick }: { icon: ReactNode; title: string; text: string; action?: string; onClick?: () => void }) {
  return <div className="empty-state"><span className="empty-icon">{icon}</span><strong>{title}</strong><p>{text}</p>{action && onClick && <button onClick={onClick}>{action}<ChevronRight size={15} /></button>}</div>;
}

function CalendarView({ appointments, memberName, onAdd, onEdit, onDelete }: {
  appointments: Appointment[]; memberName: (id: string | null) => string;
  onAdd: () => void; onEdit: (entry: Appointment) => void; onDelete: (id: string) => void;
}) {
  const [month, setMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState(todayISO());
  const monthStart = new Date(month.getFullYear(), month.getMonth(), 1);
  const firstDay = (monthStart.getDay() + 6) % 7;
  const dayCount = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const dateKey = (day: number) => `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const dateAppointments = (date: string) => appointments.filter((event) => event.starts_on <= date && (event.ends_on || event.starts_on) >= date);
  const selectedEvents = dateAppointments(selectedDate).sort((a,b) => (a.starts_at || '').localeCompare(b.starts_at || ''));
  const monthEvents = appointments.filter((event) => event.starts_on <= dateKey(dayCount) && (event.ends_on || event.starts_on) >= dateKey(1));
  const weekdays = ['Pon', 'Uto', 'Sri', 'Čet', 'Pet', 'Sub', 'Ned'];
  const monthNames = ['januar', 'februar', 'mart', 'april', 'maj', 'juni', 'juli', 'august', 'septembar', 'oktobar', 'novembar', 'decembar'];
  const shiftMonth = (amount: number) => setMonth((current) => new Date(current.getFullYear(), current.getMonth() + amount, 1));
  return <section className="surface-card list-page">
    <div className="calendar-heading"><div><span className="eyebrow">Porodični planovi</span><h2>Kalendar</h2><p>{monthEvents.length} {monthEvents.length === 1 ? 'termin u ovom mjesecu' : 'termina u ovom mjesecu'}</p></div><button className="button button-primary" onClick={onAdd}><Plus size={17} />Dodaj termin</button></div>
    <div className="calendar-panel"><div className="calendar-month-bar"><button className="icon-button" onClick={() => shiftMonth(-1)} aria-label="Prethodni mjesec"><ChevronLeft size={19} /></button><strong>{monthNames[month.getMonth()]} {month.getFullYear()}.</strong><button className="icon-button" onClick={() => shiftMonth(1)} aria-label="Sljedeći mjesec"><ChevronRight size={19} /></button><button className="calendar-today" onClick={() => { const now = new Date(); setMonth(new Date(now.getFullYear(), now.getMonth(), 1)); setSelectedDate(todayISO()); }}>Danas</button></div>
      <div className="calendar-grid">{weekdays.map((day) => <span className="calendar-weekday" key={day}>{day}</span>)}{Array.from({ length: firstDay }, (_, index) => <span className="calendar-blank" key={'blank-' + index} />)}{Array.from({ length: dayCount }, (_, index) => { const day = index + 1; const key = dateKey(day); const events = dateAppointments(key); return <button key={key} className={'calendar-day' + (key === selectedDate ? ' selected' : '') + (key === todayISO() ? ' is-today' : '')} onClick={() => setSelectedDate(key)} aria-label={`${day} ${month.toLocaleDateString('bs-BA', { month: 'long' })}, ${events.length} termina`}><span>{day}</span>{events.length > 0 && <i className="calendar-dots">{events.slice(0, 3).map((event) => <b key={event.id} />)}</i>}</button>; })}{Array.from({ length: (7 - ((firstDay + dayCount) % 7)) % 7 }, (_, index) => <span className="calendar-blank" key={'tail-' + index} />)}</div>
    </div>
    <div className="selected-date-heading"><div><strong>{formatDate(selectedDate)}</strong><span>{selectedEvents.length ? `${selectedEvents.length} ${selectedEvents.length === 1 ? 'termin' : 'termina'}` : 'Nema termina'}</span></div><button className="calendar-today" onClick={onAdd}><Plus size={15} />Dodaj</button></div>
    {selectedEvents.length ? <div className="event-list">{selectedEvents.map((event) => <article className="event-row" key={event.id}><DateTile date={event.starts_on} /><div className="event-info"><strong>{event.title}</strong><span><Clock3 size={14} />{event.starts_at || 'Vrijeme nije navedeno'}{event.ends_on && event.ends_on !== event.starts_on ? ` · do ${formatDate(event.ends_on)}` : ''}{memberName(event.assigned_to) ? ' · ' + memberName(event.assigned_to) : ''}</span></div><div className="row-actions"><button onClick={() => onEdit(event)} aria-label="Uredi termin"><Pencil size={16} /></button><button onClick={() => onDelete(event.id)} aria-label="Obriši termin"><Trash2 size={16} /></button></div></article>)}</div> : <EmptyState icon={<CalendarDays size={21} />} title="Nema termina za ovaj dan" text="Izaberi drugi dan ili dodaj novi termin." action="Dodaj termin" onClick={onAdd} />}
  </section>;
}

function ShoppingView({ items, onAdd, onEdit, onDelete, onToggle }: {
  items: ShoppingItem[]; onAdd: () => void; onEdit: (entry: ShoppingItem) => void;
  onDelete: (id: string) => void; onToggle: (entry: ShoppingItem) => void;
}) {
  const [showBought, setShowBought] = useState(true);
  const open = items.filter((item) => !item.is_bought);
  const bought = items.filter((item) => item.is_bought);
  return <section className="surface-card list-page">
    <div className="list-intro"><div><span className="eyebrow">Zajednička lista</span><h2>Šta nam treba?</h2><p>Dodajte namirnice i označite ih dok kupujete.</p></div><button className="button button-primary" onClick={onAdd}><Plus size={17} />Dodaj stavku</button></div>
    <div className="list-section-title"><strong>Za kupiti</strong><span>{open.length} {open.length === 1 ? 'stavka' : 'stavki'}</span></div>
    {open.length ? <div className="shopping-list">{open.map((item) => <article className="shopping-row" key={item.id}><button className="round-check" onClick={() => onToggle(item)} aria-label="Označi kao kupljeno"><Check size={16} /></button><div className="shopping-name"><strong>{item.name}</strong>{item.quantity && <span>{item.quantity}</span>}</div><div className="row-actions"><button onClick={() => onEdit(item)} aria-label="Uredi stavku"><Pencil size={16} /></button><button onClick={() => onDelete(item.id)} aria-label="Obriši stavku"><Trash2 size={16} /></button></div></article>)}</div> : <EmptyState icon={<ShoppingBasket size={21} />} title="Lista je trenutno prazna" text="Dodaj ono što treba kupiti." action="Dodaj stavku" onClick={onAdd} />}
    {bought.length > 0 && <div className="bought-section"><button className="list-section-title bought-toggle" onClick={() => setShowBought(!showBought)}><strong>{showBought ? 'Kupljeno' : 'Prikaži kupljeno'}</strong><span>{bought.length} stavki</span></button>{showBought && <div className="shopping-list bought-list">{bought.map((item) => <article className="shopping-row bought-row" key={item.id}><button className="round-check checked" onClick={() => onToggle(item)} aria-label="Vrati na listu"><Check size={15} /></button><div className="shopping-name"><strong>{item.name}</strong>{item.quantity && <span>{item.quantity}</span>}</div><div className="row-actions"><button onClick={() => onEdit(item)} aria-label="Uredi stavku"><Pencil size={16} /></button><button onClick={() => onDelete(item.id)} aria-label="Obriši stavku"><Trash2 size={16} /></button></div></article>)}</div>}</div>}
    <div className="privacy-footnote"><span className="privacy-dot" />Lista se dijeli samo s članovima porodičnog prostora.</div>
  </section>;
}

function TasksView({ tasks, memberName, onAdd, onEdit, onDelete, onToggle }: {
  tasks: Task[]; memberName: (id: string | null) => string; onAdd: () => void;
  onEdit: (entry: Task) => void; onDelete: (id: string) => void; onToggle: (entry: Task) => void;
}) {
  const [filter, setFilter] = useState<'open' | 'done'>('open');
  const visible = tasks.filter((task) => filter === 'open' ? !task.is_done : task.is_done);
  return <section className="surface-card list-page">
    <div className="list-intro"><div><span className="eyebrow">Mali koraci zajedno</span><h2>Porodični zadaci</h2><p>Dogovorite ko šta preuzima i označite kad je gotovo.</p></div><button className="button button-primary" onClick={onAdd}><Plus size={17} />Novi zadatak</button></div>
    <div className="task-filters"><button className={filter === 'open' ? 'selected' : ''} onClick={() => setFilter('open')}>Otvoreni <span>{tasks.filter((task) => !task.is_done).length}</span></button><button className={filter === 'done' ? 'selected' : ''} onClick={() => setFilter('done')}>Završeni <span>{tasks.filter((task) => task.is_done).length}</span></button></div>
    {visible.length ? <div className="task-list">{visible.map((task) => <article className={'task-row' + (task.is_done ? ' task-complete' : '')} key={task.id}><button className={'task-toggle' + (task.is_done ? ' checked' : '')} onClick={() => onToggle(task)} aria-label={task.is_done ? 'Vrati u otvorene' : 'Označi kao završeno'}>{task.is_done && <Check size={14} />}</button><div className="task-info"><strong>{task.title}</strong><span>{task.due_on ? 'Rok: ' + formatDate(task.due_on) : 'Bez roka'}{memberName(task.assigned_to) ? ' · ' + memberName(task.assigned_to) : ''}</span></div><div className="row-actions"><button onClick={() => onEdit(task)} aria-label="Uredi zadatak"><Pencil size={16} /></button><button onClick={() => onDelete(task.id)} aria-label="Obriši zadatak"><Trash2 size={16} /></button></div></article>)}</div> : <EmptyState icon={filter === 'open' ? <ClipboardList size={21} /> : <CheckCircle2 size={21} />} title={filter === 'open' ? 'Nema otvorenih zadataka' : 'Još nema završenih zadataka'} text={filter === 'open' ? 'Dodaj zadatak da se dogovorite ko će ga obaviti.' : 'Završeni zadaci će se pojaviti ovdje.'} action={filter === 'open' ? 'Dodaj zadatak' : undefined} onClick={onAdd} />}
    <div className="privacy-footnote"><span className="privacy-dot" />Zadaci su dostupni članovima vaše porodice.</div>
  </section>;
}

function FamilyView({ household, members, email, onSignOut, onRefresh }: {
  household: Household; members: Member[]; email: string; onSignOut: () => void; onRefresh: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(household.invite_code);
      setCopied(true); window.setTimeout(() => setCopied(false), 2200);
    } catch { setCopied(false); }
  };
  return <div className="family-page">
    <section className="family-hero"><div className="family-hero-icon"><Users size={24} /></div><div><span className="eyebrow">Vaš zajednički prostor</span><h2>{household.name}</h2><p>Članovi porodice mogu koristiti isti kalendar, listu i zadatke.</p></div></section>
    <div className="family-columns">
      <section className="surface-card family-members-card"><div className="section-head"><div><h3>Članovi</h3><p>Osobe koje imaju pristup ovom prostoru.</p></div><button className="icon-button" onClick={onRefresh} aria-label="Osvježi članove"><RefreshCw size={17} /></button></div>
        <div className="member-list">{members.map((member, index) => <div className="member-row" key={member.id}><span className={'member-avatar member-color-' + (index % 4)}>{member.name.slice(0, 1).toUpperCase()}</span><div><strong>{member.name}</strong><span>{member.role === 'owner' ? 'Administrator prostora' : 'Član porodice'}</span></div>{member.role === 'owner' && <span className="member-badge">Vlasnik</span>}</div>)}</div>
        <div className="signed-in-card"><span className="member-avatar member-color-3">{(email[0] || 'K').toUpperCase()}</span><div><strong>Prijavljen račun</strong><span>{email}</span></div><button onClick={onSignOut} aria-label="Odjava"><LogOut size={17} /></button></div>
      </section>
      <section className="surface-card invite-card"><span className="invite-icon"><Mail size={20} /></span><h3>Pozovi člana porodice</h3><p>Podijeli ovaj kod samo s osobom koju želiš dodati. Kod omogućava pristup zajedničkim podacima.</p><div className="invite-code"><code>{household.invite_code}</code><button onClick={() => void copy()} aria-label="Kopiraj pozivni kod">{copied ? <Check size={17} /> : <Copy size={17} />}</button></div><div className="invite-helper">{copied ? 'Kod je kopiran.' : 'Druga osoba napravi račun i unese ovaj kod.'}</div><div className="invite-privacy"><AlertCircle size={15} />Pozivni kod je pristup vašem prostoru. Dijeli ga samo privatno.</div></section>
    </div>
  </div>;
}

function SettingsView({ logo, color, email, onLogo, onColor, onFamily, onSignOut }: { logo: string; color: string; email: string; onLogo: (value: string) => void; onColor: (value: string) => void; onFamily: () => void; onSignOut?: () => void }) {
  const [message, setMessage] = useState('');
  const saveLogo = (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) { setMessage('Izaberi sliku u JPG, PNG ili WebP formatu.'); return; }
    if (file.size > 2 * 1024 * 1024) { setMessage('Slika treba biti manja od 2 MB.'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const value = String(reader.result || '');
      try { localStorage.setItem('zajedno-family-logo', value); onLogo(value); setMessage('Logo je sačuvan u ovom pregledniku.'); }
      catch { setMessage('Slika je prevelika za lokalno čuvanje. Probaj manju sliku.'); }
    };
    reader.readAsDataURL(file);
  };
  const setTheme = (value: string) => { localStorage.setItem('zajedno-family-color', value); onColor(value); };
  return <div className="settings-page">
    <section className="settings-hero"><div className="settings-hero-copy"><span>VAŠ ZAJEDNIČKI PROSTOR</span><h2>Porodični planovi,<br />na vaš način.</h2><p>Uredi izgled i osnovne postavke svog planera.</p></div><div className="settings-hero-art">{logo ? <img src={logo} alt="" /> : <div className="settings-hero-mark"><Users size={37} /></div>}</div><i className="settings-orb settings-orb-one" /><i className="settings-orb settings-orb-two" /></section>
    <section className="settings-group"><h3>Porodični prostor</h3><div className="settings-list-card"><button className="settings-menu-row" onClick={onFamily}><span className="settings-row-icon"><Users size={19} /></span><span className="settings-row-copy"><strong>Članovi porodice</strong><span>Pregled članova i pozivni kod</span></span><ChevronRight size={18} /></button></div></section>
    <section className="settings-group"><h3>Izgled aplikacije</h3><div className="settings-list-card">
      <div className="settings-menu-row settings-upload-row"><span className="settings-row-icon"><ImagePlus size={19} /></span><span className="settings-row-copy"><strong>Logo porodice</strong><span>Dodaj ili promijeni sliku</span></span>{logo && <img className="settings-logo-preview" src={logo} alt="Trenutni logo" />}<label className="settings-upload button button-quiet">Promijeni<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => saveLogo(event.target.files?.[0])} /></label>{logo !== defaultFamilyLogo && <button className="settings-remove" onClick={() => { localStorage.removeItem('zajedno-family-logo'); onLogo(defaultFamilyLogo); setMessage('Podrazumijevani logo je vraćen.'); }}>Vrati</button>}</div>
      <div className="settings-menu-row settings-color-row"><span className="settings-row-icon"><Palette size={19} /></span><span className="settings-row-copy"><strong>Boja aplikacije</strong><span>Izaberi glavnu boju</span></span><div className="color-options">{['#7958d8','#7252a8','#3f82a6','#419775','#d47a65'].map((value) => <button key={value} className={'color-swatch' + (color === value ? ' chosen' : '')} style={{ backgroundColor: value }} onClick={() => setTheme(value)} aria-label={`Izaberi boju ${value}`} />)}</div></div>
    </div></section>
    <section className="settings-group"><h3>Račun i aplikacija</h3><div className="settings-list-card"><div className="settings-menu-row"><span className="settings-row-icon"><Mail size={19} /></span><span className="settings-row-copy"><strong>Prijavljeni račun</strong><span>{email}</span></span></div><div className="settings-menu-row settings-about-row"><span className="settings-row-icon"><Sparkles size={19} /></span><span className="settings-row-copy"><strong>O aplikaciji</strong><span>Porodični planer za termine, kupovinu i zadatke.</span></span></div>{onSignOut && <button className="settings-menu-row settings-logout-row" onClick={onSignOut}><span className="settings-row-icon"><LogOut size={19} /></span><span className="settings-row-copy"><strong>Odjava</strong><span>Odjavi se sa svog računa</span></span><ChevronRight size={18} /></button>}</div></section>
    {message && <div className="settings-message"><CheckCircle2 size={16} />{message}</div>}
    <div className="settings-note"><AlertCircle size={16} /><span>Logo i boja se za sada čuvaju u ovom pregledniku. Zajedničko podešavanje za sve uređaje možemo povezati nakon što dodamo ta polja u bazu.</span></div>
  </div>;
}

function EntryDialog({ kind, entry, members, onClose, onSave }: {
  kind: EntryKind; entry?: Entry; members: Member[]; onClose: () => void;
  onSave: (payload: Record<string, string | boolean | null>) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('');
  const [date, setDate] = useState(todayISO());
  const [endDate, setEndDate] = useState(todayISO());
  const [time, setTime] = useState('');
  const [assignedTo, setAssignedTo] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (kind === 'shopping') {
      const item = entry as ShoppingItem | undefined;
      setName(item?.name || ''); setQuantity(item?.quantity || '');
    } else if (kind === 'appointment') {
      const item = entry as Appointment | undefined;
      setName(item?.title || ''); setDate(item?.starts_on || todayISO()); setEndDate(item?.ends_on || item?.starts_on || todayISO()); setTime(item?.starts_at || ''); setAssignedTo(item?.assigned_to || '');
    } else {
      const item = entry as Task | undefined;
      setName(item?.title || ''); setDate(item?.due_on || ''); setAssignedTo(item?.assigned_to || '');
    }
  }, [kind, entry]);
  const title = kind === 'shopping' ? (entry ? 'Uredi stavku' : 'Dodaj na listu') : kind === 'appointment' ? (entry ? 'Uredi termin' : 'Novi termin') : (entry ? 'Uredi zadatak' : 'Novi zadatak');
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true);
    try {
      if (kind === 'shopping') await onSave({ name, quantity });
      else if (kind === 'appointment') await onSave({ title: name, starts_on: date, ends_on: endDate, starts_at: time, assigned_to: assignedTo });
      else await onSave({ title: name, due_on: date, assigned_to: assignedTo });
    } finally { setBusy(false); }
  };
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div className="modal-heading"><div><span className="modal-icon">{kind === 'shopping' ? <ShoppingBasket size={19} /> : kind === 'appointment' ? <CalendarDays size={19} /> : <ClipboardList size={19} />}</span><div><h2 id="modal-title">{title}</h2><p>{kind === 'shopping' ? 'Unesite ono što treba porodici.' : 'Informacija će biti vidljiva članovima porodice.'}</p></div></div><button className="icon-button" onClick={onClose} aria-label="Zatvori"><X size={20} /></button></div>
    <form className="modal-form" onSubmit={submit}>
      <label>{kind === 'shopping' ? 'Naziv stavke' : kind === 'appointment' ? 'Naziv termina' : 'Naziv zadatka'}<input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === 'shopping' ? 'Npr. mlijeko' : kind === 'appointment' ? 'Npr. Kontrola kod doktora' : 'Npr. Kupiti namirnice'} maxLength={100} required /></label>
      {kind === 'shopping' && <label>Količina ili kratka napomena <span className="optional">opcionalno</span><input value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder="Npr. 2 pakovanja" maxLength={60} /></label>}
      {kind === 'appointment' && <><label>Početni datum<input type="date" value={date} onChange={(e) => { setDate(e.target.value); if (endDate < e.target.value) setEndDate(e.target.value); }} required /></label><div className="appointment-duration"><span>Trajanje termina</span><div className="duration-options"><button type="button" className={endDate === date ? 'selected' : ''} onClick={() => setEndDate(date)}>Jedan dan</button><button type="button" className={endDate !== date ? 'selected' : ''} onClick={() => setEndDate(endDate === date ? addDaysISO(1) : endDate)}>Više dana</button></div></div>{endDate !== date && <label>Završni datum<input type="date" value={endDate} min={date} onChange={(e) => setEndDate(e.target.value)} required /></label>}<label>Vrijeme <span className="optional">opcionalno</span><input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label></>}
      {kind === 'task' && <label>Rok <span className="optional">opcionalno</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>}
      {kind !== 'shopping' && <label>Dodijeli članu porodice <span className="optional">opcionalno</span><select value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)}><option value="">Bez dodjele</option>{members.map((member) => <option value={member.id} key={member.id}>{member.name}</option>)}</select></label>}
      <div className="modal-actions"><button type="button" className="button button-quiet" onClick={onClose}>Odustani</button><button className="button button-primary" disabled={busy}>{busy ? <LoaderCircle className="spin" size={17} /> : <Check size={17} />}{entry ? 'Sačuvaj izmjene' : 'Dodaj'}</button></div>
    </form>
  </section></div>;
}

export default App;
