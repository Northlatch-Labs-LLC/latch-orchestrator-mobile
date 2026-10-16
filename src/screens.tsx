/**
 * Latch Mobile — screens. Dark instrument design (slate/cyan), state-based
 * navigation, 5s fleet polling while attached. Approvals go through the REAL
 * device biometric gate before hitting the API.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, Pressable, RefreshControl,
  ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { requestApprovalGate } from '../src/biometric';
import {
  ClusterConfig, Task, apiGet, apiPost, enqueue, loadConfig, redeemPairing, saveConfig, syncQueue, validateCredentials, DEFAULT_ENDPOINT,
} from '../src/api';

const C = {
  bg: '#020617', card: '#0f172a', line: '#1e293b', text: '#e2e8f0',
  dim: '#64748b', accent: '#06b6d4', ok: '#10b981', warn: '#f59e0b', bad: '#f43f5e',
};

const statusColor = (s: string): string =>
  s === 'completed' ? C.ok : s === 'failed' ? C.bad : s === 'waiting_approval' ? C.warn : C.accent;

// ---- Sign in ------------------------------------------------------------------

export function SignInScreen({ onSignedIn }: { onSignedIn: (cfg: ClusterConfig) => void }) {
  const [endpoint, setEndpoint] = useState(DEFAULT_ENDPOINT);
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [scanning, setScanning] = useState(false);

  const signIn = async () => {
    setBusy(true); setError('');
    const v = await validateCredentials(endpoint.trim(), token.trim());
    if (!v.ok) { setError(v.error ?? 'Sign-in failed'); setBusy(false); return; }
    const cfg: ClusterConfig = { endpoint: endpoint.trim().replace(/\/+$/, ''), apiKey: token.trim(), authMode: 'operator' };
    await saveConfig(cfg);
    onSignedIn(cfg);
  };

  if (scanning) {
    return (
      <PairScanner
        onClose={() => setScanning(false)}
        onDone={async (ok, err) => {
          setScanning(false);
          if (ok) onSignedIn(await loadConfig());
          else setError(err ?? 'pairing failed');
        }}
      />
    );
  }
  return (
    <View style={[s.fill, s.center, s.pad]}>
      <View style={s.logo}><Text style={s.logoText}>L</Text></View>
      <Text style={s.h1}>Latch Orchestrator</Text>
      <Text style={s.monoDim}>AI WORKFORCE COMMAND</Text>
      <View style={{ height: 24 }} />
      <Text style={s.label}>CLUSTER ENDPOINT</Text>
      <TextInput style={s.input} value={endpoint} onChangeText={setEndpoint}
        autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder={DEFAULT_ENDPOINT} placeholderTextColor={C.dim} />
      <View style={{ height: 12 }} />
      <Text style={s.label}>OPERATOR TOKEN</Text>
      <TextInput style={s.input} value={token} onChangeText={setToken}
        autoCapitalize="none" autoCorrect={false} secureTextEntry placeholder="orch_…" placeholderTextColor={C.dim} />
      {error !== '' && <Text style={s.error}>{error}</Text>}
      <Pressable style={[s.primary, busy && s.disabled]} onPress={() => setScanning(true)} disabled={busy}>
        <Text style={s.primaryText}>Scan pairing QR</Text>
      </Pressable>
      <Text style={[s.monoDim, { marginTop: 12 }]}>or type the token manually</Text>
      <Pressable style={[s.chip, { marginTop: 8, alignSelf: 'stretch', alignItems: 'center', paddingVertical: 12 }]} onPress={signIn} disabled={busy}>
        {busy ? <ActivityIndicator color="#020617" /> : <Text style={s.primaryText}>Sign in</Text>}
      </Pressable>
    </View>
  );
}


// ---- Pairing QR scanner ----------------------------------------------------------

function PairScanner({ onDone, onClose }: { onDone: (ok: boolean, error?: string) => void; onClose: () => void }) {
  const [permission, requestPermission] = useCameraPermissions();
  const handled = React.useRef(false);
  if (!permission) return <View style={[s.fill, s.center]}><ActivityIndicator color={C.accent} /></View>;
  if (!permission.granted) {
    return (
      <View style={[s.fill, s.center, s.pad]}>
        <Text style={s.monoDim}>Camera access is required to scan the pairing QR.</Text>
        <Pressable style={s.primary} onPress={requestPermission}><Text style={s.primaryText}>Grant camera</Text></Pressable>
        <Pressable style={[s.chip, { marginTop: 10 }]} onPress={onClose}><Text style={s.chipText}>Back</Text></Pressable>
      </View>
    );
  }
  const scan = async (data: string) => {
    const r = await redeemPairing(data);
    onDone(r.ok, r.error);
  };
  return (
    <View style={s.fill}>
      <View style={s.header}>
        <Pressable onPress={onClose}><Text style={s.link}>← Back</Text></Pressable>
        <Text style={s.monoDim}>SCAN PAIRING QR (admin → Pairing)</Text>
      </View>
      <CameraView
        style={{ flex: 1 }}
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={({ data }) => {
          if (handled.current) return;
          handled.current = true;
          scan(data);
        }}
      />
    </View>
  );
}

// ---- Dashboard ------------------------------------------------------------------

export function DashboardScreen({ cfg, onOpenTask, onNewTask, onAccount }: {
  cfg: ClusterConfig; onOpenTask: (t: Task) => void; onNewTask: () => void; onAccount: () => void;
}) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setBusy(true);
    try {
      await syncQueue(cfg);
      setTasks(await apiGet<Task[]>(cfg, '/tasks'));
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'refresh failed');
    } finally {
      setBusy(false);
    }
  }, [cfg]);

  const ref = useRef(refresh);
  useEffect(() => { ref.current = refresh; }, [refresh]);
  useEffect(() => {
    const tick = () => ref.current();
    const first = setTimeout(tick, 0);
    const iv = setInterval(tick, 5000);
    return () => { clearTimeout(first); clearInterval(iv); };
  }, []);

  const item = ({ item: t }: { item: Task }) => (
    <Pressable style={s.card} onPress={() => onOpenTask(t)}>
      <View style={s.rowBetween}>
        <Text style={s.taskId}>{t.id}</Text>
        <Text style={[s.status, { color: statusColor(t.status) }]}>{t.status}</Text>
      </View>
      <Text style={s.taskTitle} numberOfLines={1}>{t.title}</Text>
      <View style={s.barWrap}>
        <View style={[s.bar, { width: `${Math.min(t.progress, 100)}%`, backgroundColor: statusColor(t.status) }]} />
      </View>
      <View style={[s.rowBetween, { marginTop: 6 }]}>
        <Text style={s.monoDim}>{t.harnessType} · {t.priority}</Text>
        <Text style={s.monoDim}>{t.progress}%</Text>
      </View>
    </Pressable>
  );

  return (
    <View style={s.fill}>
      <View style={s.header}>
        <Text style={s.h2}>Task Fleet</Text>
        <View style={s.row}>
          <Pressable style={s.chip} onPress={onNewTask}><Text style={s.chipText}>+ New</Text></Pressable>
          <Pressable style={s.chip} onPress={onAccount}><Text style={s.chipText}>Account</Text></Pressable>
        </View>
      </View>
      {error !== '' && <Text style={[s.error, s.pad]}>offline — {error}</Text>}
      <FlatList
        data={tasks} keyExtractor={t => t.id} renderItem={item}
        contentContainerStyle={{ padding: 12, gap: 10 }}
        refreshControl={<RefreshControl refreshing={busy} onRefresh={refresh} tintColor={C.accent} />}
        ListEmptyComponent={!busy ? <Text style={s.empty}>No tasks. Launch one with + New.</Text> : null}
      />
    </View>
  );
}

// ---- Task detail ------------------------------------------------------------------

export function TaskDetailScreen({ cfg, task: initial, onBack }: {
  cfg: ClusterConfig; task: Task; onBack: () => void;
}) {
  const [task, setTask] = useState<Task>(initial);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try { setTask(await apiGet<Task>(cfg, `/tasks/${initial.id}`)); } catch { /* keep last */ }
  }, [cfg, initial.id]);
  useEffect(() => {
    const iv = setInterval(refresh, 4000);
    return () => clearInterval(iv);
  }, [refresh]);

  const gateStep = task.steps?.find(st => st.status === 'waiting_approval');

  const approve = async () => {
    if (!gateStep) return;
    const gate = await requestApprovalGate(`Approve step "${gateStep.title}" on ${task.id}`);
    if (!gate.ok) { Alert.alert('Not approved', gate.reason ?? 'authentication failed'); return; }
    setBusy(true);
    try {
      await apiPost(cfg, `/tasks/${task.id}/approve`, { stepId: gateStep.id });
      await refresh();
    } catch (e) { Alert.alert('Failed', e instanceof Error ? e.message : 'approve failed'); }
    finally { setBusy(false); }
  };

  const reject = async () => {
    if (!gateStep) return;
    const gate = await requestApprovalGate(`REJECT step "${gateStep.title}" on ${task.id}`);
    if (!gate.ok) return;
    setBusy(true);
    try { await apiPost(cfg, `/tasks/${task.id}/reject`, { stepId: gateStep.id }); await refresh(); }
    catch (e) { Alert.alert('Failed', e instanceof Error ? e.message : 'reject failed'); }
    finally { setBusy(false); }
  };

  const lifecycle = async (op: 'pause' | 'resume' | 'cancel') => {
    setBusy(true);
    try { await apiPost(cfg, `/tasks/${task.id}/${op}`); await refresh(); }
    catch (e) { Alert.alert('Failed', e instanceof Error ? e.message : `${op} failed`); }
    finally { setBusy(false); }
  };

  return (
    <View style={s.fill}>
      <View style={s.header}>
        <Pressable onPress={onBack}><Text style={s.link}>← Fleet</Text></Pressable>
        <Text style={[s.status, { color: statusColor(task.status) }]}>{task.status}</Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: 12, gap: 10 }}>
        <View style={s.card}>
          <Text style={s.taskTitle}>{task.title}</Text>
          <Text style={s.monoDim}>{task.id} · {task.harnessType} · {task.priority}</Text>
          <View style={[s.barWrap, { marginTop: 10 }]}>
            <View style={[s.bar, { width: `${Math.min(task.progress, 100)}%`, backgroundColor: statusColor(task.status) }]} />
          </View>
        </View>

        {gateStep ? (
          <View style={[s.card, { borderColor: C.warn }]}>
            <Text style={{ color: C.warn, fontWeight: '700', fontSize: 13 }}>AWAITING YOUR APPROVAL</Text>
            <Text style={{ color: C.text, marginTop: 4 }}>{gateStep.title}</Text>
            <View style={[s.row, { marginTop: 10, gap: 10 }]}>
              <Pressable style={[s.primary, { flex: 1 }]} onPress={approve} disabled={busy}>
                <Text style={s.primaryText}>Approve (biometric)</Text>
              </Pressable>
              <Pressable style={[s.danger, { flex: 1 }]} onPress={reject} disabled={busy}>
                <Text style={s.dangerText}>Reject</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        <View style={s.rowWrap}>
          <Pressable style={s.chip} disabled={busy} onPress={() => lifecycle('pause')}><Text style={s.chipText}>Pause</Text></Pressable>
          <Pressable style={s.chip} disabled={busy} onPress={() => lifecycle('resume')}><Text style={s.chipText}>Resume</Text></Pressable>
          <Pressable style={[s.chip, { borderColor: C.bad }]} disabled={busy} onPress={() => lifecycle('cancel')}><Text style={[s.chipText, { color: C.bad }]}>Cancel</Text></Pressable>
        </View>

        {task.steps && task.steps.length > 0 ? (
          <View style={s.card}>
            <Text style={s.label}>STEPS</Text>
            {task.steps.map(st => (
              <View key={st.id} style={[s.rowBetween, { paddingVertical: 4 }]}>
                <Text style={{ color: C.text, fontSize: 12 }}>{st.title}</Text>
                <Text style={{ color: statusColor(st.status === 'in_progress' ? 'running' : st.status), fontSize: 11, fontFamily: 'monospace' }}>{st.status}</Text>
              </View>
            ))}
          </View>
        ) : null}

        <View style={s.card}>
          <Text style={s.label}>LOGS</Text>
          {(task.logs ?? []).slice(-14).map((l, i) => (
            <Text key={i} style={{ color: C.dim, fontSize: 10, fontFamily: 'monospace', lineHeight: 16 }}>
              [{l.level}] {l.source}: {l.message.slice(0, 120)}
            </Text>
          ))}
        </View>

        {(task.artifacts ?? []).map((a, i) => (
          <View style={s.card} key={i}>
            <Text style={s.label}>{a.type.toUpperCase()}</Text>
            <Text style={{ color: C.text, fontSize: 11, fontFamily: 'monospace' }}>{a.content.slice(0, 400)}</Text>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

// ---- New task ------------------------------------------------------------------

export function NewTaskScreen({ cfg, onDone, onCancel }: {
  cfg: ClusterConfig; onDone: (t: Task) => void; onCancel: () => void;
}) {
  const [title, setTitle] = useState('');
  const [objective, setObjective] = useState('');
  const [busy, setBusy] = useState(false);

  const launch = async () => {
    if (!title.trim() || !objective.trim()) { Alert.alert('Required', 'Title and objective are both required.'); return; }
    setBusy(true);
    try {
      const t = await apiPost<Task>(cfg, '/tasks', { title: title.trim(), objective: objective.trim(), priority: 'p1', harnessType: 'code' });
      onDone(t);
    } catch {
      // offline: queue for sync replay, keep moving
      await enqueue({ type: 'create_task', payload: { id: `local-${Date.now()}`, title: title.trim(), objective: objective.trim(), prompt: '', priority: 'p1', harnessType: 'code' } });
      Alert.alert('Queued offline', 'Task will sync when the cluster is reachable.');
      onCancel();
    } finally { setBusy(false); }
  };

  return (
    <View style={[s.fill, s.pad]}>
      <Text style={s.h2}>Launch Task</Text>
      <View style={{ height: 16 }} />
      <Text style={s.label}>TITLE</Text>
      <TextInput style={s.input} value={title} onChangeText={setTitle} placeholder="Fix the login redirect" placeholderTextColor={C.dim} />
      <View style={{ height: 12 }} />
      <Text style={s.label}>OBJECTIVE (drives the agent)</Text>
      <TextInput style={[s.input, { height: 110 }]} value={objective} onChangeText={setObjective}
        multiline textAlignVertical="top" placeholder="What the harness agent should do, exactly." placeholderTextColor={C.dim} />
      <Pressable style={[s.primary, busy && s.disabled]} onPress={launch} disabled={busy}>
        {busy ? <ActivityIndicator color="#020617" /> : <Text style={s.primaryText}>Launch on cluster</Text>}
      </Pressable>
      <Pressable style={[s.chip, { marginTop: 10, alignSelf: 'center' }]} onPress={onCancel}><Text style={s.chipText}>Cancel</Text></Pressable>
    </View>
  );
}

// ---- Account ------------------------------------------------------------------

export function AccountScreen({ cfg, onSignOut, onBack }: {
  cfg: ClusterConfig; onSignOut: () => void; onBack: () => void;
}) {
  const confirmSignOut = () =>
    Alert.alert('Sign out', 'Clear the operator token and lock the app?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: async () => { await saveConfig({ ...cfg, apiKey: '', authMode: 'signin' }); onSignOut(); } },
    ]);
  return (
    <View style={[s.fill, s.pad]}>
      <View style={s.header}>
        <Pressable onPress={onBack}><Text style={s.link}>← Fleet</Text></Pressable>
        <Text style={s.h2}>Account</Text>
      </View>
      <View style={s.card}>
        <Text style={s.label}>SESSION</Text>
        <Text style={{ color: C.text, fontFamily: 'monospace', fontSize: 11, marginTop: 4 }}>{cfg.endpoint}</Text>
        <Text style={{ color: C.ok, fontFamily: 'monospace', fontSize: 11, marginTop: 2 }}>operator · token stored on device</Text>
      </View>
      <Pressable style={s.danger} onPress={confirmSignOut}><Text style={s.dangerText}>Sign out</Text></Pressable>
    </View>
  );
}

// ---- styles ------------------------------------------------------------------

const s = StyleSheet.create({
  fill: { flex: 1, backgroundColor: C.bg },
  center: { justifyContent: 'center' },
  pad: { padding: 16 },
  row: { flexDirection: 'row', alignItems: 'center' },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 12 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  logo: { width: 64, height: 64, borderRadius: 18, backgroundColor: 'rgba(6,182,212,0.12)', borderColor: 'rgba(6,182,212,0.3)', borderWidth: 1, alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
  logoText: { color: C.accent, fontSize: 32, fontWeight: '800' },
  h1: { color: C.text, fontSize: 20, fontWeight: '800', textAlign: 'center', marginTop: 12 },
  h2: { color: C.text, fontSize: 16, fontWeight: '700' },
  monoDim: { color: C.dim, fontFamily: 'monospace', fontSize: 10, textAlign: 'center', marginTop: 2 },
  label: { color: C.dim, fontFamily: 'monospace', fontSize: 10, marginBottom: 6 },
  input: { backgroundColor: C.card, borderColor: C.line, borderWidth: 1, borderRadius: 12, color: C.text, paddingHorizontal: 14, paddingVertical: 12, fontSize: 13, fontFamily: 'monospace' },
  primary: { backgroundColor: C.accent, borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 16 },
  primaryText: { color: '#020617', fontWeight: '800', fontSize: 14 },
  danger: { backgroundColor: 'rgba(244,63,94,0.1)', borderColor: 'rgba(244,63,94,0.3)', borderWidth: 1, borderRadius: 12, paddingVertical: 12, alignItems: 'center', marginTop: 16 },
  dangerText: { color: C.bad, fontWeight: '700', fontSize: 13 },
  chip: { backgroundColor: C.card, borderColor: C.line, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 6 },
  chipText: { color: C.text, fontSize: 12, fontWeight: '600' },
  card: { backgroundColor: C.card, borderColor: C.line, borderWidth: 1, borderRadius: 16, padding: 14 },
  taskId: { color: C.dim, fontFamily: 'monospace', fontSize: 11 },
  taskTitle: { color: C.text, fontSize: 14, fontWeight: '700', marginTop: 4 },
  status: { fontFamily: 'monospace', fontSize: 11, fontWeight: '700' },
  barWrap: { height: 4, backgroundColor: C.line, borderRadius: 2, marginTop: 10, overflow: 'hidden' },
  bar: { height: 4, borderRadius: 2 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: C.line },
  link: { color: C.accent, fontSize: 13, fontWeight: '600' },
  error: { color: C.bad, fontFamily: 'monospace', fontSize: 11, marginTop: 8 },
  empty: { color: C.dim, textAlign: 'center', marginTop: 48, fontFamily: 'monospace' },
  disabled: { opacity: 0.5 },
});
