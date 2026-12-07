import React from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { AnimationState } from '../types/pixelator';
import { CollapsibleSection } from './CollapsibleSection';

interface AnimationSectionProps {
  animState: AnimationState;
  onSelectClip: (index: number) => void;
  onTogglePlay: (playing: boolean) => void;
  onSeek: (time: number) => void;
  onChangeSpeed: (speed: number) => void;
  onChangeQuantizeFrames: (frames: number) => void;
}

const QUANTIZE_PRESETS = [0, 4, 6, 8, 12, 16, 24];

export const AnimationSection: React.FC<AnimationSectionProps> = ({
  animState,
  onSelectClip,
  onTogglePlay,
  onSeek,
  onChangeSpeed,
  onChangeQuantizeFrames,
}) => {
  if (animState.clips.length === 0) return null;

  const isQuantized = animState.quantizeFrames >= 2;
  const currentStep =
    isQuantized && animState.duration > 0
      ? Math.min(
          animState.quantizeFrames,
          Math.floor((animState.time / animState.duration) * animState.quantizeFrames) + 1
        )
      : null;

  return (
    <CollapsibleSection
      title="Rigged Animations"
      right={<span className="control-value">{animState.clips.length} clips</span>}
    >

      <div className="control-row">
        <span className="control-header">Animation Clip</span>
        <select
          value={animState.activeClipIndex}
          onChange={(e) => onSelectClip(Number(e.target.value))}
        >
          {animState.clips.map((clip) => (
            <option key={clip.index} value={clip.index}>
              {clip.name} ({clip.duration.toFixed(2)}s)
            </option>
          ))}
        </select>
      </div>

      <div style={{ display: 'flex', gap: 6 }}>
        <button
          type="button"
          className={`btn ${animState.playing ? 'active' : ''}`}
          style={{ flex: 1 }}
          onClick={() => onTogglePlay(!animState.playing)}
        >
          {animState.playing ? <Pause size={13} /> : <Play size={13} />}
          {animState.playing ? 'Pause' : 'Play'}
        </button>
        <button
          type="button"
          className="btn"
          title="Reset to 0.00s"
          onClick={() => onSeek(0)}
        >
          <RotateCcw size={13} />
        </button>
      </div>

      <div className="control-row">
        <div className="control-header">
          <span>Timeline</span>
          <span className="control-value">
            {currentStep !== null
              ? `Frame ${currentStep}/${animState.quantizeFrames} • `
              : ''}
            {animState.time.toFixed(2)}s / {animState.duration.toFixed(2)}s
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={Math.max(animState.duration, 0.01)}
          step={
            isQuantized && animState.duration > 0
              ? animState.duration / animState.quantizeFrames
              : 0.01
          }
          value={animState.time}
          onChange={(e) => {
            if (animState.playing) onTogglePlay(false);
            onSeek(Number(e.target.value));
          }}
        />
      </div>

      <div className="control-row">
        <div className="control-header">
          <span>Quantize Frames</span>
          <span className="control-value">
            {isQuantized ? `${animState.quantizeFrames} frames` : 'Smooth'}
          </span>
        </div>
        <div className="pill-grid">
          {QUANTIZE_PRESETS.map((count) => (
            <button
              key={count}
              type="button"
              className={`pill-btn ${animState.quantizeFrames === count ? 'active' : ''}`}
              onClick={() => onChangeQuantizeFrames(count)}
            >
              {count === 0 ? 'Smooth' : `${count}f`}
            </button>
          ))}
        </div>
        <input
          type="range"
          min={0}
          max={32}
          step={1}
          value={animState.quantizeFrames}
          onChange={(e) => {
            const v = Number(e.target.value);
            onChangeQuantizeFrames(v === 1 ? 2 : v);
          }}
        />
      </div>

      <div className="control-row">
        <div className="control-header">
          <span>Playback Speed</span>
          <span className="control-value">{animState.speed.toFixed(2)}×</span>
        </div>
        <input
          type="range"
          min={0.25}
          max={2.5}
          step={0.05}
          value={animState.speed}
          onChange={(e) => onChangeSpeed(Number(e.target.value))}
        />
      </div>
    </CollapsibleSection>
  );
};
