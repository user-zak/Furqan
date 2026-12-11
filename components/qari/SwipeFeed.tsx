'use client'

import Link from 'next/link'
import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ChevronUp, FastForward, Loader2, Lock, MoreHorizontal, Play, Plus, RotateCw } from 'lucide-react'
import LikeButton from '@/components/qari/LikeButton'
import QariAvatar from '@/components/qari/QariAvatar'
import VerifiedBadge from '@/components/qari/VerifiedBadge'
import ReportReasonSheet from '@/components/qari/ReportReasonSheet'
import EditTitleSheet from '@/components/qari/EditTitleSheet'
import { useStartRecording } from '@/components/qari/QariRecordFab'
import ShareSheet from '@/components/qari/ShareSheet'
import BackgroundGallery from '@/components/share/BackgroundGallery'
import { useQariPlayer } from '@/hooks/useQariPlayer'
import { useRecitationActions } from '@/hooks/useRecitationActions'
import { BOTTOM_NAV_HEIGHT_REM } from '@/lib/bottom-nav'
import { tapFeedback } from '@/lib/haptics'
import {
  fetchFollowState,
  formatDuration,
  prefetchRecitationAudio,
  setFollowing,
  type Recitation,
  type VerseTimelineEntry,
} from '@/lib/qari'
import { loadAyah, peekAyah, viewerTranslation, type AyahView } from '@/lib/qari-ayah'
import { ayahParts, loadPhraseTranslations, partFor, wordAt } from '@/lib/qari-ayah-parts'
import { dropOverlappingAyat } from '@/lib/qari-verse-timeline'
import { cycleQariTextMode, useQariTextMode, type QariTextMode } from '@/lib/qari-text-mode'
import { useAppSettings } from '@/hooks/useAppSettings'
import {
  pausePlayback,
  playRecitation,
  seekPlayback,
  setPlaybackRate,
  stopPlayback,
  togglePlayback,
  type PlayerSnapshot,
} from '@/lib/qari-player'
import { findSheikh, IMITATE_ON } from '@/lib/sheikhs'
import {
  backgroundReel,
  clipSource,
  recitationBackground,
  VIDEO_BACKGROUND_GROUPS,
  VIDEO_BACKGROUNDS,
  type VideoBackground,
} from '@/lib/qari-backgrounds'
import { shotAt, shotStarts } from '@/lib/qari-shots'
import { useMixClips } from '@/lib/qari-video-options'
import BackgroundCover from '@/components/qari/BackgroundCover'
import { askToSignIn } from '@/lib/account-prompt'
import { cn } from '@/lib/cn'
import { tr, useT } from '@/lib/i18n'
import { makeRoom } from '@/lib/qari-room'

const HINT_KEY = 'muyassar_qari_swipe_hint'

/**
 * Full-screen feeds open right now. Closing the last one stops its recitation. Counted, rather than
 * stopped as each one goes, because React mounts a screen twice in development, and a feed replaced
 * by another (a different sort) hands straight over to it.
 */
let openFeeds = 0

/** Swipe views mounted right now — one replacing another must not drop the dark bar between them. */
let swipeViewsOpen = 0

/** The ayah being recited: the last one marked at or before `position`, or the first before that. -1 with none. */
function currentEntryIndex(timeline: VerseTimelineEntry[], position: number): number {
  let found = timeline.length ? 0 : -1
  for (let i = 0; i < timeline.length; i++) {
    if (timeline[i].atSeconds > position) break
    found = i
  }
  return found
}

const TEXT_SHADOW = '0 2px 16px rgba(0, 0, 0, 0.65)'
const TRANSLATION_SHADOW = '0 1px 8px rgba(0, 0, 0, 0.55)'

/** The phrase's type: as large as this, and only as small as that before it may take two lines. */
const LINE_MAX_PX = 18
const LINE_MIN_PX = 14

/** How faint a word is before the reciter reaches it. */
const UNSAID_OPACITY = 0.38

/**
 * A phrase of the ayah on one line, centred: set as large as fits the width,
 * so a short phrase is big and a longer one a little smaller. With `lit`, the
 * words not yet reached are faint and each lights up as it is said; without
 * it (no word times for this recitation) they are all lit.
 */
function AyahLine({ words, fontFamily, lit }: { words: string[]; fontFamily: string; lit: number | null }) {
  const ref = useRef<HTMLParagraphElement | null>(null)
  const [fit, setFit] = useState({ size: LINE_MAX_PX, wrap: false })
  const text = words.join(' ')
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    // Measured on one line, shrinking until it fits; one too long even at the smallest size wraps.
    el.style.whiteSpace = 'nowrap'
    let next = LINE_MAX_PX
    el.style.fontSize = `${next}px`
    while (next > LINE_MIN_PX && el.scrollWidth > el.clientWidth + 1) {
      next -= 1
      el.style.fontSize = `${next}px`
    }
    setFit({ size: next, wrap: el.scrollWidth > el.clientWidth + 1 })
  }, [text, fontFamily])
  return (
    <p
      ref={ref}
      dir="rtl"
      lang="ar"
      className="w-full text-center text-[var(--home-heading)]"
      // The mushaf font has no bold face; forcing one would distort the letters.
      style={{ fontFamily, fontSize: fit.size, whiteSpace: fit.wrap ? 'normal' : 'nowrap', lineHeight: 1.9, fontWeight: 400, textShadow: TEXT_SHADOW, wordSpacing: '0.12em' }}
    >
      {words.map((word, i) => (
        <Fragment key={i}>
          {i > 0 ? ' ' : null}
          <span className="transition-opacity duration-200 ease-out" style={{ opacity: lit === null || i < lit ? 1 : UNSAID_OPACITY }}>
            {word}
          </span>
        </Fragment>
      ))}
    </p>
  )
}

/**
 * The middle of a slide: the ayah being recited in the mushaf's script with its
 * translation below, changing as the voice moves on. Without marked ayat, the
 * title stands in its place.
 */
