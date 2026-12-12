export interface PlaylistView {
  id: string;
  title: string;
  privacy: string;
  lastModifiedAt: string | null;
  numberOfItems: number | null;
}

export interface PlaylistResult {
  playlists: PlaylistView[];
  error: string | null;
}

export interface PlaylistStepData {
  selected: string | null;
  change: boolean;
  playlists: Promise<PlaylistResult>;
}
