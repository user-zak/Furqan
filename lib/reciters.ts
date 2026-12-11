export type RecitationSource = 'everyayah' | 'mp3quran'

/** The ten canonical narrations (riwayat) available from MP3Quran. */
export type QiraatId =
  | 'hafs'
  | 'shubah'
  | 'warsh'
  | 'qalon'
  | 'duri_abi_amr'
  | 'susi'
  | 'bizzi'
  | 'qunbul'
  | 'ibn_dhakwan'
  | 'khalaf'
  | 'duri_kisai'
  | 'rowis_rawh'

export interface QiraatInfo {
  id: QiraatId
  /** Full narration name, e.g. "Hafs 'an 'Asim". */
  label: string
  /** Compact chip label. */
  short: string
}

export const QIRAAT: QiraatInfo[] = [
  { id: 'hafs', label: "Hafs 'an 'Asim", short: 'Hafs' },
  { id: 'shubah', label: "Shu'bah 'an 'Asim", short: "Shu'bah" },
  { id: 'warsh', label: "Warsh 'an Nafi'", short: 'Warsh' },
  { id: 'qalon', label: "Qalun 'an Nafi'", short: 'Qalun' },
  { id: 'duri_abi_amr', label: "Al-Duri 'an Abu 'Amr", short: 'Al-Duri' },
  { id: 'susi', label: "Al-Susi 'an Abu 'Amr", short: 'Al-Susi' },
  { id: 'bizzi', label: "Al-Bizzi 'an Ibn Kathir", short: 'Al-Bizzi' },
  { id: 'qunbul', label: "Qunbul 'an Ibn Kathir", short: 'Qunbul' },
  { id: 'ibn_dhakwan', label: "Ibn Dhakwan 'an Ibn 'Amir", short: 'Ibn Dhakwan' },
  { id: 'khalaf', label: "Khalaf 'an Hamzah", short: 'Khalaf' },
  { id: 'duri_kisai', label: "Al-Duri 'an Al-Kisa'i", short: "Al-Kisa'i" },
  { id: 'rowis_rawh', label: "Ruways & Rawh 'an Ya'qub", short: "Ya'qub" },
]

export function getQiraat(id: QiraatId): QiraatInfo {
  return QIRAAT.find((q) => q.id === id) ?? QIRAAT[0]
}

export type RecitationStyle = 'Murattal' | 'Mujawwad' | "Mu'allim"

export interface Reciter {
  id: string
  name: string
  source: RecitationSource
  /** EveryAyah folder name, or mp3quran server base URL (no trailing slash). */
  folder: string
  /** Full-surah MP3 base URL on mp3quran.net (used by Listen). */
  mp3quranBase: string
  /** Where a surah's file lives when it is not `<base>/001.mp3`; `{n}` is the surah number. */
  surahUrlTemplate?: string
  /** Narration this recitation follows. */
  qiraat: QiraatId
  /** Recitation pace/style. */
  style: RecitationStyle
  /** Two-stop gradient for the reciter avatar (used as fallback + tint). */
  accent: [string, string]
  /** Portrait photo, when we have one. */
  photoUrl?: string
  /** Well-known, mainstream reciter — shown under the "Top" filter. */
  top?: boolean
  /** The surahs recorded in full, for a reciter who has not recorded them all; Listen offers only these. */
  surahs?: readonly number[]
  /** A verified qari the admin added (lib/listen-qaris.ts): each surah's own recording, by number. */
  surahUrls?: Readonly<Record<number, string>>
  /** A verified qari's country (two letters) and city, for "Local reciters". */
  country?: string
  city?: string
  /** Their name in Arabic script, when known. */
  nameAr?: string
  /** Their Qari account, when they have one. */
  username?: string
  /** Set for the verified qaris the admin added, whose ayah timings come from their check. */
  local?: boolean
  /** A verified qari the admin also offers in Read. */
  inRead?: boolean
  /**
   * Where the audio comes from, shown under the reciter's name wherever it plays, linked to their
   * page there. Set for audio streamed from a library whose terms ask for credit (Way2Quran). Such
   * audio may only be streamed, never kept, so Listen offers no download for it.
   */
  credit?: { text: string; url: string }
}

/**
 * Way2Quran's public API terms (way2quran.com/en/api-terms): stream from media.way2quran.com only,
 * never copy or keep the files, and show "Way2Quran" linked to the reciter's page wherever it plays.
 */
function WAY2QURAN(slug: string): { text: string; url: string } {
  return { text: 'Way2Quran', url: `https://way2quran.com/en/reciters/${slug}` }
}

/** Audio that may only be streamed: its terms forbid keeping a copy, so it is never downloaded. */
export function isStreamOnly(reciter: Pick<Reciter, 'credit'>): boolean {
  return Boolean(reciter.credit)
}

/** The public libraries Listen streams from, credited by the host their files come from. */
const LIBRARY_CREDITS: ReadonlyArray<[host: string, credit: { text: string; url: string }]> = [
  ['mp3quran.net', { text: 'MP3Quran', url: 'https://mp3quran.net' }],
  ['quranicaudio.com', { text: 'QuranicAudio', url: 'https://quranicaudio.com' }],
]

/**
 * Where a reciter's Listen audio comes from, to credit under their name: their own `credit` when
 * set (Way2Quran), else the public library their files are streamed from. Nothing for our own
 * recordings (local qaris, Hassan Al-Wajdi).
 */
export function audioCreditFor(
  reciter: Pick<Reciter, 'credit' | 'mp3quranBase' | 'surahUrlTemplate'>,
): { text: string; url: string } | undefined {
  if (reciter.credit) return reciter.credit
  const source = reciter.surahUrlTemplate || reciter.mp3quranBase
  let host = ''
  try {
    host = new URL(source).hostname
  } catch {
    return undefined
  }
  return LIBRARY_CREDITS.find(([h]) => host === h || host.endsWith(`.${h}`))?.[1]
}

/**
 * Hassan Al-Wajdi's full surahs live in our own R2 bucket, "recitations",
 * as 001.mp3 … 114.mp3 at its root. This is the bucket's public address — the
 * …r2.cloudflarestorage.com one needs signed requests and cannot be played.
 * Offline downloads fetch the files, so the bucket needs a CORS rule allowing
 * GET from the app as well.
 */
const HASSAN_AL_WAJDI_AUDIO = 'https://pub-0d4d974a9cad4a92b81667e5b4f5523f.r2.dev'

/** A calm, varied palette so each reciter card is distinguishable. */
const A = {
  gold: ['#f0c877', '#d29a3c'] as [string, string],
  violet: ['#8163ef', '#4b39a2'] as [string, string],
  teal: ['#47c6d4', '#2a8fa0'] as [string, string],
  emerald: ['#63d1a8', '#2f9e75'] as [string, string],
  rose: ['#f27ba4', '#c9527e'] as [string, string],
  amber: ['#f5b263', '#d1802c'] as [string, string],
  indigo: ['#7d8cf0', '#4756c4'] as [string, string],
  sky: ['#6bb8f5', '#2f7fc4'] as [string, string],
  plum: ['#c07be0', '#8b45ad'] as [string, string],
  sand: ['#d9c08a', '#b0914f'] as [string, string],
}

