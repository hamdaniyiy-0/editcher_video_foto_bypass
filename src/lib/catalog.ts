import type { PresetRatio, PresetType } from './presetParser';

export type PresetCategory = 'Jedag-Jedug' | 'Velocity' | 'Shake' | 'CC Aesthetic' | 'Typography';

export const CATEGORIES: PresetCategory[] = [
  'Jedag-Jedug',
  'Velocity',
  'Shake',
  'CC Aesthetic',
  'Typography',
];

export interface CuratedPreset {
  id: string;
  title: string;
  author: string;
  category: PresetCategory;
  type: PresetType;
  ratio: PresetRatio;
  url: string;
  note: string;
}

export const CURATED_PRESETS: CuratedPreset[] = [
  {
    id: 'cur_beat_switch',
    title: 'Beat Switch Jedag Jedug',
    author: 'Komunitas Editcher',
    category: 'Jedag-Jedug',
    type: 'XML',
    ratio: '9:16',
    url: 'https://www.tiktok.com/search?q=preset%20jedag%20jedug%20alight%20motion',
    note: 'Zoom punch di setiap beat 128 BPM, 12 detik, siap diganti audio.',
  },
  {
    id: 'cur_hyper_zoom',
    title: 'Hyper Zoom Transition',
    author: 'Komunitas Editcher',
    category: 'Velocity',
    type: '5MB',
    ratio: '9:16',
    url: 'https://www.tiktok.com/search?q=preset%20velocity%20alight%20motion',
    note: 'Velocity cepat dengan motion blur 3 arah untuk transisi antar klip.',
  },
  {
    id: 'cur_smooth_velocity',
    title: 'Smooth Velocity Flow',
    author: 'Komunitas Editcher',
    category: 'Velocity',
    type: 'XML',
    ratio: '9:16',
    url: 'https://www.tiktok.com/search?q=preset%20smooth%20velocity%20edit',
    note: 'Kurva easing lembut, cocok untuk konten cinematic dan travel.',
  },
  {
    id: 'cur_camera_shake',
    title: 'Handheld Camera Shake',
    author: 'Komunitas Editcher',
    category: 'Shake',
    type: 'XML',
    ratio: '9:16',
    url: 'https://www.tiktok.com/search?q=preset%20shake%20alight%20motion',
    note: 'Goyangan kamera organik dengan seed acak agar tidak terasa berulang.',
  },
  {
    id: 'cur_bass_shake',
    title: 'Bass Drop Shake',
    author: 'Komunitas Editcher',
    category: 'Shake',
    type: '5MB',
    ratio: '9:16',
    url: 'https://www.tiktok.com/search?q=preset%20shake%20bass%20drop',
    note: 'Impuls shake pendek saat drop, hemat ukuran untuk preset 5MB.',
  },
  {
    id: 'cur_film_cc',
    title: 'Film Look Teal Orange',
    author: 'Komunitas Editcher',
    category: 'CC Aesthetic',
    type: 'XML',
    ratio: '16:9',
    url: 'https://www.tiktok.com/search?q=preset%20cc%20aesthetic%20alight%20motion',
    note: 'Color grading teal-orange dengan grain halus dan vignette lembut.',
  },
  {
    id: 'cur_soft_pastel',
    title: 'Soft Pastel Aesthetic',
    author: 'Komunitas Editcher',
    category: 'CC Aesthetic',
    type: 'XML',
    ratio: '1:1',
    url: 'https://www.tiktok.com/search?q=preset%20soft%20pastel%20feed',
    note: 'Lift shadow, saturasi rendah, highlight creamy untuk feed Instagram.',
  },
  {
    id: 'cur_korean_type',
    title: 'Korean Caption Typography',
    author: 'Komunitas Editcher',
    category: 'Typography',
    type: 'XML',
    ratio: '9:16',
    url: 'https://www.tiktok.com/search?q=preset%20typography%20alight%20motion',
    note: 'Layer teks bertumpuk dengan animasi naik per kata.',
  },
  {
    id: 'cur_lyric_pop',
    title: 'Lyric Pop Bounce',
    author: 'Komunitas Editcher',
    category: 'Typography',
    type: '5MB',
    ratio: '9:16',
    url: 'https://www.tiktok.com/search?q=preset%20lyric%20alight%20motion',
    note: 'Teks lirik memantul mengikuti beat, aman untuk klip vertikal.',
  },
  {
    id: 'cur_drive_bundle',
    title: 'Bundle Preset Drive 2026',
    author: 'Komunitas Editcher',
    category: 'Jedag-Jedug',
    type: 'Drive',
    ratio: '9:16',
    url: 'https://www.tiktok.com/search?q=preset%20alight%20motion%20drive',
    note: 'Kumpulan preset dari kreator publik, tautan tersimpan di Google Drive.',
  },
];

export function allCategories(): string[] {
  return [...CATEGORIES];
}
