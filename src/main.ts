import './styles.css';
import { RoadRash3DGame } from './engine/RoadRash3DGame';
import { UIManager } from './ui/UIManager';

const container = document.getElementById('canvas-container')!;

let ui: UIManager;

const game = new RoadRash3DGame(container, {
  onTelemetry: (t) => ui?.updateHUD(t),
  onCallout: (text, tone) => ui?.showCallout(text, tone),
  onModeChanged: (mode) => ui?.onModeChanged(mode)
});

ui = new UIManager(game);

if (import.meta.env.DEV) (window as unknown as { __game: RoadRash3DGame }).__game = game;