export const RECITERS: Reciter[] = [
  // ---- Ayah-by-ayah capable (EveryAyah) — usable in Read and Listen ----
  {
    id: 'alafasy',
    top: true,
    photoUrl: '/reciters/mishary-alafasy.jpg',
    name: 'Mishary Alafasy',
    source: 'everyayah',
    folder: 'Alafasy_128kbps',
    mp3quranBase: 'https://server8.mp3quran.net/afs',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.gold,
  },
  {
    id: 'husary',
    top: true,
    photoUrl: '/reciters/mahmoud-khalil-al-hosary.jpg',
    name: 'Mahmoud Al-Husary',
    source: 'everyayah',
    folder: 'Husary_128kbps',
    mp3quranBase: 'https://server13.mp3quran.net/husr',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.emerald,
  },
  {
    id: 'minshawi',
    top: true,
    photoUrl: '/reciters/muhammad-siddiq-al-minshawi.jpg',
    name: 'Mohamed Siddiq Al-Minshawi',
    source: 'everyayah',
    folder: 'Minshawy_Murattal_128kbps',
    mp3quranBase: 'https://server10.mp3quran.net/minsh',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.teal,
  },
  {
    id: 'abdulbasit',
    top: true,
    photoUrl: '/reciters/abdul-basit-abdul-samad.jpg',
    name: 'Abdul Basit Abdul Samad',
    source: 'everyayah',
    folder: 'Abdul_Basit_Murattal_192kbps',
    mp3quranBase: 'https://server7.mp3quran.net/basit',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.violet,
  },
  {
    id: 'sudais',
    top: true,
    photoUrl: '/reciters/abdul-rahman-al-sudais.jpg',
    name: 'Abdur-Rahman As-Sudais',
    source: 'everyayah',
    folder: 'Abdurrahmaan_As-Sudais_192kbps',
    mp3quranBase: 'https://server11.mp3quran.net/sds',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.indigo,
  },
  {
    id: 'maher',
    top: true,
    photoUrl: '/reciters/maher-almaikulai.jpg',
    name: 'Maher Al-Muaiqly',
    source: 'everyayah',
    folder: 'MaherAlMuaiqly128kbps',
    mp3quranBase: 'https://server12.mp3quran.net/maher',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.sky,
  },
  {
    id: 'ghamadi',
    top: true,
    photoUrl: '/reciters/saad-al-ghamdi.jpg',
    name: 'Saad Al-Ghamdi',
    source: 'everyayah',
    folder: 'Ghamadi_40kbps',
    mp3quranBase: 'https://server7.mp3quran.net/s_gmd',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.rose,
  },
  {
    id: 'shatri',
    top: true,
    photoUrl: '/reciters/abu-bakr-al-shatri.jpg',
    name: 'Abu Bakr Al-Shatri',
    source: 'everyayah',
    folder: 'Abu_Bakr_Ash-Shaatree_128kbps',
    mp3quranBase: 'https://server11.mp3quran.net/shatri',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.amber,
  },
  {
    id: 'qatami',
    top: true,
    photoUrl: '/reciters/naser-al-katamy.jpg',
    name: 'Nasser Al-Qatami',
    source: 'everyayah',
    folder: 'Nasser_Alqatami_128kbps',
    mp3quranBase: 'https://server6.mp3quran.net/qtm',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.plum,
  },

  // ---- Full-surah only (MP3Quran) — Hafs 'an 'Asim ----
  {
    id: 'shuraim',
    top: true,
    photoUrl: '/reciters/saud-al-shuraim.jpg',
    name: 'Saud Al-Shuraim',
    source: 'mp3quran',
    folder: 'https://server7.mp3quran.net/shur',
    mp3quranBase: 'https://server7.mp3quran.net/shur',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.indigo,
  },
  {
    id: 'ajmi',
    top: true,
    photoUrl: '/reciters/ahmed-al-agamy.jpg',
    name: 'Ahmad Al-Ajmi',
    source: 'mp3quran',
    folder: 'https://server10.mp3quran.net/ajm',
    mp3quranBase: 'https://server10.mp3quran.net/ajm',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.emerald,
  },
  {
    id: 'johany',
    top: true,
    photoUrl: '/reciters/abdullah-al-juhani.jpg',
    name: 'Abdullah Al Juhani',
    source: 'mp3quran',
    folder: 'https://server13.mp3quran.net/jhn',
    mp3quranBase: 'https://server13.mp3quran.net/jhn',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.sky,
  },
  {
    id: 'balilah',
    top: true,
    photoUrl: '/reciters/bandar-balila.jpg',
    name: 'Bandar Balilah',
    source: 'mp3quran',
    folder: 'https://server6.mp3quran.net/balilah',
    mp3quranBase: 'https://server6.mp3quran.net/balilah',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.gold,
  },
  {
    id: 'yasser_dosari',
    top: true,
    photoUrl: '/reciters/yasser-al-dosary.jpg',
    name: 'Yasser Al-Dosari',
    source: 'mp3quran',
    folder: 'https://server11.mp3quran.net/yasser',
    mp3quranBase: 'https://server11.mp3quran.net/yasser',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.violet,
  },
  {
    id: 'hani',
    top: true,
    photoUrl: '/reciters/hani-al-rifai.jpg',
    name: 'Hani Ar-Rifai',
    source: 'mp3quran',
    folder: 'https://server8.mp3quran.net/hani',
    mp3quranBase: 'https://server8.mp3quran.net/hani',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.teal,
  },
  {
    id: 'bukhatir',
    top: true,
    photoUrl: '/reciters/salah-boukhatir.jpg',
    name: 'Salah Bukhatir',
    source: 'mp3quran',
    folder: 'https://server8.mp3quran.net/bu_khtr',
    mp3quranBase: 'https://server8.mp3quran.net/bu_khtr',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.sand,
  },
  {
    id: 'twfeeq',
    top: true,
    photoUrl: '/reciters/tawfiq-al-sayegh.jpg',
    name: 'Tawfeeq As-Sayegh',
    source: 'mp3quran',
    folder: 'https://server6.mp3quran.net/twfeeq',
    mp3quranBase: 'https://server6.mp3quran.net/twfeeq',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.rose,
  },
  {
    id: 'ayyub',
    top: true,
    photoUrl: '/reciters/mohamed-ayoub.jpg',
    name: 'Mohammed Ayyub',
    source: 'mp3quran',
    folder: 'https://server8.mp3quran.net/ayyub',
    mp3quranBase: 'https://server8.mp3quran.net/ayyub',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.amber,
  },
  {
    id: 'banna',
    top: true,
    photoUrl: '/reciters/mahmoud-ali-al-banna.jpg',
    name: 'Mahmoud Ali Al-Banna',
    source: 'mp3quran',
    folder: 'https://server8.mp3quran.net/bna',
    mp3quranBase: 'https://server8.mp3quran.net/bna',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.plum,
  },
  {
    id: 'akdar',
    top: true,
    photoUrl: '/reciters/ibrahim-al-akhdar.jpeg',
    name: 'Ibrahim Al-Akhdar',
    source: 'mp3quran',
    folder: 'https://server6.mp3quran.net/akdr',
    mp3quranBase: 'https://server6.mp3quran.net/akdr',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.sand,
  },
  {
    id: 'qahtani',
    top: true,
    photoUrl: '/reciters/khalid-al-qahtani.jpg',
    name: 'Khaled Al-Qahtani',
    source: 'mp3quran',
    folder: 'https://server10.mp3quran.net/qht',
    mp3quranBase: 'https://server10.mp3quran.net/qht',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.indigo,
  },
  {
    id: 'huthaifi',
    top: true,
    name: 'Ali Al-Huthaifi',
    source: 'mp3quran',
    folder: 'https://server9.mp3quran.net/hthfi',
    mp3quranBase: 'https://server9.mp3quran.net/hthfi',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.emerald,
  },
  {
    id: 'aloosi',
    top: true,
    photoUrl: '/reciters/abdul-rahman-al-awsi.jpg',
    name: 'Abdulrahman Al-Aloosi',
    source: 'mp3quran',
    folder: 'https://server6.mp3quran.net/aloosi',
    mp3quranBase: 'https://server6.mp3quran.net/aloosi',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.teal,
  },
  {
    id: 'budair',
    top: true,
    photoUrl: '/reciters/salah-al-badir.jpg',
    name: 'Salah Al-Budair',
    source: 'mp3quran',
    folder: 'https://server6.mp3quran.net/s_bud',
    mp3quranBase: 'https://server6.mp3quran.net/s_bud',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.sky,
  },
  {
    id: 'mrifai',
    top: true,
    photoUrl: '/reciters/mahmoud-al-rifai.jpg',
    name: 'Mahmood Al-Rifai',
    source: 'mp3quran',
    folder: 'https://server11.mp3quran.net/mrifai',
    mp3quranBase: 'https://server11.mp3quran.net/mrifai',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.gold,
  },
  {
    id: 'a_ahmed',
    top: true,
    photoUrl: '/reciters/abdul-aziz-al-ahmad.jpg',
    name: 'Abdul Aziz Al-Ahmad',
    source: 'mp3quran',
    folder: 'https://server11.mp3quran.net/a_ahmed',
    mp3quranBase: 'https://server11.mp3quran.net/a_ahmed',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.violet,
  },
  {
    id: 'soufi',
    top: true,
    photoUrl: '/reciters/abdul-rashid-sufi.jpg',
    name: 'Abdul Rashid Sufi',
    source: 'mp3quran',
    folder: 'https://server16.mp3quran.net/soufi/Rewayat-Hafs-A-n-Assem',
    mp3quranBase: 'https://server16.mp3quran.net/soufi/Rewayat-Hafs-A-n-Assem',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.rose,
  },
  {
    // Way2Quran has these surahs from him in full (and short passages of others, left out here).
    id: 'abdul_rahman_musaad',
    photoUrl: '/reciters/abdul-rahman-musaad-v2.jpg',
    name: 'Abdul Rahman Musaad',
    source: 'mp3quran',
    folder: 'https://media.way2quran.com/abdul-rahman-musaad/hafs-an-asim',
    mp3quranBase: 'https://media.way2quran.com/abdul-rahman-musaad/hafs-an-asim',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.indigo,
    surahs: [11, 15, 17, 25, 32, 49, 67, 73, 78, 87, 88, 93, 94, 95, 100, 101, 107, 112, 113, 114],
    credit: WAY2QURAN('abdul-rahman-musaad'),
  },
  {
    // Way2Quran's 62 surahs from him, as it lists them.
    id: 'yusuf_kalo',
    photoUrl: '/reciters/yusuf_kalo.jpg',
    name: 'Yusuf Kalo',
    nameAr: 'يوسف كالو',
    source: 'mp3quran',
    folder: 'https://media.way2quran.com/yusuf-kalo/hafs-an-asim',
    mp3quranBase: 'https://media.way2quran.com/yusuf-kalo/hafs-an-asim',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.emerald,
    surahs: [1, 12, 13, 17, 18, 19, 20, 22, 32, 36, 37, 38, 50, 55, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 88, 89, 90, 91, 92, 93, 94, 95, 96, 97, 98, 99, 100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114],
    credit: WAY2QURAN('yusuf-kalo'),
  },
  {
    id: 'hadi_toure',
    photoUrl: '/reciters/hadi-toure.jpg',
    name: 'Hadi Toure',
    source: 'mp3quran',
    folder: 'https://download.quranicaudio.com/qdc/hadi_toure/mp3',
    mp3quranBase: 'https://download.quranicaudio.com/qdc/hadi_toure/mp3',
    surahUrlTemplate: 'https://download.quranicaudio.com/qdc/hadi_toure/mp3/{n}.mp3',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.teal,
  },

  // ---- Mujawwad / Mu'allim ----
  {
    id: 'minshawi_mujawwad',
    photoUrl: '/reciters/muhammad-siddiq-al-minshawi.jpg',
    name: 'Mohamed Siddiq Al-Minshawi',
    source: 'mp3quran',
    folder: 'https://server10.mp3quran.net/minsh/Almusshaf-Al-Mojawwad',
    mp3quranBase: 'https://server10.mp3quran.net/minsh/Almusshaf-Al-Mojawwad',
    qiraat: 'hafs',
    style: 'Mujawwad',
    accent: A.teal,
  },
  {
    id: 'maher_mujawwad',
    photoUrl: '/reciters/maher-almaikulai.jpg',
    name: 'Maher Al-Muaiqly',
    source: 'mp3quran',
    folder: 'https://server12.mp3quran.net/maher/Almusshaf-Al-Mojawwad',
    mp3quranBase: 'https://server12.mp3quran.net/maher/Almusshaf-Al-Mojawwad',
    qiraat: 'hafs',
    style: 'Mujawwad',
    accent: A.sky,
  },
  {
    id: 'tablawi_mujawwad',
    photoUrl: '/reciters/muhammad-mahmoud-al-tablawi.jpg',
    name: 'Mohammad Al-Tablawi',
    source: 'mp3quran',
    folder: 'https://server12.mp3quran.net/tblawi/Al-Mojawwad',
    mp3quranBase: 'https://server12.mp3quran.net/tblawi/Al-Mojawwad',
    qiraat: 'hafs',
    style: 'Mujawwad',
    accent: A.amber,
  },
  {
    id: 'minshawi_moalim',
    photoUrl: '/reciters/muhammad-siddiq-al-minshawi.jpg',
    name: 'Mohamed Siddiq Al-Minshawi',
    source: 'mp3quran',
    folder: 'https://server10.mp3quran.net/minsh/Almusshaf-Al-Mo-lim',
    mp3quranBase: 'https://server10.mp3quran.net/minsh/Almusshaf-Al-Mo-lim',
    qiraat: 'hafs',
    style: "Mu'allim",
    accent: A.emerald,
  },

  // ---- Other qira'at (narrations) ----
  {
    id: 'husary_warsh',
    photoUrl: '/reciters/mahmoud-khalil-al-hosary.jpg',
    name: 'Mahmoud Al-Husary',
    source: 'mp3quran',
    folder: 'https://server13.mp3quran.net/husr/Rewayat-Warsh-A-n-Nafi',
    mp3quranBase: 'https://server13.mp3quran.net/husr/Rewayat-Warsh-A-n-Nafi',
    qiraat: 'warsh',
    style: 'Murattal',
    accent: A.emerald,
  },
  {
    id: 'husary_qalon',
    photoUrl: '/reciters/mahmoud-khalil-al-hosary.jpg',
    name: 'Mahmoud Al-Husary',
    source: 'mp3quran',
    folder: 'https://server13.mp3quran.net/husr/Rewayat-Qalon-A-n-Nafi',
    mp3quranBase: 'https://server13.mp3quran.net/husr/Rewayat-Qalon-A-n-Nafi',
    qiraat: 'qalon',
    style: 'Murattal',
    accent: A.emerald,
  },
  {
    id: 'husary_duri',
    photoUrl: '/reciters/mahmoud-khalil-al-hosary.jpg',
    name: 'Mahmoud Al-Husary',
    source: 'mp3quran',
    folder: 'https://server13.mp3quran.net/husr/Rewayat-Aldori-A-n-Abi-Amr',
    mp3quranBase: 'https://server13.mp3quran.net/husr/Rewayat-Aldori-A-n-Abi-Amr',
    qiraat: 'duri_abi_amr',
    style: 'Murattal',
    accent: A.emerald,
  },
  {
    id: 'nourin_siddig',
    photoUrl: '/reciters/noreen-muhammad-siddiq.jpg',
    name: 'Noreen Mohammad Siddiq',
    source: 'mp3quran',
    folder: 'https://server16.mp3quran.net/nourin_siddig/Rewayat-Aldori-A-n-Abi-Amr',
    mp3quranBase: 'https://server16.mp3quran.net/nourin_siddig/Rewayat-Aldori-A-n-Abi-Amr',
    qiraat: 'duri_abi_amr',
    style: 'Murattal',
    accent: A.sand,
  },
  {
    id: 'soufi_susi',
    photoUrl: '/reciters/abdul-rashid-sufi.jpg',
    name: 'Abdul Rashid Sufi',
    source: 'mp3quran',
    folder: 'https://server16.mp3quran.net/soufi/Rewayat-Assosi-A-n-Abi-Amr',
    mp3quranBase: 'https://server16.mp3quran.net/soufi/Rewayat-Assosi-A-n-Abi-Amr',
    qiraat: 'susi',
    style: 'Murattal',
    accent: A.rose,
  },
  {
    id: 'soufi_khalaf',
    photoUrl: '/reciters/abdul-rashid-sufi.jpg',
    name: 'Abdul Rashid Sufi',
    source: 'mp3quran',
    folder: 'https://server16.mp3quran.net/soufi/Rewayat-Khalaf-A-n-Hamzah',
    mp3quranBase: 'https://server16.mp3quran.net/soufi/Rewayat-Khalaf-A-n-Hamzah',
    qiraat: 'khalaf',
    style: 'Murattal',
    accent: A.rose,
  },
  {
    id: 'deban_shubah',
    photoUrl: '/reciters/ahmed-diban.jpg',
    name: 'Ahmad Deban',
    source: 'mp3quran',
    folder: 'https://server16.mp3quran.net/deban/Rewayat-Sho-bah-A-n-Asim',
    mp3quranBase: 'https://server16.mp3quran.net/deban/Rewayat-Sho-bah-A-n-Asim',
    qiraat: 'shubah',
    style: 'Murattal',
    accent: A.plum,
  },
  {
    id: 'deban_bizzi',
    photoUrl: '/reciters/ahmed-diban.jpg',
    name: 'Ahmad Deban',
    source: 'mp3quran',
    folder: 'https://server16.mp3quran.net/deban/Rewayat-Albizi-A-n-Ibn-Katheer',
    mp3quranBase: 'https://server16.mp3quran.net/deban/Rewayat-Albizi-A-n-Ibn-Katheer',
    qiraat: 'bizzi',
    style: 'Murattal',
    accent: A.plum,
  },
  {
    id: 'deban_qunbul',
    photoUrl: '/reciters/ahmed-diban.jpg',
    name: 'Ahmad Deban',
    source: 'mp3quran',
    folder: 'https://server16.mp3quran.net/deban/Rewayat-Qunbol-A-n-Ibn-Katheer',
    mp3quranBase: 'https://server16.mp3quran.net/deban/Rewayat-Qunbol-A-n-Ibn-Katheer',
    qiraat: 'qunbul',
    style: 'Murattal',
    accent: A.plum,
  },
  {
    id: 'deban_warsh_azraq',
    photoUrl: '/reciters/ahmed-diban.jpg',
    name: 'Ahmad Deban',
    source: 'mp3quran',
    folder: 'https://server16.mp3quran.net/deban/Rewayat-Warsh-A-n-Nafi-Men-Tariq-Alazraq',
    mp3quranBase: 'https://server16.mp3quran.net/deban/Rewayat-Warsh-A-n-Nafi-Men-Tariq-Alazraq',
    qiraat: 'warsh',
    style: 'Murattal',
    accent: A.plum,
  },
  {
    id: 'saltany_ibn_dhakwan',
    photoUrl: '/reciters/muftah-al-saltani.jpg',
    name: 'Muftah As-Saltany',
    source: 'mp3quran',
    folder: 'https://server14.mp3quran.net/muftah_sultany/Rewayat_Ibn-Thakwan-A-n-Ibn-Amer',
    mp3quranBase: 'https://server14.mp3quran.net/muftah_sultany/Rewayat_Ibn-Thakwan-A-n-Ibn-Amer',
    qiraat: 'ibn_dhakwan',
    style: 'Murattal',
    accent: A.gold,
  },
  {
    id: 'abdullah_kisai',
    photoUrl: '/reciters/muhammad-abdul-hakim-al-abdullah.jpg',
    name: 'Mohammad Al-Abdullah',
    source: 'mp3quran',
    folder: 'https://server9.mp3quran.net/abdullah/Rewayat-AlDorai-A-n-Al-Kisa-ai',
    mp3quranBase: 'https://server9.mp3quran.net/abdullah/Rewayat-AlDorai-A-n-Al-Kisa-ai',
    qiraat: 'duri_kisai',
    style: 'Murattal',
    accent: A.indigo,
  },
  {
    id: 'mazroyee_rowis',
    photoUrl: '/reciters/yasser-al-mazroui.jpg',
    name: 'Yasser Al-Mazroyee',
    source: 'mp3quran',
    folder: 'https://server9.mp3quran.net/mzroyee',
    mp3quranBase: 'https://server9.mp3quran.net/mzroyee',
    qiraat: 'rowis_rawh',
    style: 'Murattal',
    accent: A.sky,
  },
  {
    id: 'qari_warsh',
    photoUrl: '/reciters/yassin-al-jazairi.jpeg',
    name: 'Yassin Al-Jazairi',
    source: 'mp3quran',
    folder: 'https://server11.mp3quran.net/qari',
    mp3quranBase: 'https://server11.mp3quran.net/qari',
    qiraat: 'warsh',
    style: 'Murattal',
    accent: A.amber,
  },
  {
    id: 'trablsi_qalon',
    name: 'Ahmed At-Trabulsi',
    source: 'mp3quran',
    folder: 'https://server10.mp3quran.net/trablsi',
    mp3quranBase: 'https://server10.mp3quran.net/trablsi',
    qiraat: 'qalon',
    style: 'Murattal',
    accent: A.teal,
  },

  // ---- More top reciters (way2quran.com photos + mp3quran audio) ----
  {
    id: 'mustafa_ismail',
    top: true,
    photoUrl: '/reciters/mustafa-ismail.jpg',
    name: 'Mustafa Ismail',
    source: 'mp3quran',
    folder: 'https://server8.mp3quran.net/mustafa/',
    mp3quranBase: 'https://server8.mp3quran.net/mustafa/',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.gold,
  },
  {
    id: 'majed_zamil',
    photoUrl: '/reciters/majed-al-zamil.jpg',
    name: 'Majed Al-Zamil',
    source: 'mp3quran',
    folder: 'https://server9.mp3quran.net/zaml/',
    mp3quranBase: 'https://server9.mp3quran.net/zaml/',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.violet,
  },
  {
    id: 'maher_shakhashero',
    photoUrl: '/reciters/maher-shakhashero.jpg',
    name: 'Maher Shakhashero',
    source: 'mp3quran',
    folder: 'https://server10.mp3quran.net/shaksh/',
    mp3quranBase: 'https://server10.mp3quran.net/shaksh/',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.teal,
  },
  {
    id: 'jamal_shaker',
    photoUrl: '/reciters/jamal-shaker-abdullah.jfif',
    name: 'Jamal Shaker Abdullah',
    source: 'mp3quran',
    folder: 'https://server6.mp3quran.net/jamal/',
    mp3quranBase: 'https://server6.mp3quran.net/jamal/',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.emerald,
  },
  {
    id: 'abdullah_kandari',
    photoUrl: '/reciters/abdullah-al-kandari.jpg',
    name: 'Abdullah Al-Kandari',
    source: 'mp3quran',
    folder: 'https://server10.mp3quran.net/Abdullahk/',
    mp3quranBase: 'https://server10.mp3quran.net/Abdullahk/',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.rose,
  },
  {
    id: 'ahmed_amer',
    photoUrl: '/reciters/ahmed-amer.jpg',
    name: 'Ahmed Amer',
    source: 'mp3quran',
    folder: 'https://server10.mp3quran.net/Aamer/',
    mp3quranBase: 'https://server10.mp3quran.net/Aamer/',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.amber,
  },
  {
    id: 'abdulbadi_ghailan',
    photoUrl: '/reciters/abdulbadi-ghailan.jpg',
    name: 'Abdulbadi Ghailan',
    source: 'mp3quran',
    folder: 'https://server16.mp3quran.net/A-Ghailan/Rewayat-Hafs-A-n-Assem/',
    mp3quranBase: 'https://server16.mp3quran.net/A-Ghailan/Rewayat-Hafs-A-n-Assem/',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.indigo,
  },
  {
    id: 'junaid_abdullah',
    photoUrl: '/reciters/junaid-adam-abdullah.jpg',
    name: 'Junaid Adam Abdullah',
    source: 'mp3quran',
    folder: 'https://server16.mp3quran.net/J-Abdullah/Rewayat-Hafs-A-n-Assem/',
    mp3quranBase: 'https://server16.mp3quran.net/J-Abdullah/Rewayat-Hafs-A-n-Assem/',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.sky,
  },
  {
    id: 'alijon_qori',
    name: 'Alijon Qori',
    source: 'mp3quran',
    folder: 'https://server16.mp3quran.net/Alijon/Rewayat-Hafs-A-n-Assem/',
    mp3quranBase: 'https://server16.mp3quran.net/Alijon/Rewayat-Hafs-A-n-Assem/',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.plum,
  },
  {
    id: 'asim_luhaidan',
    photoUrl: '/reciters/asim-al-luhaidan.jpg',
    name: 'Asim Al-Luhaidan',
    source: 'mp3quran',
    folder: 'https://server7.mp3quran.net/asim/Rewayat-Hafs-A-n-Assem/',
    mp3quranBase: 'https://server7.mp3quran.net/asim/Rewayat-Hafs-A-n-Assem/',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.sand,
  },
  {
    id: 'raad_kurdi',
    photoUrl: '/reciters/raad-al-kurdi.jpg',
    name: 'Raad Al-Kurdi',
    source: 'mp3quran',
    folder: 'https://server6.mp3quran.net/kurdi/',
    mp3quranBase: 'https://server6.mp3quran.net/kurdi/',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.gold,
  },
  {
    id: 'marwan_alakri',
    name: 'Marwan Alakri',
    source: 'mp3quran',
    folder: 'https://server16.mp3quran.net/m_akri/Rewayat-Qalon-A-n-Nafi/',
    mp3quranBase: 'https://server16.mp3quran.net/m_akri/Rewayat-Qalon-A-n-Nafi/',
    qiraat: 'qalon',
    style: 'Murattal',
    accent: A.violet,
  },
  {
    id: 'abdullah_khalaf',
    photoUrl: '/reciters/abdullah-al-khalaf.jpg',
    name: 'Abdullah Al-Khalaf',
    source: 'mp3quran',
    folder: 'https://server14.mp3quran.net/khalf/',
    mp3quranBase: 'https://server14.mp3quran.net/khalf/',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.teal,
  },
  {
    id: 'dawood_hamza',
    photoUrl: '/reciters/dawood-hamza.jpg',
    name: 'Dawood Hamza',
    source: 'mp3quran',
    folder: 'https://server9.mp3quran.net/hamza/',
    mp3quranBase: 'https://server9.mp3quran.net/hamza/',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.emerald,
  },
  {
    id: 'nasser_almajed',
    photoUrl: '/reciters/nasser-almajed.jpg',
    name: 'Nasser Almajed',
    source: 'mp3quran',
    folder: 'https://server14.mp3quran.net/nasser_almajed/',
    mp3quranBase: 'https://server14.mp3quran.net/nasser_almajed/',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.rose,
  },
  {
    id: 'saad_almqren',
    photoUrl: '/reciters/saad-almqren.jpg',
    name: 'Saad Almqren',
    source: 'mp3quran',
    folder: 'https://server16.mp3quran.net/saad/Rewayat-Hafs-A-n-Assem/',
    mp3quranBase: 'https://server16.mp3quran.net/saad/Rewayat-Hafs-A-n-Assem/',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.amber,
  },
  {
    id: 'abdullah_kamel',
    photoUrl: '/reciters/abdullah-kamel.jpg',
    name: 'Abdullah Kamel',
    source: 'mp3quran',
    folder: 'https://server16.mp3quran.net/kamel/Rewayat-Hafs-A-n-Assem/',
    mp3quranBase: 'https://server16.mp3quran.net/kamel/Rewayat-Hafs-A-n-Assem/',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.indigo,
  },
  {
    id: 'okasha_kameny',
    photoUrl: '/reciters/okasha-kameny.jpg',
    name: 'Okasha Kameny',
    source: 'mp3quran',
    folder: 'https://server16.mp3quran.net/okasha/Rewayat-Albizi-A-n-Ibn-Katheer/',
    mp3quranBase: 'https://server16.mp3quran.net/okasha/Rewayat-Albizi-A-n-Ibn-Katheer/',
    qiraat: 'bizzi',
    style: 'Murattal',
    accent: A.sky,
  },
  {
    id: 'mahmoud_abdel_hakam',
    photoUrl: '/reciters/mahmoud-abdel-hakam.jpg',
    name: 'Mahmoud Abdul Hakam',
    source: 'mp3quran',
    folder: 'https://server16.mp3quran.net/m_abdelhakam/Rewayat-Hafs-A-n-Assem/',
    mp3quranBase: 'https://server16.mp3quran.net/m_abdelhakam/Rewayat-Hafs-A-n-Assem/',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.plum,
  },
  {
    id: 'saleh_alquraishi',
    photoUrl: '/reciters/saleh-alquraishi.jpg',
    name: 'Saleh Alquraishi',
    source: 'mp3quran',
    folder: 'https://server16.mp3quran.net/s_alquraishi/Rewayat-Hafs-A-n-Assem/',
    mp3quranBase: 'https://server16.mp3quran.net/s_alquraishi/Rewayat-Hafs-A-n-Assem/',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.sand,
  },
  {
    id: 'ibrahim_asiri',
    photoUrl: '/reciters/ibrahim-al-asiri.jpg',
    name: 'Ibrahim Al-Asiri',
    source: 'mp3quran',
    folder: 'https://server6.mp3quran.net/3siri/',
    mp3quranBase: 'https://server6.mp3quran.net/3siri/',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.gold,
  },
  {
    id: 'saleh_alshamrani',
    photoUrl: '/reciters/saleh-alshamrani.jpg',
    name: 'Saleh Alshamrani',
    source: 'mp3quran',
    folder: 'https://server16.mp3quran.net/shamrani/Rewayat-Hafs-A-n-Assem/',
    mp3quranBase: 'https://server16.mp3quran.net/shamrani/Rewayat-Hafs-A-n-Assem/',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.violet,
  },
  {
    id: 'sahl_yassin',
    photoUrl: '/reciters/sahl-yassin.jpg',
    name: 'Sahl Yassin',
    source: 'mp3quran',
    folder: 'https://server6.mp3quran.net/shl/',
    mp3quranBase: 'https://server6.mp3quran.net/shl/',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.teal,
  },
  {
    id: 'saleh_habdan',
    photoUrl: '/reciters/saleh-al-habdan.jpg',
    name: 'Saleh Al-Habdan',
    source: 'mp3quran',
    folder: 'https://server6.mp3quran.net/habdan/',
    mp3quranBase: 'https://server6.mp3quran.net/habdan/',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.emerald,
  },
  {
    id: 'abdullah_khayyat',
    photoUrl: '/reciters/abdullah-al-khayyat.jpg',
    name: 'Abdullah Al-Khayyat',
    source: 'mp3quran',
    folder: 'https://server12.mp3quran.net/kyat/',
    mp3quranBase: 'https://server12.mp3quran.net/kyat/',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.rose,
  },
  {
    id: 'ali_jaber',
    top: true,
    photoUrl: '/reciters/ali-jaber.jpg',
    name: 'Ali Jaber',
    source: 'mp3quran',
    folder: 'https://server11.mp3quran.net/a_jbr/',
    mp3quranBase: 'https://server11.mp3quran.net/a_jbr/',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.amber,
  },
  {
    id: 'omar_qazabri',
    photoUrl: '/reciters/omar-al-qazabri.jpg',
    name: 'Omar Al-Qazabri',
    source: 'mp3quran',
    folder: 'https://server9.mp3quran.net/omar_warsh/',
    mp3quranBase: 'https://server9.mp3quran.net/omar_warsh/',
    qiraat: 'warsh',
    style: 'Murattal',
    accent: A.indigo,
  },
  {
    id: 'fares_abbad',
    top: true,
    photoUrl: '/reciters/fares-abbad.jpg',
    name: 'Fares Abbad',
    source: 'mp3quran',
    folder: 'https://server8.mp3quran.net/frs_a/',
    mp3quranBase: 'https://server8.mp3quran.net/frs_a/',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.sky,
  },
  {
    id: 'yasser_qurashi',
    photoUrl: '/reciters/yasser-al-qurashi.jpg',
    name: 'Yasser Al-Qurashi',
    source: 'mp3quran',
    folder: 'https://server9.mp3quran.net/qurashi/',
    mp3quranBase: 'https://server9.mp3quran.net/qurashi/',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.plum,
  },
  {
    id: 'hazaa_balushi',
    photoUrl: '/reciters/hazaa-al-balushi.jpg',
    name: 'Hazaa Al-Balushi',
    source: 'mp3quran',
    folder: 'https://server11.mp3quran.net/hazza/',
    mp3quranBase: 'https://server11.mp3quran.net/hazza/',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.sand,
    // MP3Quran has 91 surahs from him; asked for any other, it sends Minshawi's recording instead.
    surahs: [
      1, 6, 8, 12, 13, 14, 15, 17, 18, 19, 20, 21, 22, 25, 29, 30, 31, 32, 34, 35, 36, 37, 38, 39, 40, 41,
      42, 43, 44, 45, 46, 47, 49, 50, 51, 52, 53, 54, 55, 56, 57, 61, 63, 67, 68, 69, 70, 71, 72, 73, 74, 75,
      76, 77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 88, 89, 90, 91, 92, 93, 94, 95, 96, 97, 98, 99, 100,
      101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114,
    ],
  },
  {
    id: 'idris_abkar',
    photoUrl: '/reciters/idris-abkar.jpg',
    name: 'Idris Abkar',
    source: 'mp3quran',
    folder: 'https://server6.mp3quran.net/abkr/',
    mp3quranBase: 'https://server6.mp3quran.net/abkr/',
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.emerald,
  },
  {
    id: 'hassan_al_wajdi',
    photoUrl: '/reciters/hassan-al-wajdi.jpg',
    name: 'Hassan Al-Wajdi',
    source: 'mp3quran',
    folder: HASSAN_AL_WAJDI_AUDIO,
    mp3quranBase: HASSAN_AL_WAJDI_AUDIO,
    qiraat: 'hafs',
    style: 'Murattal',
    accent: A.teal,
  },
]

