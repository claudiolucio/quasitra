import './visual-identity.css';

type PlateMode = 'classical' | 'hybrid' | 'postquantum' | 'unobserved';
export type Signal = 'idle' | 'working' | 'accepted' | 'blocked' | 'unknown';

const outline = 'M143 26H255L310 81V195L255 250H143L88 195V81Z';
const displayModes: PlateMode[] = ['classical', 'hybrid', 'postquantum'];
const modeLabels = ['Classical: parallel traces', 'Hybrid: traces and lattice', 'Post-Quantum: node lattice'];
const signalLabels: Record<Signal, string> = {
  idle: 'No operation in progress',
  working: 'Network decision pending',
  accepted: 'Transaction confirmed',
  blocked: 'Request stopped in simulation; not submitted',
  unknown: 'No authorization result can be inferred',
};

const classical = Array.from({ length: 13 }, (_, index) => {
  const width = 168 - Math.max(0, Math.abs(index - 6) - 2) * 9;
  return `<path d="M${199 - width / 2} ${78 + index * 10}h${width}"/>`;
}).join('');

const lattice = Array.from({ length: 13 }, (_, row) =>
  Array.from({ length: 17 }, (_, column) => {
    const x = 119 + column * 10;
    const y = 78 + row * 10;
    if (Math.abs(column - 8) + Math.abs(row - 6) > 10 || (row + column) % 2) return '';
    const size = 2 + (16 - column) / 4;
    return `<path d="M${x} ${y - size}l${size} ${size}l-${size} ${size}l-${size} -${size}Z"/>`;
  }).join(''),
).join('');

const diagram = `
  <svg class="plate-drawing" viewBox="0 0 400 276" role="img">
    <path class="plate-fill" d="${outline}"/>
    <path class="plate-boundary" d="${outline}"/>
    <g class="plate-traces">${classical}</g>
    <g class="plate-lattice">${lattice}</g>
    <path class="plate-seam" d="M199 63v150"/>
    <path class="plate-route plate-route-in" d="M14 138H88"/>
    <path class="plate-route plate-route-through" d="M88 138H383l-9-6m9 6-9 6"/>
    <path class="plate-stop" d="M79 129v18m-5-14 10 10m0-10-10 10"/>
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