function AyahStage({
  recitation,
  position,
  near,
  paused,
}: {
  recitation: Recitation
  position: number
  near: boolean
  paused: boolean
}) {
  const timeline = useMemo(
    () => dropOverlappingAyat(recitation.verseTimeline ?? []),
    [recitation.verseTimeline]
  )
  const entryIndex = currentEntryIndex(timeline, position)
  const entry = entryIndex >= 0 ? timeline[entryIndex] : undefined
  const key = entry?.verseKey
  // In the viewer's own language: the translation they read the Quran with.
  const edition = viewerTranslation(useAppSettings().translationEditionId)
  // The ayah and its translation, or either alone (the button on the right).
  const mode = useQariTextMode()
  const [ayah, setAyah] = useState<AyahView | null>(() => (key ? peekAyah(key, edition) : null))

  // The previous ayah stays up until the next one is ready, so the screen never blanks between them.
  useEffect(() => {
    if (!key) {
      setAyah(null)
      return
    }
    const known = peekAyah(key, edition)
    if (known) {
      setAyah(known)
      return
    }
    let cancelled = false
    void loadAyah(key, edition).then((view) => {
      if (!cancelled && view) setAyah(view)
    })
    return () => {
      cancelled = true
    }
  }, [edition, key])

  // Every marked ayah is fetched up front, so each change lands instantly.
  useEffect(() => {
    if (near) timeline.forEach((entry) => void loadAyah(entry.verseKey, edition))
  }, [edition, near, timeline])

  // A long ayah is shown a phrase at a time, each with its own part of the translation, which
  // takes the translation service a moment the first time. Every ayah's phrases are asked for
  // ahead, one ayah after another so the service is never asked for everything at once, and
  // are ready when the voice gets there.
  useEffect(() => {
    if (!near) return
    let cancelled = false
    void (async () => {
      for (const marked of timeline) {
        const view = await loadAyah(marked.verseKey, edition)
        if (cancelled) return
        const phrases = view ? ayahParts(view.pauseAfter ?? []) : []
        if (phrases.length > 1) await loadPhraseTranslations(marked.verseKey, edition, phrases)
        if (cancelled) return
      }
    })()
    return () => {
      cancelled = true
    }
  }, [edition, near, timeline])

  // A phrase at a time, cut where the mushaf pauses: the one holding the word being recited.
  const parts = useMemo(() => ayahParts(ayah?.pauseAfter ?? []), [ayah])
  const lastPartRef = useRef(0)
  let partIndex = lastPartRef.current
  // The phrase holding the word being said (word times, where the recitation has them, only move
  // the phrase on; the words themselves are not lit one by one).
  if (ayah && entry && ayah.verseKey === key) {
    const endsAt = timeline[entryIndex + 1]?.atSeconds ?? recitation.durationSec
    partIndex = partFor(parts, wordAt(entry, endsAt, position, ayah.words.length))
  }
  partIndex = Math.min(partIndex, parts.length - 1)
  lastPartRef.current = partIndex
  const part = parts[partIndex]
  const split = parts.length > 1

  // Each phrase with its share of the translation (usually fetched already, by the asking ahead above).
  const [phraseTexts, setPhraseTexts] = useState<Record<string, (string | null)[]>>({})
  useEffect(() => {
    if (!ayah || parts.length < 2) return
    let cancelled = false
    void loadPhraseTranslations(ayah.verseKey, edition, parts).then((texts) => {
      if (!cancelled) setPhraseTexts((prev) => ({ ...prev, [`${edition}|${ayah.verseKey}`]: texts }))
    })
    return () => {
      cancelled = true
    }
  }, [ayah, edition, parts])
  // A phrase's own translation; when none could be worked out for it (Somali has no
  // word-by-word meanings to cut it by), its ayah's whole translation instead.
  const partText = ayah && split ? phraseTexts[`${edition}|${ayah.verseKey}`]?.[partIndex] : undefined
  const translation = ayah ? (split ? (partText === undefined ? null : partText ?? ayah.translation) : ayah.translation) : null
  // The last phrase ends with the ayah's ornament and its number.
  const shownWords = ayah
    ? [...ayah.words.slice(part.start, part.end + 1), ...(partIndex === parts.length - 1 && ayah.endMark ? [ayah.endMark] : [])]
    : []

  return (
    <div
      className={cn(
        'qari-no-scrollbar flex max-h-full w-full flex-col items-center overflow-y-auto text-center transition-opacity duration-300',
        paused && 'opacity-45'
      )}
    >
      {ayah ? (
        <div key={`${ayah.verseKey}-${partIndex}`} className="qari-phrase-in flex w-full flex-col items-center px-1">
          {mode !== 'translation' ? <AyahLine words={shownWords} fontFamily={ayah.fontFamily} lit={null} /> : null}
          {translation && mode !== 'ayah' ? (
            <p
              dir={ayah.translationRtl ? 'rtl' : 'ltr'}
              lang={ayah.translationLang}
              className={cn(
                'max-w-[34ch] leading-relaxed',
                // On its own it is the text to read, so it is larger and fully bright.
                mode === 'translation'
                  ? 'text-[var(--home-heading)]'
                  : 'mt-2 text-[color-mix(in_srgb,var(--home-heading)_92%,transparent)]'
              )}
              // A light italic serif, as Quran edits set it, with a softer glow than the ayah's so
              // the strokes stay thin. A right-to-left translation (Urdu, Persian…) in Amiri,
              // which has every Arabic-script letter.
              style={
                ayah.translationRtl
                  ? {
                      fontFamily: 'var(--font-amiri), Amiri, serif',
                      fontWeight: 400,
                      textShadow: TRANSLATION_SHADOW,
                      fontSize: mode === 'translation' ? 15 : 12,
                    }
                  : {
                      fontFamily: "var(--font-edit), 'Cormorant Garamond', Georgia, serif",
                      fontStyle: 'italic',
                      fontWeight: 500,
                      textShadow: TRANSLATION_SHADOW,
                      fontSize: mode === 'translation' ? 16 : 13,
                    }
              }
            >
              {translation}
            </p>
          ) : null}
        </div>
      ) : timeline.length === 0 ? (
        <div className="qari-ayah-in flex flex-col items-center px-2">
          <svg viewBox="0 0 64 64" className="h-14 w-14 text-[var(--qari-gold-hi)] opacity-80" fill="none" aria-hidden>
            <path d="M18 18h28v28H18z" stroke="currentColor" strokeWidth="1.2" />
            <path d="M32 8 56 32 32 56 8 32z" stroke="currentColor" strokeWidth="1.2" />
            <circle cx="32" cy="32" r="5" stroke="currentColor" strokeWidth="1.2" />
          </svg>
          <h2
            className="home-serif mt-4 line-clamp-4 text-[30px] font-medium leading-tight tracking-[-0.015em] text-[var(--home-heading)]"
            style={{ textShadow: TEXT_SHADOW }}
          >
            {recitation.title}
          </h2>
        </div>
      ) : (
        <Loader2 className="h-6 w-6 animate-spin text-[var(--home-muted)]" strokeWidth={2} aria-hidden />
      )}
    </div>
  )
}