/**
 * The reciter a new install starts on, in Read and Listen: Sheikh Abdul Rashid Sufi
 * (Hafs). His MP3Quran recording has ayah timings, so Read can follow it ayah by ayah.
 * Anyone who has already picked a reciter keeps theirs.
 */
export const DEFAULT_RECITER_ID = 'soufi'

/**
 * The verified qaris the admin has added to Listen (lib/verified-reciters.ts fills this from the
 * server, and from what was saved on the phone before it).
 */
let localReciters: Reciter[] = []
const LOCAL_RECITERS_EVENT = 'naba-local-reciters'

export function setLocalReciters(list: Reciter[]): void {
  localReciters = list
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(LOCAL_RECITERS_EVENT))
}

export function getLocalReciters(): Reciter[] {
  return localReciters
}

/** Calls `listener` whenever the verified qaris change; returns how to stop. */
export function onLocalRecitersChange(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {}
  window.addEventListener(LOCAL_RECITERS_EVENT, listener)
  return () => window.removeEventListener(LOCAL_RECITERS_EVENT, listener)
}

/** The built-in reciters and the verified qaris together. */
export function allReciters(): Reciter[] {
  return localReciters.length ? [...RECITERS, ...localReciters] : RECITERS
}

/**
 * The reciter Read plays a surah in: the one chosen, unless it is a verified qari who has not
 * recorded that surah, when the default reciter stands in for it.
 */
