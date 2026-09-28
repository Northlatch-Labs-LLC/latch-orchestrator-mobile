/**
 * Latch Mobile — the real app shell. Boots locked to sign-in; the operator
 * token is validated against the live cluster before the fleet unlocks.
 */
import React, { useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ClusterConfig, Task, loadConfig } from './src/api';
import {
  AccountScreen, DashboardScreen, NewTaskScreen, SignInScreen, TaskDetailScreen,
} from './src/screens';

type Route =
  | { name: 'signin' }
  | { name: 'fleet' }
  | { name: 'task'; task: Task }
  | { name: 'new' }
  | { name: 'account' };

export default function App() {
  const [cfg, setCfg] = useState<ClusterConfig | null>(null);
  const [route, setRoute] = useState<Route>({ name: 'signin' });

  useEffect(() => {
    loadConfig().then(loaded => {
      setCfg(loaded);
      setRoute(loaded.authMode === 'operator' ? { name: 'fleet' } : { name: 'signin' });
    });
  }, []);

  if (!cfg) return null;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#020617' }}>
      <StatusBar style="light" />
      {route.name === 'signin' && (
        <SignInScreen onSignedIn={signed => { setCfg(signed); setRoute({ name: 'fleet' }); }} />
      )}
      {route.name === 'fleet' && (
        <DashboardScreen
          cfg={cfg}
          onOpenTask={t => setRoute({ name: 'task', task: t })}
          onNewTask={() => setRoute({ name: 'new' })}
          onAccount={() => setRoute({ name: 'account' })}
        />
      )}
      {route.name === 'task' && (
        <TaskDetailScreen cfg={cfg} task={route.task} onBack={() => setRoute({ name: 'fleet' })} />
      )}
      {route.name === 'new' && (
        <NewTaskScreen
          cfg={cfg}
          onDone={() => setRoute({ name: 'fleet' })}
          onCancel={() => setRoute({ name: 'fleet' })}
        />
      )}
      {route.name === 'account' && (
        <AccountScreen
          cfg={cfg}
          onSignOut={() => setRoute({ name: 'signin' })}
          onBack={() => setRoute({ name: 'fleet' })}
        />
      )}
    </SafeAreaView>
  );
}
