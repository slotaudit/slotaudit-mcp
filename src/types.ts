export interface StudyMode {
  counted_rounds: number;
  stated_rtp_percent: number | null;
  observed_return_percent: number;
  return_percent_interval_95: [number, number] | null;
  /** The page's headline: the middle 100-spin stretch, whole percent as printed; null for bought features. */
  middle_100_spin_return_percent?: number | null;
  /** Share of 100-spin stretches that ended ahead, 0 to 1; null for bought features. */
  share_of_100_spin_stretches_ahead?: number | null;
}
export interface Study {
  id: string;
  slot: string;
  slot_slug: string;
  studio: string;
  page: string;
  published: string;
  dataset_digest?: string;
  files: { folder?: string; rounds: string; analysis?: string; manifest?: string };
  modes: Record<string, StudyMode>;
  /** One sentence the page puts beside the counted return, such as how few rounds carry it. Not in every version of the file. */
  note?: string;
  /** Later counts of the same slot, each registered on its own. Never added up with the first or averaged. */
  repeats?: StudyRepeat[];
}
export interface StudyRepeat {
  dataset_digest?: string;
  registered_at?: string;
  files: { folder?: string; rounds: string; analysis?: string; manifest?: string };
  modes: Record<string, StudyMode>;
}
export interface StudiesFile { studies: Study[] }

export interface CasinoRow {
  id: string;
  checked: string;
  country: string;
  country_name: string;
  regulator: string;
  casino: string;
  domain: string;
  licence_holder: string | null;
  slot: string;
  slot_page: string;
  studio: string;
  studio_top_rtp: number | null;
  studio_top_basis: string | null;
  stated_rtp: number | null;
  stated_as_printed: string | null;
  state: string;
  compared: boolean;
  below_top: boolean | null;
  difference_points: number | null;
  cost_per_100_credits: number | null;
  stated_is_a_listed_version: boolean | null;
  own_jackpot: unknown;
  counted_once_with: string | null;
  casino_page: string;
  country_page: string;
}
export interface CasinoFile { reading_rules?: string[]; totals?: unknown; figures: CasinoRow[] }

export interface SlotFacts {
  slug: string;
  name: string;
  studio: string;
  page: string;
  card?: string | null;
  stated_rtp: number | null;
  stated_rtp_versions: number[] | null;
  stated_rtp_range: string | null;
  max_win_times_bet: number | null;
  /** What the source calls that figure. Absent in files from before 26 December 2026. */
  max_win_basis?: "max_win" | "max_exposure" | null;
  /** The highest win the studio says it has seen, where it states no maximum above it. Not a limit. */
  highest_win_seen_times_bet?: number | null;
  /** Only on a slot where the studio prints one. */
  alternative_rtp?: number;
  /** Only on a slot where the studio prints one: the version for Germany. */
  german_rtp?: number;
  volatility_in_studio_words: string | null;
  bonus_buy_price_low: number | null;
  bonus_buy_price_high: number | null;
  free_spins_one_in: number | null;
  hit_rate_percent: number | null;
  released: string | null;
  counted_by_slotaudit: boolean;
  studio_source: string;
  read_on: string;
}
export interface SlotFile { slot: SlotFacts }

export interface SearchIndexSlot { s: string; n: string; p: string }
export interface SearchIndex { slots: SearchIndexSlot[] }

export interface ToolResult {
  text: string;
  data: Record<string, unknown>;
  isError?: boolean;
}
