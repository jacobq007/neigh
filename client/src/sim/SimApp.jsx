// Two simulators on one page: people and the location rules, connected to
// the running app; and businesses, a model of a whole city's shops under
// neigh's plan for them.
import { useState } from 'react';
import { Segmented } from '../components/ui.jsx';
import Sim from './Sim.jsx';
import BizSim from './biz/BizSim.jsx';

const MODE_KEY = 'neigh.sim.mode';

export default function SimApp() {
  const [mode, setMode] = useState(() => {
    try {
      return localStorage.getItem(MODE_KEY) === 'biz' ? 'biz' : 'people';
    } catch {
      return 'people';
    }
  });
  const pick = (m) => {
    setMode(m);
    try {
      localStorage.setItem(MODE_KEY, m);
    } catch {}
  };
  const modeSwitch = (
    <Segmented
      className="sim-mode"
      value={mode}
      onChange={pick}
      items={[
        { value: 'people', label: 'People and rules' },
        { value: 'biz', label: 'Businesses' },
      ]}
    />
  );
  return mode === 'biz' ? <BizSim modeSwitch={modeSwitch} /> : <Sim modeSwitch={modeSwitch} />;
}