/**
 * The background its reciter chose; only mounted for the slides on or next to the screen.
 * The ones next to it load their clip too, held on its first frame, so a swipe lands on
 * a clip that is ready to play instead of one that has only started downloading.
 */
function Backdrop({ recitation, playing, position }: { recitation: Recitation; playing: boolean; position: number }) {
  // Just the chosen clip, unless the person turned on cutting to clips like it
  // (Settings, or the share sheet); the same choice as for the videos they share.
  const mixScenes = useMixClips()
  const background = recitationBackground(recitation)
  const reel = useMemo(() => (mixScenes ? backgroundReel(background) : [background]), [background, mixScenes])
  const starts = useMemo(
    () => shotStarts(dropOverlappingAyat(recitation.verseTimeline ?? []).map((entry) => entry.atSeconds), recitation.durationSec),
    [recitation.durationSec, recitation.verseTimeline]
  )
  const rootRef = useRef<HTMLDivElement>(null)
  const shown = useFirstPicture(rootRef)
  // Black is just black: no mist drifting over it, no shading.
  if (!background.url && !background.videoUrl) return <div className="absolute inset-0 bg-black" aria-hidden />
  return (
    <div ref={rootRef} className="absolute inset-0 overflow-hidden bg-black" aria-hidden>
      {reel.length > 1 ? (
        <SceneReel reel={reel} shot={shotAt(starts, position)} playing={playing} />
      ) : (
        <BackgroundCover background={background} moving drift paused={!playing} />
      )}
      <div className={cn('qari-mist', !playing && 'is-paused')} />
      <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/30 to-black/75" />
      {/* The darker edges of a film frame, as in the shared video. */}
      <div className="absolute inset-0 bg-[radial-gradient(120%_85%_at_50%_45%,transparent_55%,rgba(0,0,0,0.5))]" />
      {/* Until the clip's first frame is up: a soft sweep of light and a spinner, then it fades away. */}
      <div className={cn('qari-video-loading', shown && 'is-done')}>
        <Loader2 className="h-6 w-6 animate-spin text-white" strokeWidth={2.25} />
      </div>
    </div>
  )
}

/**
 * Whether the background's first picture is on screen: the clip has a frame to show (or, for a
 * still background, the picture has loaded). Asked once per slide; after 15 s it gives up waiting,
 * so a clip that never loads does not leave the spinner up for good.
 */
function useFirstPicture(rootRef: React.RefObject<HTMLDivElement | null>): boolean {
  const [shown, setShown] = useState(false)
  useEffect(() => {
    if (shown) return
    const root = rootRef.current
    if (!root) return
    const finish = () => setShown(true)
    const undo: Array<() => void> = []
    const listen = (el: HTMLElement, events: string[]) => {
      for (const ev of events) {
        el.addEventListener(ev, finish)
        undo.push(() => el.removeEventListener(ev, finish))
      }
    }
    const video = root.querySelector<HTMLVideoElement>('video:not(.opacity-0)')
    const img = root.querySelector<HTMLImageElement>('img')
    if (video) {
      // Not on 'error': a full-HD copy that fails swaps to the 720p one, which is still to load.
      if (video.readyState >= 2) finish()
      else listen(video, ['loadeddata', 'playing'])
    } else if (img) {
      if (img.complete) finish()
      else listen(img, ['load', 'error'])
    } else finish()
    const timer = window.setTimeout(finish, 15_000)
    return () => {
      undo.forEach((u) => u())
      window.clearTimeout(timer)
    }
  }, [rootRef, shown])
  return shown
}

/**
 * A recitation's clips, a new one for each ayah, cut the moment the reciter
 * starts it — as in the video shared from it. The next clip waits behind the
 * one on screen, loaded and paused on its first frame, so the cut is instant.
 */
function SceneReel({ reel, shot, playing }: { reel: VideoBackground[]; shot: number; playing: boolean }) {
  const current = reel[shot % reel.length]
  const next = reel[(shot + 1) % reel.length]
  const videos = useRef(new Map<string, HTMLVideoElement>())
  // Clips whose full-HD copy would not load play their 720p one instead.
  const [hdFailed, setHdFailed] = useState<ReadonlySet<string>>(() => new Set())
  // On a weak phone (lite mode, see app/layout.tsx) the next scene is not
  // downloaded ahead while this one plays; its picture stands in until it starts.
  const preloadNext = typeof document !== 'undefined' && document.documentElement.classList.contains('lite') ? 'metadata' : 'auto'

  useEffect(() => {
    for (const [id, video] of videos.current) {
      if (id !== current.id) {
        video.pause()
        continue
      }
      if (playing) void video.play().catch(() => {})
      else video.pause()
    }
  }, [current.id, playing])

  // Each scene starts from its own beginning, as a cut in an edit does.
  useEffect(() => {
    const video = videos.current.get(current.id)
    if (video && video.currentTime > 0.05) video.currentTime = 0
  }, [shot, current.id])

  return (
    <>
      {[current, next]
        .filter((clip, k, all) => all.findIndex((c) => c.id === clip.id) === k)
        .map((clip) => (
          <video
            key={clip.id}
            ref={(element) => {
              if (element) videos.current.set(clip.id, element)
              else videos.current.delete(clip.id)
            }}
            src={(hdFailed.has(clip.id) ? clip.videoUrl : clipSource(clip)) ?? undefined}
            onError={() => {
              if (!hdFailed.has(clip.id) && clipSource(clip) !== clip.videoUrl) setHdFailed((prev) => new Set(prev).add(clip.id))
            }}
            poster={clip.url ?? undefined}
            muted
            loop
            playsInline
            preload={clip.id === current.id ? 'auto' : preloadNext}
            className={cn('absolute inset-0 h-full w-full object-cover', clip.id !== current.id && 'opacity-0')}
          />
        ))}
    </>
  )
}

/**
 * An ayah card filling the screen, the way a recitation's video does. Cards
 * are posted the shape of a phone screen; one that is not (made before they
 * were) sits framed over a blur of itself instead of being cut to fit.
 */
