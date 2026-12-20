'use client'

/* Private photos must use the viewer’s same-origin session on each request.
   An image optimizer would bypass cookies or cache a private response. */
/* eslint-disable @next/next/no-img-element */

import { useState, useEffect, useCallback, useRef, type ReactNode } from 'react'
import {
  ArrowDownToLine,
  ArrowUpDown,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Expand,
  Heart,
  ImagePlus,
  Images,
  LockKeyhole,
  Pencil,
  Plus,
  Search,
  Star,
  Trash2,
  UserRoundCheck,
  X,
} from 'lucide-react'
import {
  filters,
  group,
  namesFor,
  orders,
  selectPhotos,
  type Album,
  type Photo,
  type PhotoDetails,
  type Filter,
  type Order,
} from '@/lib/memories'
import { download, imageUrl, photograph } from './files'
import s from './album.module.css'

type Props = {
  wedding?: string
  invitationKey?: string
  guestId?: string
  preview?: string
  offline?: boolean
}
const blank = { caption: '', event: '', bride: false, groom: false }
const label = (p: Photo) => p.caption || 'Wedding photo'
const stateLabel = {
  pending: 'Awaiting approval',
  processing: 'Processing',
  published: 'In album',
  failed: 'Processing failed',
}
const reason = (e: unknown) => (e instanceof Error ? e.message : 'Could not save this change.')
const dateText = (date: string) =>
  new Date(date + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

function Dialog({
  children,
  title,
  close,
  move,
}: {
  children: ReactNode
  title: string
  close: () => void
  move?: (d: number) => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    const prior = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      dialog.close()
      document.body.style.overflow = prior
    }
  }, [])
  return (
    <dialog
      ref={ref}
      className={s.dialog}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') move?.(1)
        if (e.key === 'ArrowLeft') move?.(-1)
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className={s.dialogInner}>
        <button className={s.close} aria-label="Close photo dialog" onClick={close}>
          <X size={20} />
        </button>
        {children}
      </div>
    </dialog>
  )
}

function Preview({ file }: { file: File }) {
  const ref = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const src = URL.createObjectURL(file)
    ref.current!.src = src
    return () => URL.revokeObjectURL(src)
  }, [file])
  return <img ref={ref} alt="Selected upload" />
}

