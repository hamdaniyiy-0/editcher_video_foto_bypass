import { PageHeader, Segmented } from '../components/ui';
import { AudioMp3 } from './AudioMp3';
import { VideoNoWm } from './VideoNoWm';

type SubMode = 'video' | 'audio';

export function DownloadPage({
  audio,
  onModeChange,
}: {
  audio: boolean;
  onModeChange: (audio: boolean) => void;
}) {
  return (
    <div className="ec-enter space-y-5">
      <PageHeader
        title="Download"
        description={
          audio
            ? 'Ambil audio dari tautan TikTok atau ekstrak video lokal menjadi MP3 / WAV, lengkap dengan waveform interaktif.'
            : 'Tempel tautan TikTok publik untuk mengunduh video HD tanpa watermark langsung ke perangkatmu.'
        }
      />

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
        <Segmented<SubMode>
          label="Jenis unduhan"
          value={audio ? 'audio' : 'video'}
          onChange={(next) => onModeChange(next === 'audio')}
          options={[
            { value: 'video', label: 'Video No WM' },
            { value: 'audio', label: 'Audio MP3' },
          ]}
        />
        <p className="text-xs leading-relaxed text-ink-faint">
          Satu tab untuk video tanpa watermark dan audio MP3 / WAV.
        </p>
      </div>

      {audio ? <AudioMp3 /> : <VideoNoWm />}
    </div>
  );
}