export function readPlaybackReciterId(reciterId: string, surah: number): string {
  const reciter = getReciterById(reciterId)
  return reciter.local && surah && !hasSurah(reciter, surah) ? DEFAULT_RECITER_ID : reciter.id
}

export function getReciterById(id: string): Reciter {
  return RECITERS.find((r) => r.id === id) ?? localReciters.find((r) => r.id === id) ?? RECITERS[0]
}

/** Whether `id` is a reciter this phone knows of (a verified qari only once the list has come). */
export function isKnownReciter(id: string): boolean {
  return RECITERS.some((r) => r.id === id) || localReciters.some((r) => r.id === id)
}

/**
 * All recorded narrations/styles for the same person as `reciter` (matched by
 * exact display name), sorted with Hafs first. Includes `reciter` itself.
 */
export function getReciterVariants(reciter: Reciter): Reciter[] {
  const variants = allReciters().filter((r) => r.name === reciter.name)
  return variants.sort((a, b) => {
    if (a.qiraat === b.qiraat) return a.style === b.style ? 0 : a.style === 'Murattal' ? -1 : 1
    if (a.qiraat === 'hafs') return -1
    if (b.qiraat === 'hafs') return 1
    return getQiraat(a.qiraat).short.localeCompare(getQiraat(b.qiraat).short)
  })
}