export default function Memories({ wedding, invitationKey, preview, guestId, offline }: Props) {
  const host = !!wedding
  const base =
    host || preview
      ? '/api/host/memories?wedding=' +
        encodeURIComponent(wedding || preview!) +
        (preview ? '&preview=' + encodeURIComponent(guestId!) : '')
      : '/api/guest/memories?invitationKey=' + encodeURIComponent(invitationKey!)
  const [album, setAlbum] = useState<Album>()
  const [filter, show] = useState<Filter>('all'),
    [order, sort] = useState<Order>('newest')
  const [query, type] = useState(''),
    [event, choose] = useState(''),
    [person, pickPerson] = useState('')
  const [focus, open] = useState(''),
    [composer, compose] = useState(''),
    [directAtOpen, setDirectAtOpen] = useState(false),
    [confirm, ask] = useState(false)
  const [draft, edit] = useState<PhotoDetails>(blank),
    [files, select] = useState<File[]>([])
  const [busy, work] = useState(''),
    [err, fail] = useState(''),
    [notice, say] = useState('')
  const revision = useRef(0)
  const input = useRef<HTMLInputElement>(null)
  const swipe = useRef<{ x: number; y: number } | null>(null)
  const load = useCallback(async () => {
    const serial = ++revision.current
    try {
      const r = await fetch(base, { cache: 'no-store' })
      const data = (await r.json()) as Album & { error?: string }
      if (serial !== revision.current) return
      if (!r.ok) throw Error(data.error || 'This album is unavailable.')
      setAlbum(data)
    } catch (e) {
      if (serial === revision.current) {
        setAlbum(undefined)
        fail(reason(e))
      }
    }
  }, [base])
  const processing = album?.photos.some((p) => p.status === 'processing')
  useEffect(() => {
    if (offline) return
    const first = setTimeout(() => void load(), 0)
    const refresh = () => {
      if (document.visibilityState === 'visible') void load()
    }
    const id = setInterval(refresh, processing ? 3500 : 12000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(id)
      clearTimeout(first)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [load, offline, processing])
  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => say(''), 4200)
    return () => clearTimeout(t)
  }, [notice])
  if (offline) return <div className={s.empty}>Reconnect to view the private album.</div>
  if (!album)
    return (
      <div className={s.empty} role="status">
        {err || 'Opening memories…'}
        {err && (
          <button
            onClick={() => {
              fail('')
              void load()
            }}
          >
            Retry
          </button>
        )}
      </div>
    )
  const people = Array.from(new Set(album.photos.flatMap((p) => namesFor(album, p)))).sort((a, b) =>
    a.localeCompare(b),
  )
  const selection = album.photos.filter((p) => !person || namesFor(album, p).includes(person))
  const matches = selectPhotos({ ...album, photos: selection }, 'all', event, query, order)
  const photos = matches.filter((p) => group(p, filter))
  const published = album.photos.filter((p) => p.status === 'published')
  const pending = album.photos.filter((p) => p.status === 'pending')
  const cover = published.find((p) => p.cover) || published[0]
  const active = album.photos.find((p) => p.id === focus)
  const current = photos.findIndex((p) => p.id === focus)
  const eventName = (p: Photo) => album.events.find((e) => e.id === p.event)?.name
  const categories: Filter[] = [
    'all',
    ...(!host && !preview ? ['me' as const, 'mine' as const] : []),
    'bride',
    'groom',
    'couple',
    ...(host ? ['mine' as const] : []),
    ...(!preview ? ['liked' as const] : []),
  ]
  if (host && (!album.photos.every((p) => p.status === 'published') || filter === 'pending'))
    categories.push('pending')
  const clear = () => {
    show('all')
    choose('')
    type('')
    pickPerson('')
  }
  const close = () => {
    if (!busy) {
      open('')
      compose('')
      select([])
      fail('')
      ask(false)
    }
  }
  const turn = (d: number) => {
    if (busy || confirm || current < 0) return
    open(photos[(current + d + photos.length) % photos.length].id)
    fail('')
  }
  // A refresh must not silently widen the audience of a draft opened for review.
  const instant = directAtOpen && album.instant === true && !host
  const launch = (p?: Photo) => {
    setDirectAtOpen(album.instant === true)
    fail('')
    say('')
    ask(false)
    select([])
    edit(
      p
        ? { event: p.event, caption: p.caption, bride: p.bride, groom: p.groom }
        : { ...blank, event: event || album.events[0]?.id || '' },
    )
    compose(p?.id || 'add')
  }
  async function change(task: string, fn: () => Promise<void>) {
    if (busy) return
    work(task)
    fail('')
    say('')
    try {
      await fn()
    } catch (e) {
      fail(reason(e))
    } finally {
      work('')
    }
  }
  async function post(payload: object) {
    const r = await fetch(base, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-baraat': '1' },
      body: JSON.stringify(payload),
    })
    if (!r.ok) throw Error(((await r.json()) as { error?: string }).error || 'Please refresh and retry.')
    await load()
  }
  const act = (p: Photo, action: string, on?: boolean) =>
    change('Saving…', async () => {
      await post({ id: p.id, type: action, on })
      if (['approve', 'cover', 'delete'].includes(action)) {
        open('')
        ask(false)
        if (action === 'approve' && pending.length === 1) show('all')
        say(
          action === 'approve'
            ? 'Photo added to the shared album.'
            : action === 'cover'
              ? 'Cover updated.'
              : 'Photo removed.',
        )
      }
    })
  const save = () =>
    change('Saving…', async () => {
      if (composer !== 'add') {
        await post({ type: 'edit', id: composer, details: draft })
        compose('')
        open('')
        say('Photo details updated.')
        return
      }
      const queue = [...files]
      try {
        while (queue.length) {
          work('Uploading ' + (files.length - queue.length + 1) + ' of ' + files.length)
          const blob = await photograph(queue[0])
          const r = await fetch(base, {
            method: 'POST',
            headers: {
              'content-type': 'image/jpeg',
              ...(instant ? { 'x-photo-sharing': 'instant' } : {}),
              'x-photo': encodeURIComponent(JSON.stringify(draft)),
              'x-baraat': '1',
            },
            body: blob,
          })
          if (!r.ok)
            throw Error(((await r.json()) as { error?: string }).error || 'Upload failed. Please retry.')
          queue.shift()
          select([...queue])
        }
        compose('')
        open('')
        clear()
        sort('newest')
        if (!host) show('mine')
        say(
          instant
            ? 'Photos are shared with guests at this event once processed.'
            : host
              ? 'Upload received. Photos appear once processed.'
              : 'Your upload is private until the organizer approves it.',
        )
      } finally {
        await load()
      }
    })
  const chooseFiles = (list: FileList | null) => {
    if (!list?.length) return
    const items = Array.from(list)
    if (items.length > 8) {
      fail('Choose up to eight photos at a time.')
      return
    }
    if (
      items.some(
        (f) => f.size > 12 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(f.type),
      )
    ) {
      fail('Choose JPEG, PNG or WebP images up to 12 MB each.')
      return
    }
    fail('')
    select(items)
  }
  const exportFiles = (list: Photo[]) => change('Preparing…', () => download(base, list, work))
  const heart = (p: Photo) => (
    <button
      className={s.heart}
      aria-label={(p.liked ? 'Unlike ' : 'Like ') + label(p)}
      aria-pressed={p.liked}
      disabled={!!busy}
      onClick={() => act(p, 'like', !p.liked)}
    >
      <Heart size={17} fill={p.liked ? 'currentColor' : 'none'} />
      {p.likes || ''}
    </button>
  )
  const count = photos.length
  const ready = photos.filter((p) => p.status === 'published')
  const message = err ? (
    <p role="alert" className={s.error}>
      {err}
    </p>
  ) : busy ? (
    <p role="status" className={s.progress}>
      {busy}
    </p>
  ) : null
  return (
    <section className={s.album} aria-label="Wedding album">
      <div className={s.banner}>
        <div className={s.intro}>
          <span className={s.eyebrow}>
            <LockKeyhole size={13} /> Private wedding album
          </span>
          <h1>{album.couple}</h1>
          <p>
            {album.city} <i>·</i> {dateText(album.date)} <i>·</i> {published.length}{' '}
            {published.length === 1 ? 'photo' : 'photos'}
          </p>
          {!preview ? (
            <div className={s.tools}>
              <button
                className={s.primary}
                onClick={() => launch()}
                disabled={!!busy || !album.events.length}
              >
                <Plus size={18} />
                Add photos
              </button>
              {host && published.length > 0 && (
                <button
                  className={s.secondary}
                  disabled={!!busy || !ready.length}
                  onClick={() => exportFiles(ready)}
                >
                  <ArrowDownToLine size={17} />
                  {ready.length === published.length ? 'Download album' : 'Download ' + ready.length}
                </button>
              )}
            </div>
          ) : (
            <p>Guest preview · Viewing only</p>
          )}
        </div>
        {cover ? (
          <button
            className={s.cover}
            aria-label="Open album cover"
            onClick={() => {
              open(cover.id)
              ask(false)
            }}
          >
            <img src={imageUrl(base, cover, true)} alt={label(cover)} />
            <span>
              <Expand size={16} />
            </span>
          </button>
        ) : (
          <div className={s.waiting}>
            <Camera size={38} strokeWidth={1.2} />
          </div>
        )}
      </div>
      {host && (
        <label className={s.sharing}>
          <input
            type="checkbox"
            checked={!!album.instant}
            disabled={!!busy}
            onChange={(e) => {
              const instant = e.currentTarget.checked
              void change('Saving…', () => post({ type: 'sharing', instant }))
            }}
          />
          <span>
            <strong>Instant sharing</strong>
            {album.instant
              ? 'New photos go directly to guests invited to the event.'
              : 'Review new guest photos before sharing them.'}
          </span>
        </label>
      )}
      {host && pending.length > 0 && (
        <button
          className={s.review}
          onClick={() => {
            clear()
            show('pending')
          }}
        >
          <Images size={19} />
          {pending.length} {pending.length === 1 ? 'photo needs' : 'photos need'} your approval{' '}
          <ChevronRight size={17} />
        </button>
      )}
      <div className={s.bar}>
        <div className={s.heading}>
          <h2>Memories</h2>
          {host && (
            <button
              aria-label="Edit couple names"
              title="Edit couple names"
              onClick={() => {
                fail('')
                compose('couple')
              }}
            >
              <Pencil size={16} />
            </button>
          )}
        </div>
        <div className={s.controls}>
          <label className={s.search}>
            <Search size={16} />
            <input
              type="search"
              aria-label="Search by name or caption"
              placeholder="Name or caption"
              value={query}
              onChange={(e) => type(e.target.value)}
            />
          </label>
          <label className={s.select}>
            <select aria-label="Filter by name" value={person} onChange={(e) => pickPerson(e.target.value)}>
              <option value="">Everyone</option>
              {person && !people.includes(person) && <option value={person}>Name unavailable</option>}
              {people.map((name) => (
                <option value={name} key={name}>
                  {name}
                </option>
              ))}
            </select>
            <ChevronDown size={14} />
          </label>
          <label className={s.select}>
            <select aria-label="Filter by event" value={event} onChange={(e) => choose(e.target.value)}>
              <option value="">All events</option>
              {album.events.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
            <ChevronDown size={14} />
          </label>
          <label className={s.select}>
            <ArrowUpDown size={15} />
            <select aria-label="Sort photos" value={order} onChange={(e) => sort(e.target.value as Order)}>
              {Object.entries(orders).map(([k, v]) => (
                <option value={k} key={k}>
                  {v}
                </option>
              ))}
            </select>
            <ChevronDown size={14} />
          </label>
        </div>
      </div>
      <div className={s.tabs} data-count={categories.length} role="group" aria-label="Collections">
        {categories.map((k) => (
          <button key={k} aria-pressed={filter === k} onClick={() => show(k)}>
            {filters[k]} <span>{matches.filter((p) => group(p, k)).length}</span>
          </button>
        ))}
      </div>
      {!composer &&
        !active &&
        (message ||
          (notice && (
            <p className={s.success} role="status">
              {notice}
            </p>
          )))}
      {(query || event || person || filter !== 'all') && (
        <div className={s.active}>
          <span aria-live="polite">
            {count} {count === 1 ? 'photo' : 'photos'} found
          </span>
          <button onClick={clear}>
            Clear filters <X size={14} />
          </button>
        </div>
      )}
      {count === 0 ? (
        <div className={s.empty}>
          <Images size={35} strokeWidth={1.3} />
          <h3>
            {!album.photos.length
              ? 'The first memory is yours'
              : filter === 'me'
                ? 'Find yourself in a photo'
                : filter === 'liked'
                  ? 'Your favourites will appear here'
                  : 'No photos match'}
          </h3>
          <p>
            {!album.photos.length
              ? 'Add a photo from the day to start this album.'
              : filter === 'me'
                ? 'Open a photo and choose “Tag myself” to add it here.'
                : 'Try another name, collection or event.'}
          </p>
          {!!album.photos.length && <button onClick={clear}>See all photos</button>}
        </div>
      ) : (
        <div className={s.grid}>
          {photos.map((p) => (
            <article key={p.id} className={s.tile}>
              <button
                className={s.image}
                aria-label={'Open ' + label(p)}
                onClick={() => {
                  open(p.id)
                  ask(false)
                  fail('')
                }}
              >
                {['processing', 'failed'].includes(p.status) ? (
                  <span className={s.waiting}>
                    <Images size={30} />
                  </span>
                ) : (
                  <img loading="lazy" src={imageUrl(base, p)} alt={label(p)} />
                )}
                {p.status !== 'published' ? (
                  <span className={s.badge}>{stateLabel[p.status]}</span>
                ) : p.cover ? (
                  <span className={s.badge}>
                    <Star size={12} /> Cover
                  </span>
                ) : null}
              </button>
              <div className={s.meta}>
                <button
                  onClick={() => {
                    open(p.id)
                    ask(false)
                  }}
                >
                  <strong>{p.caption || eventName(p)}</strong>
                  <small>
                    {[p.caption && eventName(p), ...namesFor(album, p)].filter(Boolean).join(' · ') ||
                      'Wedding album'}
                  </small>
                </button>
                {!preview && p.status === 'published' && heart(p)}
              </div>
            </article>
          ))}
        </div>
      )}
      {composer === 'couple' ? (
        <Dialog title="Edit couple names" close={close}>
          <form
            className={s.form}
            onSubmit={(e) => {
              e.preventDefault()
              const data = new FormData(e.currentTarget)
              void change('Saving…', async () => {
                await post({ type: 'couple', bride: data.get('bride'), groom: data.get('groom') })
                compose('')
                clear()
                say('Album names updated.')
              })
            }}
          >
            <h2>Couple names</h2>
            <p>
              Guests can find photos marked Bride or Groom by these names. Leave either blank to use the role
              alone.
            </p>
            <label>
              Bride’s display name
              <input name="bride" maxLength={60} defaultValue={album.roles?.bride} placeholder="Bride" />
            </label>
            <label>
              Groom’s display name
              <input name="groom" maxLength={60} defaultValue={album.roles?.groom} placeholder="Groom" />
            </label>
            {message}
            <button className={s.primary} disabled={!!busy}>
              Save names
            </button>
          </form>
        </Dialog>
      ) : composer ? (
        <Dialog title={composer === 'add' ? 'Add photos' : 'Edit photo'} close={close}>
          <form
            className={s.form}
            onSubmit={(e) => {
              e.preventDefault()
              void save()
            }}
          >
            <h2>{composer === 'add' ? 'Add photos' : 'Edit photo'}</h2>
            {composer === 'add' && (
              <>
                <input
                  ref={input}
                  hidden
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp"
                  aria-label="Choose photos"
                  onChange={(e) => {
                    chooseFiles(e.target.files)
                    e.target.value = ''
                  }}
                />
                <button
                  className={s.drop}
                  type="button"
                  disabled={!!busy}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault()
                    if (!busy) chooseFiles(e.dataTransfer.files)
                  }}
                  onClick={() => input.current?.click()}
                >
                  {files.length ? (
                    <>
                      <span>
                        {files.map((file, i) => (
                          <Preview key={i} file={file} />
                        ))}
                      </span>
                      Change selection · {files.length} selected
                    </>
                  ) : (
                    <>
                      <ImagePlus size={28} />
                      Choose photos<small>Up to 8 · JPEG, PNG or WebP · 12 MB each</small>
                    </>
                  )}
                </button>
              </>
            )}
            <label>
              Event
              <select
                required
                disabled={composer !== 'add'}
                value={draft.event}
                onChange={(e) => edit({ ...draft, event: e.target.value })}
              >
                {album.events.map((e) => (
                  <option value={e.id} key={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Caption
              <input
                maxLength={120}
                placeholder="A few words about this moment"
                value={draft.caption}
                onChange={(e) => edit({ ...draft, caption: e.target.value })}
              />
            </label>
            <fieldset>
              <legend>In these photos</legend>
              {(['bride', 'groom'] as const).map((k) => (
                <label key={k}>
                  <input
                    type="checkbox"
                    checked={draft[k]}
                    onChange={(e) => edit({ ...draft, [k]: e.target.checked })}
                  />
                  {filters[k]}
                </label>
              ))}
            </fieldset>
            <p>
              <LockKeyhole size={13} />{' '}
              {host || instant
                ? 'Visible to guests invited to this event.'
                : 'Only guests invited to this event can see approved photos.'}{' '}
              Share with permission. Location data is removed.
            </p>
            {message}
            <button disabled={!!busy || (composer === 'add' && !files.length)} className={s.primary}>
              {composer === 'add'
                ? host
                  ? 'Publish photos'
                  : instant
                    ? 'Share photos'
                    : 'Send for approval'
                : 'Save details'}
            </button>
          </form>
        </Dialog>
      ) : active ? (
        <Dialog title="Photo viewer" close={close} move={turn}>
          <div className={s.viewer}>
            <div
              className={s.stage}
              onTouchStart={(e) => {
                const t = e.touches[0]
                swipe.current = e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null
              }}
              onTouchCancel={() => {
                swipe.current = null
              }}
              onTouchEnd={(e) => {
                const start = swipe.current
                swipe.current = null
                if (!start || e.touches.length || window.visualViewport?.scale !== 1) return
                const t = e.changedTouches[0],
                  dx = t.clientX - start.x
                if (Math.abs(dx) > 50 && Math.abs(dx) > 2 * Math.abs(t.clientY - start.y))
                  turn(dx < 0 ? 1 : -1)
              }}
            >
              {['processing', 'failed'].includes(active.status) ? (
                <span>{stateLabel[active.status]}</span>
              ) : (
                <img key={active.id} src={imageUrl(base, active, true)} alt={label(active)} />
              )}
              {count > 1 && current >= 0 && (
                <>
                  <button className={s.prev} aria-label="Previous photo" onClick={() => turn(-1)}>
                    <ChevronLeft />
                  </button>
                  <button className={s.next} aria-label="Next photo" onClick={() => turn(1)}>
                    <ChevronRight />
                  </button>
                  <span className={s.index}>
                    {current + 1} / {count}
                  </span>
                </>
              )}
            </div>
            <div className={s.about}>
              <small>
                {eventName(active)} · {stateLabel[active.status]}
              </small>
              <h2>{active.caption || eventName(active)}</h2>
              <p>{namesFor(album, active).join(' · ')}</p>
              {!preview && (
                <div className={s.tools}>
                  {active.status === 'published' && (
                    <>
                      {heart(active)}
                      <button onClick={() => exportFiles([active])} disabled={!!busy}>
                        <ArrowDownToLine size={16} />
                        Download
                      </button>
                      {!host && (
                        <button
                          aria-pressed={active.tagged}
                          disabled={!!busy}
                          onClick={() => act(active, 'tag', !active.tagged)}
                        >
                          <UserRoundCheck size={16} />
                          {active.tagged ? 'Remove my tag' : 'Tag myself'}
                        </button>
                      )}
                      {host && !active.cover && (
                        <button disabled={!!busy} onClick={() => act(active, 'cover')}>
                          <Star size={16} />
                          Set cover
                        </button>
                      )}
                    </>
                  )}
                  {host && active.status === 'pending' && (
                    <button disabled={!!busy} className={s.primary} onClick={() => act(active, 'approve')}>
                      <Check size={17} />
                      Approve photo
                    </button>
                  )}
                  {host && ['published', 'pending'].includes(active.status) && (
                    <button onClick={() => launch(active)} disabled={!!busy}>
                      <Pencil size={15} />
                      Edit
                    </button>
                  )}
                  {(host || active.mine) && (
                    <button className={s.remove} disabled={!!busy} onClick={() => ask(true)}>
                      <Trash2 size={16} />
                      Remove
                    </button>
                  )}
                </div>
              )}
              {!host && !preview && active.status === 'published' && (
                <p className={s.privacy}>
                  Tagging yourself makes your name visible and searchable on this photo for event guests.
                  Remove your tag anytime.
                </p>
              )}
              {confirm && (
                <div className={s.tools} role="alert">
                  Remove this photo for everyone?
                  <button className={s.remove} onClick={() => act(active, 'delete')} disabled={!!busy}>
                    Remove photo
                  </button>
                  <button onClick={() => ask(false)}>Cancel</button>
                </div>
              )}
              {message}
            </div>
          </div>
        </Dialog>
      ) : null}
    </section>
  )
}