function AyahCardMedia({ src, alt }: { src: string; alt: string }) {
  const [framed, setFramed] = useState(false)
  return (
    <div className="absolute inset-0 overflow-hidden bg-black">
      {framed ? (
        <>
          <img src={src} alt="" aria-hidden decoding="async" className="absolute inset-0 h-full w-full scale-125 object-cover opacity-80 blur-2xl" />
          <div
            className="absolute inset-x-0 flex items-center justify-center px-5"
            style={{ top: 'calc(4.75rem + env(safe-area-inset-top))', bottom: '17.75rem' }}
          >
            <img
              src={src}
              alt={alt}
              decoding="async"
              draggable={false}
              className="max-h-full max-w-full rounded-[18px] object-contain shadow-[0_24px_60px_-20px_rgba(0,0,0,0.85)]"
            />
          </div>
        </>
      ) : (
        <img
          src={src}
          alt={alt}
          decoding="async"
          draggable={false}
          onLoad={(e) => setFramed(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight > 0.62)}
          className="qari-ayah-in absolute inset-0 h-full w-full object-cover"
        />
      )}
      {/* Enough shade for the top bar and the details to read over the picture. */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/45 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[46%] bg-gradient-to-t from-black/75 via-black/25 to-transparent" />
    </div>
  )
}

interface SlideProps {
  recitation: Recitation
  active: boolean
  /** On screen or right next to it. */
  near: boolean
  /** The player's state, for the active slide only — the others pass null so they never re-render with it. */
  playback: PlayerSnapshot | null
  viewerId: string | null
  viewerUsername: string | null
  onToggle: (recitation: Recitation) => void
  onRemoved: (id: string) => void
  onUpdated?: (id: string, patch: Partial<Recitation>) => void
  onNotice: (message: string) => void
  /** Switches Qari to its list of recitations to listen to, from the ⋯ sheet. */
  onShowList?: () => void
}

/** How long a finger must stay down before it counts as a hold, and how fast a hold plays. */
const HOLD_MS = 380
const HOLD_RATE = 2

/**
 * The thin line along the bottom edge. It fills as the recitation plays, and
 * dragging along it seeks, with the times shown while a finger is on it.
 */
function ProgressLine({
  progress,
  position,
  duration,
  onSeek,
}: {
  progress: number
  position: number
  duration: number
  onSeek?: (fraction: number) => void
}) {
  const t = useT()
  const [scrubbing, setScrubbing] = useState(false)
  const seekFrom = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!onSeek) return
    const rect = event.currentTarget.getBoundingClientRect()
    onSeek(Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)))
  }
  return (
    <div
      role={onSeek ? 'slider' : undefined}
      aria-label={onSeek ? t('Position') : undefined}
      aria-valuemin={onSeek ? 0 : undefined}
      aria-valuemax={onSeek ? 100 : undefined}
      aria-valuenow={onSeek ? Math.round(progress * 100) : undefined}
      tabIndex={onSeek ? 0 : undefined}
      onPointerDown={(e) => {
        if (!onSeek) return
        setScrubbing(true)
        e.currentTarget.setPointerCapture(e.pointerId)
        seekFrom(e)
      }}
      onPointerMove={(e) => {
        if (scrubbing) seekFrom(e)
      }}
      onPointerUp={() => setScrubbing(false)}
      onPointerCancel={() => setScrubbing(false)}
      className="absolute inset-x-0 bottom-0 flex h-7 touch-none items-end"
    >
      {scrubbing ? (
        <span className="absolute bottom-4 left-0 right-0 text-center text-[13px] font-medium tabular-nums text-white [text-shadow:0_1px_8px_rgba(0,0,0,0.6)]">
          {formatDuration(position)} <span className="opacity-60">/ {formatDuration(duration)}</span>
        </span>
      ) : null}
      <div className={cn('relative w-full bg-white/25 transition-[height] duration-150', scrubbing ? 'h-[7px]' : 'h-[3px]')}>
        <div className="h-full bg-white" style={{ width: `${progress * 100}%` }} />
      </div>
    </div>
  )
}

const TEXT_MODE_NOTICE: Record<QariTextMode, string> = {
  both: 'Ayah and translation',
  ayah: 'Ayah only',
  translation: 'Translation only',
}

/**
 * One button for what shows over the recitation: the ayah and its
 * translation, the ayah alone, or the translation alone, in turn. The mark on
 * it shows the choice: ع for the ayah, A for the translation, both for both.
 */
function TextModeButton({ onNotice }: { onNotice: (message: string) => void }) {
  const t = useT()
  const mode = useQariTextMode()
  return (
    <button
      type="button"
      onClick={() => {
        tapFeedback()
        onNotice(tr(TEXT_MODE_NOTICE[cycleQariTextMode()]))
      }}
      aria-label={t('Show: {mode}', { mode: t(TEXT_MODE_NOTICE[mode]) })}
      className="qari-press ed-focus flex h-11 w-11 items-center justify-center rounded-full text-white"
    >
      <span
        aria-hidden
        className="flex h-[27px] min-w-[27px] items-center justify-center gap-[3px] rounded-[8px] border-[1.8px] border-current px-[4px] leading-none"
      >
        {mode !== 'translation' ? (
          <span className="text-[15px]" style={{ fontFamily: 'var(--font-amiri), Amiri, serif', transform: 'translateY(-1px)' }}>
            ع
          </span>
        ) : null}
        {mode === 'both' ? <span className="h-3.5 w-px bg-current opacity-60" /> : null}
        {mode !== 'ayah' ? <span className="home-serif text-[12.5px] font-semibold">A</span> : null}
      </span>
    </button>
  )
}