/**
 * One recording per narration by this reciter, Hafs first — "Also recites in".
 * Where a narration was recorded more than once, the murattal one stands for it.
 */
export function narrationChoices(reciter: Reciter): Reciter[] {
  const byQiraat = new Map<QiraatId, Reciter>()
  for (const variant of getReciterVariants(reciter)) {
    const existing = byQiraat.get(variant.qiraat)
    if (!existing || (variant.style === 'Murattal' && existing.style !== 'Murattal')) {
      byQiraat.set(variant.qiraat, variant)
    }
  }
  return [...byQiraat.values()]
}

/** Reciters marked as well-known/mainstream — the "Top" filter. */
export function topReciters(): Reciter[] {
  return RECITERS.filter((r) => r.top)
}

/**
 * Reciters whose whole-surah recording comes with the start and end of every ayah
 * (Quran.com's chapter recitations, which carry the timings). Read plays these
 * as one continuous recording and follows the timings, so there is no gap between
 * ayat. The number is Quran.com's reciter id.
 */
const TIMED_SURAH_RECITERS: Record<string, number> = {
  alafasy: 7,
  husary: 6,
  minshawi: 9,
  abdulbasit: 2,
  sudais: 3,
  shatri: 4,
  shuraim: 10,
  hani: 5,
  ghamadi: 13,
  fares_abbad: 14,
  sahl_yassin: 17,
  bukhatir: 18,
  ajmi: 19,
}

