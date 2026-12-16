import './visual-identity.css';

type PlateMode = 'classical' | 'hybrid' | 'postquantum' | 'unobserved';
export type Signal = 'idle' | 'working' | 'accepted' | 'blocked' | 'unknown';

const outline = 'M77 83 137 29H266L287 48H307L324 67V192L267 244H135L114 225H94L77 207Z';
const displayModes: PlateMode[] = ['classical', 'hybrid', 'postquantum'];
const modeLabels = ['Classical: parallel traces', 'Hybrid: traces and lattice', 'Post-Quantum: node lattice'];
const signalLabels: Record<Signal, string> = {
  idle: 'No operation in progress',
  working: 'Network decision pending',
  accepted: 'Transaction confirmed',
  blocked: 'Request stopped in simulation; not submitted',
  unknown: 'No authorization result can be inferred',
};

const stipple = Array.from({ length: 23 }, (_, row) =>
  Array.from({ length: 31 }, (_, column) => {
    const x = 105 + column * 6;
    const y = 43 + row * 8;
    const edge = Math.abs(x - 195) / 105 + Math.abs(y - 132) / 99;
    if (edge > 1.36 || edge < .51 || (column * 13 + row * 7) % 8 >= 3) return '';
    return `M${x} ${y}h2v2h-2Z`;
  }).join(''),
).join('');

const classical = Array.from({ length: 9 }, (_, index) => {
  const offset = index * 7;
  return `<path d="M133 ${104 + offset}h${27 + offset / 2}l29 -31h${65 - offset / 2}"/>
    <path class="trace-node" d="M130 ${102 + offset}h4v4h-4ZM252 ${71 + offset}h4v4h-4Z"/>`;
}).join('');

const grid = Array.from({ length: 8 }, (_, i) => Array.from({ length: 7 }, (_, j) => ({
  x: 124 + i * 16 + j * 9,
  y: 134 - i * 7 + j * 12,
  i, j,
}))).flat();
const lattice = grid.map(({ x, y, i, j }) => {
  const segments = `${i < 7 ? `M${x} ${y}l16 -7` : ''}${j < 6 ? `M${x} ${y}l9 12` : ''}`;
  return `<path d="${segments}"/>${(i * 3 + j) % 4 === 0
    ? `<rect x="${x - 2.5}" y="${y - 2.5}" width="5" height="5"/>` : ''}`;
}).join('');

const diagram = `
  <svg class="plate-drawing" viewBox="0 0 400 276" role="img">
    <path class="plate-guides" d="M77 62V16H121M281 16H324V49M324 216v43h-41M117 259H77v-33M51 138h18m264 0h16M199 8v12m0 235v13"/>
    <path class="plate-fill" d="${outline}"/>
    <path class="plate-stipple" d="${stipple}"/>
    <path class="plate-boundary" d="${outline}"/>
    <path class="plate-inset" d="M86 87 141 38H262L284 57H303L315 71V188L263 235H139L117 216H98L86 203Z"/>
    <g class="plate-traces">${classical}</g>
    <g class="plate-lattice">${lattice}</g>
    <path class="plate-fiducials" d="M96 96h12m-6-6v12M298 174h12m-6-6v12M238 49h25M135 221h25"/>
    <path class="plate-route plate-route-in" d="M14 138H77"/>
    <path class="plate-route plate-route-through" d="M77 138H383l-9-6m9 6-9 6"/>
    <path class="plate-stop" d="M68 129v18m-5-14 10 10m0-10-10 10"/>
  </svg>`;

function update(host: HTMLElement, mode: PlateMode, label: string, signal: Signal = 'idle') {
  host.dataset.plateMode = mode;
  host.dataset.signal = signal;
  host.querySelector('svg')?.setAttribute('aria-label', label);
}

export function mountPlates() {
  document.querySelectorAll<HTMLElement>('[data-plate]').forEach((host) => {
    host.innerHTML = diagram;
    const mode = host.dataset.plate as PlateMode;
    update(host, mode, mode === 'unobserved'
      ? 'Account boundary: no Testnet account has been observed'
      : `Conceptual fixed account boundary. ${modeLabels[displayModes.indexOf(mode)]}`);
  });
  const hero = document.querySelector<HTMLElement>('#hero-plate');
  if (!hero) return;
  document.querySelectorAll<HTMLInputElement>('input[name="plate-mode"]').forEach((input) => {
    input.addEventListener('change', () => {
      if (!input.checked) return;
      const index = Number(input.value);
      update(hero, displayModes[index], `Conceptual fixed account boundary. ${modeLabels[index]}`);
      const caption = document.querySelector('#plate-readout');
      if (caption) caption.textContent = `${modeLabels[index]}. Same boundary.`;
    });
  });
}

export function renderLivePlate(mode: number | undefined, signal: Signal, operation: string) {
  const host = document.querySelector<HTMLElement>('#live-plate');
  const readout = document.querySelector('#live-plate-status');
  if (!host || !readout) return;
  const state = mode === undefined ? 'No Testnet account observed' : modeLabels[mode];
  readout.textContent = `${state} · ${signal === 'idle' ? signalLabels.idle : operation}`;
  update(host, mode === undefined ? 'unobserved' : displayModes[mode],
    `Live account diagram. ${state}. ${signalLabels[signal]}.`, signal);
}