const Slide = memo(function Slide({
  recitation,
  active,
  near,
  playback,
  viewerId,
  viewerUsername,
  onToggle,
  onRemoved,
  onUpdated,
  onNotice,
  onShowList,
}: SlideProps) {
  const t = useT()
  const {
    isOwner,
    canManage,
    shown,
    isPrivate,
    shareOpen,
    setShareOpen,
    reportOpen,
    setReportOpen,
    backgroundOpen,
    setBackgroundOpen,
    titleOpen,
    setTitleOpen,
    handleRename,
    handleDelete,
    handleTogglePrivacy,
    handleChangeBackground,
    handleReportTap,
    handleReportReason,
    handleBlock,
  } = useRecitationActions({ recitation, viewerId, viewerUsername, onRemoved, onUpdated, onNotice })

  const isCurrent = playback?.current?.id === recitation.id
  const status = isCurrent ? playback!.status : 'idle'
  const position = isCurrent ? playback!.position : 0
  const duration = isCurrent && playback!.duration > 0 ? playback!.duration : recitation.durationSec
  const progress = duration > 0 ? Math.min(1, position / duration) : 0
  const playing = status === 'playing' || status === 'loading'
  const hasTimeline = (recitation.verseTimeline ?? []).length > 0
  // A picture made on the Read screen: nothing to play, so no tap-to-play, hold or progress line.
  const isAyahCard = recitation.kind === 'ayah'
  const sheikh = IMITATE_ON ? findSheikh(recitation.imitating) : null
  const firstTag = recitation.hashtags[0]
  /** The sheikh imitated and the first hashtag, as small chips set into the text. */
  const tags =
    sheikh || firstTag ? (
      <span className="ml-1.5 inline-flex translate-y-[-1px] gap-1 align-middle">
        {sheikh ? (
          <Link href={`/qari/sheikh/${sheikh.id}`} className="qari-chip qari-chip--gold qari-chip--sm qari-press ed-focus">
            {t('Imitating')} {sheikh.shortName}
          </Link>
        ) : null}
        {firstTag ? (
          <Link href={`/qari?q=${encodeURIComponent(`#${firstTag}`)}`} className="qari-chip qari-chip--sm qari-press ed-focus">
            #{firstTag}
          </Link>
        ) : null}
      </span>
    ) : null
  const profileHref = `/qari/${encodeURIComponent(recitation.userUsername)}`
  const startRecording = useStartRecording()

  /* Follow, from the reciter's picture — only asked for once this is the slide on screen. */
  const [following, setFollowingState] = useState<boolean | null>(null)
  useEffect(() => {
    if (!active || isOwner) return
    if (!viewerId) {
      setFollowingState(false)
      return
    }
    let cancelled = false
    void fetchFollowState(recitation.userUsername, viewerId).then((state) => !cancelled && setFollowingState(state.following))
    return () => {
      cancelled = true
    }
  }, [active, isOwner, recitation.userUsername, viewerId])

  const follow = useCallback(async () => {
    if (!viewerId || !viewerUsername) {
      askToSignIn({ reason: tr('Create a free account to follow qaris.') })
      return
    }
    tapFeedback()
    setFollowingState(true)
    try {
      await setFollowing({ id: viewerId, username: viewerUsername }, recitation.userUsername, true)
    } catch (err) {
      setFollowingState(false)
      onNotice(err instanceof Error ? err.message : tr('Could not update that.'))
    }
  }, [onNotice, recitation.userUsername, viewerId, viewerUsername])

  /* A tap on empty space plays or pauses; holding it plays at double speed until let go. */
  const holdTimer = useRef<number | undefined>(undefined)
  const holding = useRef(false)
  const justHeld = useRef(false)
  const [fast, setFast] = useState(false)

  const endHold = useCallback(() => {
    window.clearTimeout(holdTimer.current)
    if (!holding.current) return
    holding.current = false
    setFast(false)
    setPlaybackRate(1)
    // The click that follows letting go must not also pause it.
    justHeld.current = true
    window.setTimeout(() => {
      justHeld.current = false
    }, 80)
  }, [])

  // Swiping away, or the slide being torn down, mid-hold must not leave it fast.
  useEffect(() => {
    if (!active) endHold()
    return endHold
  }, [active, endHold])

  const onPointerDown = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      if (!active || isAyahCard) return
      if ((event.target as HTMLElement).closest('a, button, input, [role="slider"], [role="dialog"]')) return
      window.clearTimeout(holdTimer.current)
      holdTimer.current = window.setTimeout(() => {
        holding.current = true
        setFast(true)
        setPlaybackRate(HOLD_RATE)
        tapFeedback()
      }, HOLD_MS)
    },
    [active, isAyahCard]
  )

  const onTap = useCallback(
    (event: React.MouseEvent<HTMLElement>) => {
      if (!active || justHeld.current || isAyahCard) return
      const target = event.target as HTMLElement
      if (!event.currentTarget.contains(target)) return
      if (target.closest('a, button, input, [role="slider"], [role="dialog"]')) return
      onToggle(recitation)
    },
    [active, isAyahCard, onToggle, recitation]
  )

  const showFollow = active && !isOwner && following === false

  return (
    <section
      data-recitation={recitation.id}
      aria-label={recitation.title}
      className="relative h-full w-full select-none overflow-hidden bg-black [-webkit-touch-callout:none]"
      onClick={onTap}
      onPointerDown={onPointerDown}
      onPointerUp={endHold}
      onPointerCancel={endHold}
      onPointerLeave={endHold}
      onContextMenu={(e) => e.preventDefault()}
    >
      {near ? (
        isAyahCard && recitation.imageUrl ? (
          <AyahCardMedia src={recitation.imageUrl} alt={t('Ayah card for {verseKey}', { verseKey: recitation.verseKey ?? '' })} />
        ) : (
          <Backdrop recitation={shown} playing={active && playing} position={position} />
        )
      ) : null}

      {isAyahCard ? null : (
        // The ayah, in the middle of the screen: as far from the top as from the
        // bottom, and far enough from both to stay clear of the bar and the name.
        <div
          className="absolute inset-x-0 flex items-center justify-center px-6"
          style={{ top: 'calc(10rem + env(safe-area-inset-top))', bottom: 'calc(10rem + env(safe-area-inset-top))' }}
        >
          {near ? <AyahStage recitation={recitation} position={position} near={near} paused={active && !playing} /> : null}
          {active && !playing ? (
            <button
              type="button"
              onClick={() => onToggle(recitation)}
              aria-label={t('Play {label}', { label: recitation.title })}
              className="qari-press ed-focus absolute flex h-[68px] w-[68px] items-center justify-center rounded-full bg-black/35 text-white backdrop-blur-sm"
            >
              <Play className="ml-1 h-8 w-8 fill-current" strokeWidth={0} />
            </button>
          ) : null}
        </div>
      )}

      {fast ? (
        <div
          className="pointer-events-none absolute inset-x-0 flex justify-center"
          style={{ top: 'calc(4.5rem + env(safe-area-inset-top))' }}
          aria-live="polite"
        >
          <span className="qari-ayah-in flex items-center gap-1.5 rounded-full bg-black/45 px-3 py-1 text-[13px] font-medium text-white backdrop-blur-sm">
            <FastForward className="h-3.5 w-3.5 fill-current" strokeWidth={0} aria-hidden />
            {t('{rate}× speed', { rate: HOLD_RATE })}
          </span>
        </div>
      ) : null}

      <div className="absolute inset-x-0 bottom-0 mx-auto max-w-lg px-4 pb-6">
        <div className="flex items-end gap-3">
          <div className="min-w-0 flex-1 pb-1" style={{ textShadow: '0 1px 10px rgba(0, 0, 0, 0.6)' }}>
            {/* Their name, with the verified mark beside it as on TikTok. */}
            <Link href={profileHref} className="ed-focus inline-flex max-w-full items-center gap-1 rounded text-[16px] font-bold text-white">
              <span className="truncate">{recitation.userName || `@${recitation.userUsername}`}</span>
              {recitation.verified ? <VerifiedBadge className="h-[15px] w-[15px] shrink-0" /> : null}
              {isPrivate ? <Lock className="ml-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={2.4} aria-label={t('Only you')} /> : null}
            </Link>
            {/* The tags run on at the end of the caption (or of the title, without one), not on a line of their own. */}
            {hasTimeline || isAyahCard ? (
              <h2 className="mt-1.5 line-clamp-2 text-[15.5px] font-medium leading-snug text-white">
                {shown.title}
                {recitation.caption ? null : tags}
              </h2>
            ) : null}

            {recitation.caption || (!hasTimeline && !isAyahCard && tags) ? (
              <p className="mt-1 line-clamp-2 text-[13px] leading-snug text-white/85">
                {recitation.caption}
                {tags}
              </p>
            ) : null}
          </div>

          {/* The column of actions down the right edge. */}
          <div className="flex shrink-0 flex-col items-center gap-2 drop-shadow-[0_1px_6px_rgba(0,0,0,0.5)]">
            <div className="relative mb-3">
              <Link
                href={profileHref}
                aria-label={t('{userName}’s profile', { userName: recitation.userName })}
                className="qari-press ed-focus isolate block rounded-full bg-white p-[2px]"
              >
                <QariAvatar username={recitation.userUsername} name={recitation.userName} size={42} />
              </Link>
              {/* A verified reciter's mark on their picture, once you follow them (until then the follow
                  button is there instead), and on your own. */}
              {recitation.verified && (isOwner || following === true) ? (
                <span className="pointer-events-none absolute -bottom-1 -right-1.5 flex rounded-full bg-black/35 p-[1.5px]" aria-hidden>
                  <VerifiedBadge className="h-[17px] w-[17px]" />
                </span>
              ) : null}
              {showFollow ? (
                <button
                  type="button"
                  onClick={() => void follow()}
                  aria-label={t('Follow {name}', { name: recitation.userName })}
                  className="qari-pop qari-press ed-focus absolute -bottom-2.5 left-1/2 flex h-[22px] w-[22px] -translate-x-1/2 items-center justify-center rounded-full bg-[var(--home-sage)] text-[#0f2723] before:absolute before:-inset-2 before:content-['']"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={3} />
                </button>
              ) : null}
            </div>
            <div className="[&>button]:h-auto [&>button]:flex-col [&>button]:gap-0.5 [&>button]:py-1 [&>button>svg]:h-7 [&>button>svg]:w-7 [&>button]:text-[11.5px] [&>button]:font-medium">
              <LikeButton recitation={recitation} viewerId={viewerId} onNotice={onNotice} />
            </div>
            {hasTimeline && !isAyahCard ? <TextModeButton onNotice={onNotice} /> : null}
            {/* A new recitation of your own, from right here (asks to sign in first when needed). */}
            <Link
              href="/qari/record"
              onClick={startRecording}
              aria-label={t('Record')}
              className="qari-press ed-focus flex h-11 w-11 items-center justify-center"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-white text-white">
                <Plus className="h-[19px] w-[19px]" strokeWidth={2.4} />
              </span>
            </Link>
            {/* Everything else, sharing included, in one sheet (the ShareSheet below). */}
            <button
              type="button"
              onClick={() => {
                tapFeedback()
                setShareOpen(true)
              }}
              aria-label={t('More')}
              className="qari-press ed-focus flex h-11 w-11 items-center justify-center rounded-full text-white"
            >
              <MoreHorizontal className="h-7 w-7" strokeWidth={2.2} />
            </button>
          </div>
        </div>
      </div>

      {isAyahCard ? null : (
        <ProgressLine
          progress={progress}
          position={position}
          duration={duration}
          onSeek={active && isCurrent ? seekPlayback : undefined}
        />
      )}

      <ShareSheet
        recitation={shown}
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        onNotice={onNotice}
        videoView
        actions={{
          isOwner: canManage,
          isPrivate,
          onEditTitle: canManage ? () => setTitleOpen(true) : undefined,
          onTogglePrivacy: canManage ? () => void handleTogglePrivacy() : undefined,
          onChangeBackground: canManage && !isAyahCard ? () => setBackgroundOpen(true) : undefined,
          onDelete: () => void handleDelete(),
          onReport: handleReportTap,
          blockUsername: recitation.userUsername,
          onBlock: () => void handleBlock(),
          onShowList,
        }}
      />
      {canManage ? <EditTitleSheet open={titleOpen} title={shown.title} onClose={() => setTitleOpen(false)} onSave={handleRename} /> : null}
      <ReportReasonSheet open={reportOpen} onClose={() => setReportOpen(false)} onPick={(reason) => void handleReportReason(reason)} />
      {canManage && !isAyahCard ? (
        <BackgroundGallery
          open={backgroundOpen}
          items={VIDEO_BACKGROUNDS}
          groups={VIDEO_BACKGROUND_GROUPS}
          selectedId={shown.background ?? 'black'}
          onSelect={(id) => void handleChangeBackground(id)}
          onClose={() => setBackgroundOpen(false)}
        />
      ) : null}
    </section>
  )
})