/**
 * The same for reciters MP3Quran keeps timings for (its ayat_timing endpoint), keyed to the id of
 * the recording there. Only Hafs 'an 'Asim: the other narrations number their ayat differently.
 * Each was checked to be the very file this app plays (same size, surahs 1 and 112) with timings
 * for every ayah of all 114 surahs (November 2026). Left out: Ali Al-Huthaifi (id 74), whose
 * timings run one ayah behind in every surah. Al-Juhani's An-Nisa stops at 165, so that one surah
 * is treated as untimed (app/api/ayah/route.ts).
 */
const MP3QURAN_TIMED_RECITERS: Record<string, number> = {
  soufi: 258,
  johany: 62,
  balilah: 217,
  yasser_dosari: 92,
  twfeeq: 17,
  ayyub: 109,
  akdar: 1,
  qahtani: 21,
  aloosi: 225,
  budair: 43,
  a_ahmed: 55,
  maher_mujawwad: 133,
  majed_zamil: 139,
  ahmed_amer: 203,
  raad_kurdi: 221,
  abdullah_khalaf: 244,
  dawood_hamza: 25,
  ibrahim_asiri: 3,
  saleh_alshamrani: 300,
  saleh_habdan: 42,
  abdullah_khayyat: 61,
  ali_jaber: 76,
  idris_abkar: 12,
}

