import type { PresetRatio, PresetType } from './presetParser';

export interface SavedPresetInput {
  title: string;
  author: string;
  category: string;
  type: PresetType;
  ratio: PresetRatio;
  url: string;
  /** Optional sound tempo in beats per minute (30–400). */
  bpm?: number;
  /** Optional free-form note about the sound/effect. */
  note?: string;
  id?: string;
}

export interface SavedPreset extends SavedPresetInput {
  id: string;
  savedAt: number;
}

const FREEFORM = new Set(['5MB', 'XML', 'Drive', 'CapCut']);

export function makeAmXml(preset: SavedPresetInput): string {
  const width = preset.ratio === '16:9' ? 1920 : 1080;
  const height = preset.ratio === '1:1' ? 1080 : preset.ratio === '9:16' ? 1920 : 1080;
  const template =
    preset.category === 'Velocity'
      ? 'velocity'
      : preset.category === 'Shake'
        ? 'shake'
        : preset.category === 'Typography'
          ? 'typography'
          : preset.category === 'CC Aesthetic'
            ? 'color-grade'
            : 'beat-sync';

  const presetId = preset.id ?? 'editcher-preset';

  const esc = (value: string) =>
    value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');

  return `<?xml version='1.0' encoding='UTF-8'?>
<alightmotion version="5.0" generator="Editcher">
  <project name="${esc(preset.title)}" author="${esc(preset.author)}" category="${esc(preset.category)}" template="${template}" width="${width}" height="${height}" fps="60" duration="12">
    <background color="#000000" />
    <tracks>
      <track id="t-video" type="video">
        <clip start="0" duration="12" ratio="${preset.ratio}">
          <transform x="0" y="0" scale="1" rotation="0" />
          <effects>
            <effect id="fx-color" type="color-balance" contrast="1.08" saturation="1.12" temperature="0" />
            <effect id="fx-${template}" type="${template}" intensity="0.85" seed="${esc(presetId)}" />
          </effects>
        </clip>
      </track>
      <track id="t-audio" type="audio">
        <clip start="0" duration="12" gain="0.9" />
      </track>
    </tracks>
    <presets>
      <preset id="${esc(presetId)}" name="${esc(preset.title)}" format="${FREEFORM.has(preset.type) ? preset.type : 'XML'}" source="${esc(preset.url)}"${preset.bpm ? ` bpm="${preset.bpm}"` : ''}${preset.note ? ` note="${esc(preset.note)}"` : ''} />
    </presets>
  </project>
</alightmotion>
`;
}

export { FREEFORM };