/**
 * Recitations one to a screen. Swipe up for the next, down for the one before;
 * the voice plays as each one settles, and the ayah being recited follows it.
 * A tap on empty space pauses or plays.
 */
export default function SwipeFeed({
  items,
  loading = false,
  hasMore,
  loadingMore,
  onLoadMore,
  onRefresh,
  startId,
  autoplay,
  viewerId,
  viewerUsername,
  onRemoved,
  onUpdated,
  onNotice,
  onShowList,
  empty,
  onActiveChange,
}: {
  items: Recitation[]
  loading?: boolean
  hasMore: boolean
  loadingMore: boolean
  onLoadMore: () => void
  /** Pulling down on the first recitation calls this, as on TikTok. */
  onRefresh?: () => void
  /** The recitation to open on. */
  startId?: string | null
  /** Start playing at once. Needs a tap to have happened just before — otherwise the browser refuses. */
  autoplay: boolean
  viewerId: string | null
  viewerUsername: string | null
  onRemoved: (id: string) => void
  onUpdated?: (id: string, patch: Partial<Recitation>) => void
  onNotice: (message: string) => void
  /** Switches Qari to its list view, offered in each post's ⋯ sheet. */
  onShowList?: () => void
  /** Shown in place of the slides when there is nothing to show. */
  empty?: React.ReactNode
  /** The recitation on screen, each time it changes (to come back to it later). */
  onActiveChange?: (id: string) => void
}) {
  const t = useT()
  const player = useQariPlayer()
  const scrollerRef = useRef<HTMLDivElement | null>(null)
  const settleTimer = useRef<number | undefined>(undefined)
  const itemsRef = useRef(items)
  itemsRef.current = items

  const [active, setActive] = useState(() => {
    const playingIndex = player.current ? items.findIndex((r) => r.id === player.current!.id) : -1
    const startIndex = startId ? items.findIndex((r) => r.id === startId) : -1
    return Math.max(0, startIndex >= 0 ? startIndex : playingIndex)
  })
  const activeRef = useRef(active)
  const playerIdRef = useRef<string | null>(player.current?.id ?? null)
  playerIdRef.current = player.current?.id ?? null
  // Playing on swipe needs the browser to have been given a tap first.
  const armed = useRef(autoplay || Boolean(player.current))
  const [hintSeen, setHintSeen] = useState(true)

  const clampedActive = Math.min(active, Math.max(0, items.length - 1))

  const pageHeight = () => scrollerRef.current?.clientHeight || 1

  // While this is on screen the bottom bar turns black with it (see .qari-swipe-open in globals.css).
  useEffect(() => {
    swipeViewsOpen += 1
    document.documentElement.classList.add('qari-swipe-open')
    return () => {
      swipeViewsOpen -= 1
      if (swipeViewsOpen === 0) document.documentElement.classList.remove('qari-swipe-open')
    }
  }, [])

  // The list may arrive after this opened (coming back to Qari): then it moves to the chosen one.
  const appliedStart = useRef(false)
  useLayoutEffect(() => {
    if (appliedStart.current || !startId || items.length === 0) return
    appliedStart.current = true
    const index = items.findIndex((r) => r.id === startId)
    if (index < 0 || index === activeRef.current) return
    activeRef.current = index
    setActive(index)
    const el = scrollerRef.current
    if (el && el.clientHeight) el.scrollTop = index * el.clientHeight
  }, [items, startId])

  const activeId = items[clampedActive]?.id
  useEffect(() => {
    if (activeId) onActiveChange?.(activeId)
  }, [activeId, onActiveChange])

  // Open on the chosen recitation, without animating there.
  useLayoutEffect(() => {
    const el = scrollerRef.current
    if (el && el.clientHeight) el.scrollTop = activeRef.current * el.clientHeight
  }, [])

  useEffect(() => {
    try {
      setHintSeen(localStorage.getItem(HINT_KEY) === '1')
    } catch {
      setHintSeen(true)
    }
  }, [])

  // Leaving the full-screen view stops what it was playing.
  useEffect(() => {
    openFeeds += 1
    return () => {
      openFeeds -= 1
      window.setTimeout(() => {
        if (openFeeds === 0) stopPlayback()
      }, 0)
    }
  }, [])

  // Autoplay the recitation opened on, once, when the list first has something in it.
  const hasItems = items.length > 0
  const started = useRef(false)
  useEffect(() => {
    if (started.current || !hasItems) return
    started.current = true
    const list = itemsRef.current
    const first = list[Math.min(activeRef.current, list.length - 1)]
    if (autoplay && first && first.kind !== 'ayah' && playerIdRef.current !== first.id) playRecitation(first, { queue: list, viewerId })
  }, [autoplay, hasItems, viewerId])

  // True while the one that was playing has been paused because a swipe left it.
  const pausedBySwipe = useRef(false)

  const settle = useCallback(() => {
    const el = scrollerRef.current
    if (!el) return
    const landed = itemsRef.current[Math.round(el.scrollTop / pageHeight())]
    // An ayah card has nothing to play; whatever was playing already stopped on the way here.
    if (!landed || !armed.current || landed.kind === 'ayah') return
    if (playerIdRef.current !== landed.id || pausedBySwipe.current) {
      pausedBySwipe.current = false
      playRecitation(landed, { queue: itemsRef.current, viewerId })
    }
  }, [viewerId])

  const onScroll = useCallback(() => {
    const el = scrollerRef.current
    if (!el) return
    const index = Math.round(el.scrollTop / pageHeight())
    if (index !== activeRef.current) {
      activeRef.current = index
      setActive(index)
      // The moment a swipe carries the next page past halfway, the last voice stops —
      // it does not wait for the new one to load.
      if (playerIdRef.current && itemsRef.current[index]?.id !== playerIdRef.current) {
        pausedBySwipe.current = true
        pausePlayback()
      }
      if (index > 0) {
        try {
          localStorage.setItem(HINT_KEY, '1')
        } catch {
          // The hint just shows again next time.
        }
        setHintSeen(true)
      }
    }
    // Once the swipe has come to rest, play whatever it landed on.
    window.clearTimeout(settleTimer.current)
    settleTimer.current = window.setTimeout(settle, 90)
  }, [settle])

  useEffect(() => () => window.clearTimeout(settleTimer.current), [])

  // When the recitation is changed from elsewhere (the next button on the lock screen), follow it.
  // An ending one never moves it on: it plays again (lib/qari-player.ts).
  const currentId = player.current?.id ?? null
  // Only a change after opening counts: what was playing when this opened is not a reason to move.
  const seenId = useRef(currentId)
  useEffect(() => {
    if (!currentId || currentId === seenId.current) return
    seenId.current = currentId
    const index = itemsRef.current.findIndex((r) => r.id === currentId)
    if (index < 0 || index === activeRef.current) return
    const el = scrollerRef.current
    if (el) el.scrollTo({ top: index * pageHeight(), behavior: 'smooth' })
  }, [currentId])

  // Keep the next one's audio warm, and ask for more before the end.
  const askedAt = useRef(-1)
  useEffect(() => {
    // Download the ones a swipe will land on next, so they start the instant they settle.
    for (const near of [items[clampedActive], items[clampedActive + 1], items[clampedActive + 2], items[clampedActive - 1]]) {
      if (near && near.kind !== 'ayah') void prefetchRecitationAudio(near)
    }
    // The next one's room made into its file too, so it plays as a plain file the moment it lands.
    const next = items[clampedActive + 1]
    if (next && next.kind !== 'ayah') void makeRoom(next)
    // Once per length of the list, so a failed request is not retried in a loop.
    if (hasMore && !loadingMore && items.length > 0 && clampedActive >= items.length - 3 && askedAt.current !== items.length) {
      askedAt.current = items.length
      onLoadMore()
    }
  }, [clampedActive, hasMore, items, loadingMore, onLoadMore])

  const onToggle = useCallback(
    (recitation: Recitation) => {
      armed.current = true
      togglePlayback(recitation, { queue: itemsRef.current, viewerId })
    },
    [viewerId]
  )

  const goTo = (index: number) => {
    scrollerRef.current?.scrollTo({ top: index * pageHeight(), behavior: 'smooth' })
  }

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'PageDown') {
      event.preventDefault()
      goTo(Math.min(items.length, activeRef.current + 1))
    } else if (event.key === 'ArrowUp' || event.key === 'PageUp') {
      event.preventDefault()
      goTo(Math.max(0, activeRef.current - 1))
    }
  }

  // Pull down on the first recitation to refresh: how far it is pulled, and whether far enough.
  const pullStart = useRef<number | null>(null)
  const [pulled, setPulled] = useState(0)
  const PULL_TO_REFRESH = 70
  const pullHandlers = onRefresh
    ? {
        onTouchStart: (e: React.TouchEvent) => {
          pullStart.current = (scrollerRef.current?.scrollTop ?? 1) <= 0 ? e.touches[0].clientY : null
        },
        onTouchMove: (e: React.TouchEvent) => {
          if (pullStart.current === null) return
          const dy = e.touches[0].clientY - pullStart.current
          setPulled(dy > 0 ? Math.min(110, dy * 0.5) : 0)
        },
        onTouchEnd: () => {
          if (pullStart.current !== null && pulled >= PULL_TO_REFRESH) onRefresh()
          pullStart.current = null
          setPulled(0)
        },
      }
    : {}

  return (
    <>
    {pulled > 0 ? (
      <div className="pointer-events-none fixed inset-x-0 top-0 z-40 flex justify-center" style={{ transform: `translateY(${pulled}px)` }} aria-hidden>
        <span className={cn('flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white', pulled >= PULL_TO_REFRESH && 'bg-white text-black')}>
          <RotateCw className="h-4 w-4" strokeWidth={2.4} style={{ transform: `rotate(${pulled * 3}deg)` }} />
        </span>
      </div>
    ) : null}
    <div
      ref={scrollerRef}
      onScroll={onScroll}
      onKeyDown={onKeyDown}
      {...pullHandlers}
      tabIndex={0}
      aria-label={t('Recitations')}
      className="qari-swipe qari-swipe-scroller fixed inset-x-0 top-0 z-30 overflow-y-scroll bg-black"
      style={{ bottom: `calc(${BOTTOM_NAV_HEIGHT_REM}rem + env(safe-area-inset-bottom))` }}
    >
      {items.length === 0 && loading ? (
        <section className="qari-swipe-slide flex h-full w-full items-center justify-center" aria-hidden>
          <span className="qari-skeleton h-24 w-24 rounded-full opacity-50" />
        </section>
      ) : null}

      {items.length === 0 && !loading && empty ? (
        <section className="qari-swipe-slide flex h-full w-full flex-col items-center justify-center gap-3 px-8 text-center">
          {empty}
        </section>
      ) : null}

      {items.map((recitation, i) => (
        <div key={recitation.id} className="qari-swipe-slide h-full w-full">
          <Slide
            recitation={recitation}
            active={i === clampedActive}
            near={Math.abs(i - clampedActive) <= 1}
            playback={i === clampedActive ? player : null}
            viewerId={viewerId}
            viewerUsername={viewerUsername}
            onToggle={onToggle}
            onRemoved={onRemoved}
            onUpdated={onUpdated}
            onNotice={onNotice}
            onShowList={onShowList}
          />
        </div>
      ))}

      {items.length > 0 ? (
        <section className="qari-swipe-slide flex h-full w-full flex-col items-center justify-center gap-4 px-8 text-center">
          {hasMore ? (
            loadingMore ? (
              <Loader2 className="h-6 w-6 animate-spin text-[var(--home-muted)]" strokeWidth={2} aria-label={t('Loading')} />
            ) : (
              <button
                type="button"
                onClick={() => {
                  tapFeedback()
                  onLoadMore()
                }}
                className="qari-pill qari-press ed-focus"
                style={{ height: '2.5rem', padding: '0 1.25rem' }}
              >
                {t('Show more')}
              </button>
            )
          ) : (
            <>
              <p className="home-serif text-[24px] font-medium tracking-[-0.01em] text-[var(--home-heading)]">
                {t('You’re all caught up')}
              </p>
              <button
                type="button"
                onClick={() => {
                  tapFeedback()
                  goTo(0)
                }}
                className="qari-pill qari-press ed-focus"
                style={{ height: '2.5rem', padding: '0 1.25rem' }}
              >
                {t('Back to the top')}
              </button>
            </>
          )}
        </section>
      ) : null}

      {/* Only on the very first slide, only until someone has swiped once. */}
      {!hintSeen && clampedActive === 0 && items.length > 1 ? (
        <div
          className="pointer-events-none fixed inset-x-0 z-30 flex flex-col items-center text-[11px] text-[var(--home-muted)]"
          style={{ bottom: `calc(${BOTTOM_NAV_HEIGHT_REM}rem + env(safe-area-inset-bottom) + 8.5rem)` }}
          aria-hidden
        >
          <ChevronUp className="qari-hint h-5 w-5" strokeWidth={2} />
          {t('Swipe up for the next one')}
        </div>
      ) : null}
    </div>
    </>
  )
}