/**
 * Reciters whose timings ship with the app (lib/reciter-timings/<id>.json), for whole-surah
 * recordings no public API has timings for.
 */
const BUNDLED_TIMED_RECITERS = new Set(['hadi_toure'])

export type TimedSurahSource =
  | { source: 'quran.com' | 'mp3quran'; id: number }
  | { source: 'local' | 'naba'; id: string }

/**
 * Listen's own recordings MP3Quran keeps ayah timings for, beyond the ones above: the whole-surah
 * file Listen plays is the timed one (same size, surahs 1 and 112), though Read plays these
 * reciters from other files (ayah by ayah, or Quran.com's recording with Quran.com's timings).
 * Every surah was checked (November 2026); the few with an ayah missing or extra (Husary's
 * Al-Fatihah, Minshawi's At-Tawbah, four of Shuraim's) are refused by app/api/ayah/route.ts.
 */
const LISTEN_MP3QURAN_TIMINGS: Record<string, number> = {
  husary: 118,
  minshawi: 112,
  sudais: 54,
  ghamadi: 30,
  shatri: 4,
  qatami: 86,
  shuraim: 31,
  ajmi: 5,
  hani: 89,
  bukhatir: 46,
  sahl_yassin: 32,
  fares_abbad: 81,
}

/** Where the ayah timings for the recording Listen plays come from (Video mode), or null when there are none. */
export function listenTimingSource(reciter: Reciter): TimedSurahSource | null {
  if (reciter.local) return { source: 'naba', id: reciter.id }
  const mp3quran = MP3QURAN_TIMED_RECITERS[reciter.id] ?? LISTEN_MP3QURAN_TIMINGS[reciter.id]
  if (mp3quran !== undefined) return { source: 'mp3quran', id: mp3quran }
  if (BUNDLED_TIMED_RECITERS.has(reciter.id)) return { source: 'local', id: reciter.id }
  return null
}

