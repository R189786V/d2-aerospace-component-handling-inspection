import { useEffect, useState } from 'react';
import { d2Api } from './api/d2Api';
import { LayoutShell, NavPageId } from './components/LayoutShell';
import { AiInspectionPage } from './pages/AiInspectionPage';
import { ComponentsPage } from './pages/ComponentsPage';
import { HardwareMonitorPage } from './pages/HardwareMonitorPage';
import { InspectionRecordsPage } from './pages/InspectionRecordsPage';
import { LiveMonitoringPage } from './pages/LiveMonitoringPage';
import { OverviewPage } from './pages/OverviewPage';
import { SettingsPage } from './pages/SettingsPage';
import { D2SystemState } from './types/d2';

export default function App() {
  const [state, setState] = useState<D2SystemState>(() => d2Api.getState());
  const [activePage, setActivePage] = useState<NavPageId>('overview');

  useEffect(() => {
    let active = true;
    const unsub = d2Api.subscribe((next) => {
      if (active) setState({ ...next });
    });
    void d2Api.initialize().then((loaded) => {
      if (active) setState({ ...loaded });
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  return (
    <LayoutShell
      state={state}
      activePage={activePage}
      onNavigate={setActivePage}
    >
      {activePage === 'overview' && (
        <OverviewPage state={state} onNavigate={setActivePage} />
      )}
      {activePage === 'components' && <ComponentsPage state={state} />}
      {activePage === 'live' && <LiveMonitoringPage state={state} />}
      {activePage === 'ai' && <AiInspectionPage state={state} />}
      {activePage === 'records' && <InspectionRecordsPage state={state} />}
      {activePage === 'hardware' && <HardwareMonitorPage state={state} />}
      {activePage === 'settings' && <SettingsPage state={state} />}
    </LayoutShell>
  );
}