/** Where this reciter's ayah timings come from, or null when there are none. */
export function timedSurahSource(reciter: Reciter): TimedSurahSource | null {
  if (reciter.local) return { source: 'naba', id: reciter.id }
  const quranCom = TIMED_SURAH_RECITERS[reciter.id]
  if (quranCom !== undefined) return { source: 'quran.com', id: quranCom }
  const mp3quran = MP3QURAN_TIMED_RECITERS[reciter.id]
  if (mp3quran !== undefined) return { source: 'mp3quran', id: mp3quran }
  if (BUNDLED_TIMED_RECITERS.has(reciter.id)) return { source: 'local', id: reciter.id }
  return null
}

/**
 * Whether the reciter has a recording of each ayah on its own. Those from MP3Quran (Sufi, Hadi
 * Toure…) are recorded only as whole surahs: their "ayah" file is the whole surah from its
 * start, so an ayah of theirs can only be played from its place in that recording.
 */
export function hasOwnAyahFiles(reciter: Reciter): boolean {
  return reciter.source !== 'mp3quran'
}

export function isSurahOnlyReciter(reciter: Reciter): boolean {
  return reciter.source === 'mp3quran' && timedSurahSource(reciter) === null
}

/** Whether this reciter has recorded this surah in full (all of them, unless `surahs` says otherwise). */
export function hasSurah(reciter: Reciter, surah: number): boolean {
  if (reciter.surahUrls) return Boolean(reciter.surahUrls[surah])
  return !reciter.surahs || reciter.surahs.includes(surah)
}

/** Reciters that support ayah-by-ayah audio (Read highlighting). */
export function ayahCapableReciters(): Reciter[] {
  return RECITERS.filter((r) => !isSurahOnlyReciter(r))
}

/** Narrations that actually have at least one reciter. */
export function availableQiraat(): QiraatInfo[] {
  const present = new Set(allReciters().map((r) => r.qiraat))
  return QIRAAT.filter((q) => present.has(q.id))
}

/** Initials for the reciter avatar. */
export function reciterInitials(name: string): string {
  const parts = name.replace(/^(Al|Ash|As|Ar|Abu)\s+/i, '').trim().split(/\s+/)
  return ((parts[0]?.[0] ?? '') + (parts[parts.length - 1]?.[0] ?? '')).toUpperCase()
}

export function everyAyahAudioUrl(reciterFolder: string, surah: number, ayah: number): string {
  const surahPadded = String(surah).padStart(3, '0')
  const ayahPadded = String(ayah).padStart(3, '0')
  return `https://everyayah.com/data/${reciterFolder}/${surahPadded}${ayahPadded}.mp3`
}

/** A surah's file for reciters whose files are not named `001.mp3`. */
function templatedSurahUrl(reciter: Reciter, surah: number): string | null {
  const own = reciter.surahUrls?.[surah]
  if (own) return own
  return reciter.surahUrlTemplate ? reciter.surahUrlTemplate.replace('{n}', String(surah)) : null
}

export function mp3quranSurahUrl(serverBase: string, surah: number): string {
  const surahPadded = String(surah).padStart(3, '0')
  const base = serverBase.replace(/\/$/, '')
  return `${base}/${surahPadded}.mp3`
}

/**
 * Source recordings that are faulty, replaced by a corrected copy, keyed
 * "reciterId:surah". Idris Abkar's Ya-Sin on MP3Quran has its two stereo
 * channels in opposite polarity: played on a phone speaker or in mono they
 * cancel each other, leaving a thin, quiet voice that sounds doubled. The copy
 * mixes the channels the right way round, and lives in the same R2 bucket as
 * Hassan Al-Wajdi's audio.
 */
const CORRECTED_SURAH_FILES: Record<string, string> = {
  'idris_abkar:36': `${HASSAN_AL_WAJDI_AUDIO}/abkar-036.mp3`,
}

function correctedSurahFile(reciter: Reciter, surah: number): string | undefined {
  return CORRECTED_SURAH_FILES[`${reciter.id}:${surah}`]
}

/** Full-surah URL for Listen (always mp3quran). */
export function listenSurahAudioUrl(reciter: Reciter, surah: number): string {
  return correctedSurahFile(reciter, surah) ?? templatedSurahUrl(reciter, surah) ?? mp3quranSurahUrl(reciter.mp3quranBase, surah)
}

export function ayahAudioUrl(reciter: Reciter, surah: number, ayah: number): string {
  if (reciter.source === 'mp3quran') {
    return correctedSurahFile(reciter, surah) ?? templatedSurahUrl(reciter, surah) ?? mp3quranSurahUrl(reciter.folder, surah)
  }
  return everyAyahAudioUrl(resolveReciterFolder(reciter.folder), surah, ayah)
}

export function surahAudioUrl(reciter: Reciter, surah: number): string {
  const corrected = correctedSurahFile(reciter, surah)
  if (corrected) return corrected
  if (reciter.source === 'mp3quran') {
    return templatedSurahUrl(reciter, surah) ?? mp3quranSurahUrl(reciter.folder, surah)
  }
  return everyAyahAudioUrl(resolveReciterFolder(reciter.folder), surah, 1)
}

/** Legacy folder names saved in settings or offline cache — map to current EveryAyah paths. */
const LEGACY_RECITER_FOLDERS: Record<string, string> = {
  Sudais_128kbps: 'Abdurrahmaan_As-Sudais_192kbps',
}

export function resolveReciterFolder(folder: string): string {
  return LEGACY_RECITER_FOLDERS[folder] ?? folder
}

export const SURAH_ONLY_RECITER_HINT =
  'This reciter streams full surahs from MP3Quran. Ayah-by-ayah mode works best with other reciters.'
