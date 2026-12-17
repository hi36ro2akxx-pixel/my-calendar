import { useState, useMemo, useEffect } from 'react'
import './App.css'

import shiroImg from './assets/shiro.png'
import kuroImg from './assets/kuro.png'
import mixImg from './assets/mix.png'
import pomenoriImg from './assets/pomenori.png'
import kuriimuImg from './assets/kuriimu.png'
import esaImg from './assets/esa.png'
import honeImg from './assets/hone.png'
import boruImg from './assets/boru.png'
import teImg from './assets/te.png'

const API_URL = 'http://localhost:3001/events'

const CATEGORY_COLORS = [
  { id: 'pink', label: 'ピンク', bg: '#ffd6e5', text: '#6e2f47', border: '#ffb3ce' },
  { id: 'mint', label: 'ミント', bg: '#d4f7e1', text: '#26593a', border: '#a8ebc1' },
  { id: 'blue', label: 'ブルー', bg: '#d6eaff', text: '#27446b', border: '#b0d4ff' },
  { id: 'lavender', label: 'ラベンダー', bg: '#eadcff', text: '#472e6b', border: '#d1b5ff' },
  { id: 'peach', label: 'ピーチ', bg: '#ffe4cc', text: '#6e4023', border: '#ffc799' },
]

const REPEAT_OPTIONS = [
  { value: 'none', label: 'なし' },
  { value: 'daily', label: '毎日' },
  { value: 'weekly', label: '毎週（曜日指定）' },
  { value: 'monthly', label: '毎月（日指定）' },
  { value: 'yearly', label: '毎年' },
]

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土']
const HOURS = Array.from({ length: 24 }, (_, i) => i)

function formatDateKey(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function formatDateTimeLocal(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  const h = String(date.getHours()).padStart(2, '0')
  const min = String(date.getMinutes()).padStart(2, '0')
  return `${y}-${m}-${d}T${h}:${min}`
}

function formatTime(date) {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

function parseDateLocal(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number)
  return new Date(y, m - 1, d)
}

function addDays(date, days) {
  const d = new Date(date)
  d.setDate(d.getDate() + days)
  return d
}

function getStartOfWeek(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  d.setDate(d.getDate() - d.getDay())
  return d
}

function getMonthCells(year, month) {
  const firstDay = new Date(year, month, 1)
  const lastDay = new Date(year, month + 1, 0)

  const startDay = new Date(firstDay)
  startDay.setDate(firstDay.getDate() - firstDay.getDay())

  const endDay = new Date(lastDay)
  endDay.setDate(lastDay.getDate() + (6 - lastDay.getDay()))

  const cells = []
  const current = new Date(startDay)
  while (current <= endDay) {
    cells.push({
      date: new Date(current),
      isCurrentMonth: current.getMonth() === month,
    })
    current.setDate(current.getDate() + 1)
  }
  return cells
}

function buildMonthlyDate(year, monthIndex, targetDay, hour, minute) {
  const lastDayOfMonth = new Date(year, monthIndex + 1, 0).getDate()
  const day = Math.min(Math.max(Number(targetDay) || 1, 1), lastDayOfMonth)
  return new Date(year, monthIndex, day, hour, minute)
}

function expandEventsForRange(events, rangeStart, rangeEnd) {
  const occurrences = []
  const rangeStartMs = rangeStart.getTime()
  const rangeEndMs = rangeEnd.getTime()

  events.forEach((ev) => {
    const baseStart = new Date(ev.start)
    const baseEnd = new Date(ev.end)
    if (isNaN(baseStart.getTime()) || isNaN(baseEnd.getTime())) return
    const durationMs = Math.max(baseEnd.getTime() - baseStart.getTime(), 30 * 60 * 1000)

    if (!ev.repeat || ev.repeat === 'none') {
      if (baseEnd.getTime() >= rangeStartMs && baseStart.getTime() <= rangeEndMs) {
        occurrences.push({
          ...ev,
          instanceId: `${ev.id}_${ev.start}`,
          instanceDateKey: formatDateKey(baseStart),
          occStart: baseStart,
          occEnd: baseEnd,
        })
      }
      return
    }

    const excluded = ev.excludedDates || []
    const untilMs = ev.repeatUntil ? new Date(`${ev.repeatUntil}T23:59:59`).getTime() : Infinity
    const baseStartMidnight = new Date(baseStart.getFullYear(), baseStart.getMonth(), baseStart.getDate()).getTime()

    if (ev.repeat === 'daily') {
      for (let step = 0; step < 400; step++) {
        const occStart = addDays(baseStart, step)
        const occEnd = new Date(occStart.getTime() + durationMs)
        if (occStart.getTime() > rangeEndMs || occStart.getTime() > untilMs) break
        const dateKey = formatDateKey(occStart)
        if (!excluded.includes(dateKey) && occEnd.getTime() >= rangeStartMs) {
          occurrences.push({
            ...ev,
            instanceId: `${ev.id}_${dateKey}`,
            instanceDateKey: dateKey,
            occStart,
            occEnd,
          })
        }
      }
      return
    }

    if (ev.repeat === 'weekly') {
      const selectedDays =
        Array.isArray(ev.repeatWeekdays) && ev.repeatWeekdays.length > 0
          ? ev.repeatWeekdays
          : [baseStart.getDay()]

      const scanStart = new Date(Math.max(baseStartMidnight, rangeStartMs))
      scanStart.setHours(baseStart.getHours(), baseStart.getMinutes(), 0, 0)
      const scanEnd = new Date(Math.min(rangeEndMs, untilMs))

      const cur = new Date(scanStart.getFullYear(), scanStart.getMonth(), scanStart.getDate(), baseStart.getHours(), baseStart.getMinutes())
      const endMidnight = new Date(scanEnd.getFullYear(), scanEnd.getMonth(), scanEnd.getDate()).getTime()

      while (cur.getTime() <= endMidnight) {
        if (selectedDays.includes(cur.getDay())) {
          const occStart = new Date(cur)
          const occEnd = new Date(occStart.getTime() + durationMs)
          const dateKey = formatDateKey(occStart)
          if (!excluded.includes(dateKey) && occEnd.getTime() >= rangeStartMs) {
            occurrences.push({
              ...ev,
              instanceId: `${ev.id}_${dateKey}`,
              instanceDateKey: dateKey,
              occStart,
              occEnd,
            })
          }
        }
        cur.setDate(cur.getDate() + 1)
      }
      return
    }

    if (ev.repeat === 'monthly') {
      const targetDay = ev.repeatMonthDay || baseStart.getDate()
      const startMonthTotal = baseStart.getFullYear() * 12 + baseStart.getMonth()
      const endMonthTotal = rangeEnd.getFullYear() * 12 + rangeEnd.getMonth()

      for (let mTotal = startMonthTotal; mTotal <= endMonthTotal; mTotal++) {
        const y = Math.floor(mTotal / 12)
        const m = mTotal % 12
        const occStart = buildMonthlyDate(y, m, targetDay, baseStart.getHours(), baseStart.getMinutes())
        if (occStart.getTime() < baseStartMidnight) continue
        if (occStart.getTime() > rangeEndMs || occStart.getTime() > untilMs) break

        const occEnd = new Date(occStart.getTime() + durationMs)
        const dateKey = formatDateKey(occStart)
        if (!excluded.includes(dateKey) && occEnd.getTime() >= rangeStartMs) {
          occurrences.push({
            ...ev,
            instanceId: `${ev.id}_${dateKey}`,
            instanceDateKey: dateKey,
            occStart,
            occEnd,
          })
        }
      }
      return
    }

    if (ev.repeat === 'yearly') {
      for (let step = 0; step < 50; step++) {
        const occStart = new Date(
          baseStart.getFullYear() + step,
          baseStart.getMonth(),
          baseStart.getDate(),
          baseStart.getHours(),
          baseStart.getMinutes()
        )
        const occEnd = new Date(occStart.getTime() + durationMs)
        if (occStart.getTime() > rangeEndMs || occStart.getTime() > untilMs) break
        const dateKey = formatDateKey(occStart)
        if (!excluded.includes(dateKey) && occEnd.getTime() >= rangeStartMs) {
          occurrences.push({
            ...ev,
            instanceId: `${ev.id}_${dateKey}`,
            instanceDateKey: dateKey,
            occStart,
            occEnd,
          })
        }
      }
    }
  })

  return occurrences.sort((a, b) => a.occStart.getTime() - b.occStart.getTime())
}

function occursOnDate(occ, dateKey) {
  const dayStart = new Date(`${dateKey}T00:00:00`).getTime()
  const dayEnd = new Date(`${dateKey}T23:59:59`).getTime()
  return occ.occStart.getTime() <= dayEnd && occ.occEnd.getTime() >= dayStart
}

function getCategoryStyle(colorId) {
  return CATEGORY_COLORS.find((c) => c.id === colorId) || CATEGORY_COLORS[0]
}

function App() {
  const today = useMemo(() => new Date(), [])
  const todayKey = formatDateKey(today)

  const [events, setEvents] = useState([])

  useEffect(() => {
    fetch(API_URL)
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) setEvents(data)
      })
      .catch((err) => console.error('予定の読み込みに失敗しました:', err))
  }, [])

  const [viewMode, setViewMode] = useState('month')
  const [currentDate, setCurrentDate] = useState(today)
  const [selectedDateKey, setSelectedDateKey] = useState(todayKey)

  const [searchQuery, setSearchQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [filterStartDate, setFilterStartDate] = useState('')
  const [filterEndDate, setFilterEndDate] = useState('')
  const [showFilters, setShowFilters] = useState(false)

  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingEvent, setEditingEvent] = useState(null)
  const [formTitle, setFormTitle] = useState('')
  const [formStart, setFormStart] = useState('')
  const [formEnd, setFormEnd] = useState('')
  const [formLocation, setFormLocation] = useState('')
  const [formDescription, setFormDescription] = useState('')
  const [formColor, setFormColor] = useState('pink')
  const [formRepeat, setFormRepeat] = useState('none')
  const [formRepeatMonthDay, setFormRepeatMonthDay] = useState(1)
  const [formRepeatWeekdays, setFormRepeatWeekdays] = useState([1])
  const [formRepeatUntil, setFormRepeatUntil] = useState('')
  const [formError, setFormError] = useState('')

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [draggedOcc, setDraggedOcc] = useState(null)

  const year = currentDate.getFullYear()
  const month = currentDate.getMonth()

  const monthCells = useMemo(() => getMonthCells(year, month), [year, month])
  const weekStart = useMemo(() => getStartOfWeek(currentDate), [currentDate])
  const weekDays = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))
  }, [weekStart])

  const [rangeStart, rangeEnd] = useMemo(() => {
    if (viewMode === 'month') {
      const s = new Date(monthCells[0].date)
      s.setHours(0, 0, 0, 0)
      const e = new Date(monthCells[monthCells.length - 1].date)
      e.setHours(23, 59, 59, 999)
      return [s, e]
    }
    if (viewMode === 'week') {
      const s = new Date(weekDays[0])
      s.setHours(0, 0, 0, 0)
      const e = new Date(weekDays[6])
      e.setHours(23, 59, 59, 999)
      return [s, e]
    }
    const s = new Date(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate(), 0, 0, 0, 0)
    const e = new Date(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate(), 23, 59, 59, 999)
    return [s, e]
  }, [viewMode, monthCells, weekDays, currentDate])

  const visibleOccurrences = useMemo(() => {
    const expanded = expandEventsForRange(events, rangeStart, rangeEnd)
    const q = searchQuery.trim().toLowerCase()

    return expanded.filter((occ) => {
      if (categoryFilter !== 'all' && occ.color !== categoryFilter) return false
      if (q) {
        const hay = `${occ.title} ${occ.description || ''} ${occ.location || ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      if (filterStartDate) {
        const fStart = new Date(`${filterStartDate}T00:00:00`).getTime()
        if (occ.occEnd.getTime() < fStart) return false
      }
      if (filterEndDate) {
        const fEnd = new Date(`${filterEndDate}T23:59:59`).getTime()
        if (occ.occStart.getTime() > fEnd) return false
      }
      return true
    })
  }, [events, rangeStart, rangeEnd, searchQuery, categoryFilter, filterStartDate, filterEndDate])

  const selectedDayOccurrences = useMemo(() => {
    return visibleOccurrences.filter((occ) => occursOnDate(occ, selectedDateKey))
  }, [visibleOccurrences, selectedDateKey])

  const selectedDateObj = useMemo(() => parseDateLocal(selectedDateKey), [selectedDateKey])

  const handlePrev = () => {
    if (viewMode === 'month') setCurrentDate(new Date(year, month - 1, 1))
    else if (viewMode === 'week') setCurrentDate(addDays(currentDate, -7))
    else {
      const next = addDays(currentDate, -1)
      setCurrentDate(next)
      setSelectedDateKey(formatDateKey(next))
    }
  }

  const handleNext = () => {
    if (viewMode === 'month') setCurrentDate(new Date(year, month + 1, 1))
    else if (viewMode === 'week') setCurrentDate(addDays(currentDate, 7))
    else {
      const next = addDays(currentDate, 1)
      setCurrentDate(next)
      setSelectedDateKey(formatDateKey(next))
    }
  }

  const handleGoToday = () => {
    const now = new Date()
    setCurrentDate(now)
    setSelectedDateKey(formatDateKey(now))
  }

  const handleDayClick = (d) => {
    setSelectedDateKey(formatDateKey(d))
    setCurrentDate(d)
  }

  const openCreateModal = (dateKey = selectedDateKey, startHour = 10) => {
    const base = parseDateLocal(dateKey)
    const s = new Date(base.getFullYear(), base.getMonth(), base.getDate(), startHour, 0)
    const e = new Date(base.getFullYear(), base.getMonth(), base.getDate(), startHour + 1, 0)

    setEditingEvent(null)
    setFormTitle('')
    setFormStart(formatDateTimeLocal(s))
    setFormEnd(formatDateTimeLocal(e))
    setFormLocation('')
    setFormDescription('')
    setFormColor('pink')
    setFormRepeat('none')
    setFormRepeatMonthDay(base.getDate())
    setFormRepeatWeekdays([base.getDay()])
    setFormRepeatUntil('')
    setFormError('')
    setIsModalOpen(true)
  }

  const openEditModal = (occ, e) => {
    if (e) e.stopPropagation()
    const orig = events.find((item) => item.id === occ.id) || occ
    const origStart = new Date(orig.start)
    setEditingEvent({ orig, occ })
    setFormTitle(orig.title)
    setFormStart(orig.start)
    setFormEnd(orig.end)
    setFormLocation(orig.location || '')
    setFormDescription(orig.description || '')
    setFormColor(orig.color || 'pink')
    setFormRepeat(orig.repeat || 'none')
    setFormRepeatMonthDay(orig.repeatMonthDay || (isNaN(origStart.getTime()) ? 1 : origStart.getDate()))
    setFormRepeatWeekdays(
      Array.isArray(orig.repeatWeekdays) && orig.repeatWeekdays.length > 0
        ? orig.repeatWeekdays
        : [isNaN(origStart.getTime()) ? 1 : origStart.getDay()]
    )
    setFormRepeatUntil(orig.repeatUntil || '')
    setFormError('')
    setIsModalOpen(true)
  }

  const toggleWeekday = (dayIdx) => {
    setFormRepeatWeekdays((prev) => {
      if (prev.includes(dayIdx)) {
        return prev.length > 1 ? prev.filter((d) => d !== dayIdx) : prev
      }
      return [...prev, dayIdx].sort((a, b) => a - b)
    })
  }

  const handleSave = async (e) => {
    e.preventDefault()
    if (!formTitle.trim()) {
      setFormError('タイトルは必須です')
      return
    }
    if (new Date(formEnd).getTime() < new Date(formStart).getTime()) {
      setFormError('終了日時は開始日時より後にしてください')
      return
    }
    if (formRepeat !== 'none' && formRepeatUntil) {
      const startDay = formatDateKey(new Date(formStart))
      if (formRepeatUntil < startDay) {
        setFormError('繰り返し終了日は開始日以降にしてください')
        return
      }
    }

    const repeatFields = {
      repeat: formRepeat,
      repeatMonthDay: formRepeat === 'monthly' ? Number(formRepeatMonthDay) : null,
      repeatWeekdays: formRepeat === 'weekly' ? formRepeatWeekdays : [],
      repeatUntil: formRepeat !== 'none' ? formRepeatUntil : '',
    }

    if (editingEvent) {
      const updated = {
        ...editingEvent.orig,
        title: formTitle.trim(),
        start: formStart,
        end: formEnd,
        location: formLocation.trim(),
        description: formDescription.trim(),
        color: formColor,
        ...repeatFields,
      }
      try {
        await fetch(`${API_URL}/${editingEvent.orig.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updated),
        })
        setEvents((prev) => prev.map((item) => (item.id === updated.id ? updated : item)))
      } catch (err) {
        console.error('編集の保存に失敗:', err)
      }
    } else {
      const newEvent = {
        id: `ev-${Date.now()}`,
        title: formTitle.trim(),
        start: formStart,
        end: formEnd,
        location: formLocation.trim(),
        description: formDescription.trim(),
        color: formColor,
        ...repeatFields,
        excludedDates: [],
      }
      try {
        const res = await fetch(API_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(newEvent),
        })
        const saved = await res.json()
        setEvents((prev) => [...prev, saved])
      } catch (err) {
        console.error('追加の保存に失敗:', err)
      }
    }
    setIsModalOpen(false)
  }

  const requestDelete = (occ, e) => {
    if (e) e.stopPropagation()
    setDeleteTarget(occ)
  }

  const confirmDeleteSingle = async () => {
    if (!deleteTarget) return
    try {
      if (deleteTarget.repeat && deleteTarget.repeat !== 'none') {
        const orig = events.find((item) => item.id === deleteTarget.id)
        const updatedExcluded = [...(orig?.excludedDates || []), deleteTarget.instanceDateKey]
        await fetch(`${API_URL}/${deleteTarget.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ excludedDates: updatedExcluded }),
        })
        setEvents((prev) =>
          prev.map((item) =>
            item.id === deleteTarget.id ? { ...item, excludedDates: updatedExcluded } : item
          )
        )
      } else {
        await fetch(`${API_URL}/${deleteTarget.id}`, {
          method: 'DELETE',
        })
        setEvents((prev) => prev.filter((item) => item.id !== deleteTarget.id))
      }
    } catch (err) {
      console.error('削除に失敗:', err)
    }
    setDeleteTarget(null)
    setIsModalOpen(false)
  }

  const confirmDeleteFollowing = async () => {
    if (!deleteTarget) return
    const prevDay = addDays(parseDateLocal(deleteTarget.instanceDateKey), -1)
    const prevDayKey = formatDateKey(prevDay)
    const orig = events.find((item) => item.id === deleteTarget.id)
    if (!orig) return

    try {
      if (formatDateKey(new Date(orig.start)) >= deleteTarget.instanceDateKey) {
        await fetch(`${API_URL}/${deleteTarget.id}`, { method: 'DELETE' })
        setEvents((prev) => prev.filter((item) => item.id !== deleteTarget.id))
      } else {
        await fetch(`${API_URL}/${deleteTarget.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ repeatUntil: prevDayKey }),
        })
        setEvents((prev) =>
          prev.map((item) =>
            item.id === deleteTarget.id ? { ...item, repeatUntil: prevDayKey } : item
          )
        )
      }
    } catch (err) {
      console.error('削除に失敗:', err)
    }
    setDeleteTarget(null)
    setIsModalOpen(false)
  }

  const handleDropOnDay = async (targetDate) => {
    if (!draggedOcc) return
    const orig = events.find((item) => item.id === draggedOcc.id)
    if (!orig) return

    const oldStart = new Date(orig.start)
    const oldEnd = new Date(orig.end)
    const durationMs = oldEnd.getTime() - oldStart.getTime()

    const newStart = new Date(
      targetDate.getFullYear(),
      targetDate.getMonth(),
      targetDate.getDate(),
      oldStart.getHours(),
      oldStart.getMinutes()
    )
    const newEnd = new Date(newStart.getTime() + durationMs)
    const patch = { start: formatDateTimeLocal(newStart), end: formatDateTimeLocal(newEnd) }

    try {
      await fetch(`${API_URL}/${orig.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      })
      setEvents((prev) =>
        prev.map((item) => (item.id === orig.id ? { ...item, ...patch } : item))
      )
    } catch (err) {
      console.error('移動の保存に失敗:', err)
    }
    setDraggedOcc(null)
  }

  const handleDropOnSlot = async (targetDate, hour) => {
    if (!draggedOcc) return
    const orig = events.find((item) => item.id === draggedOcc.id)
    if (!orig) return

    const oldStart = new Date(orig.start)
    const oldEnd = new Date(orig.end)
    const durationMs = Math.max(oldEnd.getTime() - oldStart.getTime(), 30 * 60 * 1000)

    const newStart = new Date(
      targetDate.getFullYear(),
      targetDate.getMonth(),
      targetDate.getDate(),
      hour,
      0
    )
    const newEnd = new Date(newStart.getTime() + durationMs)
    const patch = { start: formatDateTimeLocal(newStart), end: formatDateTimeLocal(newEnd) }

    try {
      await fetch(`${API_URL}/${orig.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      })
      setEvents((prev) =>
        prev.map((item) => (item.id === orig.id ? { ...item, ...patch } : item))
      )
    } catch (err) {
      console.error('移動の保存に失敗:', err)
    }
    setDraggedOcc(null)
  }

  const headerLabel =
    viewMode === 'month'
      ? `${year}年 ${month + 1}月`
      : viewMode === 'week'
      ? `${weekDays[0].getMonth() + 1}/${weekDays[0].getDate()} 〜 ${weekDays[6].getMonth() + 1}/${weekDays[6].getDate()}`
      : `${currentDate.getFullYear()}年 ${currentDate.getMonth() + 1}月${currentDate.getDate()}日`

  const clearFilters = () => {
    setSearchQuery('')
    setCategoryFilter('all')
    setFilterStartDate('')
    setFilterEndDate('')
  }

  return (
    <div className="cal-app">
      <header className="cal-header">
        <div className="cal-title-group">
          <h1>Calender</h1>
          <img src={shiroImg} alt="" className="pome-header-icon" />
          <span className="cal-current-label">{headerLabel}</span>
        </div>

        <div className="cal-controls">
          <div className="cal-nav-btns">
            <button type="button" onClick={handlePrev}>‹ 前へ</button>
            <button type="button" className="today-btn" onClick={handleGoToday}>今日</button>
            <button type="button" onClick={handleNext}>次へ ›</button>
          </div>

          <div className="cal-mode-tabs">
            <button type="button" className={viewMode === 'month' ? 'active' : ''} onClick={() => setViewMode('month')}>月表示</button>
            <button type="button" className={viewMode === 'week' ? 'active' : ''} onClick={() => setViewMode('week')}>週表示</button>
            <button type="button" className={viewMode === 'day' ? 'active' : ''} onClick={() => setViewMode('day')}>日表示</button>
          </div>

          <button type="button" className="filter-toggle-btn" onClick={() => setShowFilters((v) => !v)}>
            {showFilters ? '検索を閉じる' : '検索・絞込'}
          </button>

          <button type="button" className="add-event-btn" onClick={() => openCreateModal(selectedDateKey)}>
            + イベント追加
          </button>
        </div>
      </header>

      {showFilters && (
        <section className="filter-bar">
          <input
            type="text"
            className="filter-input"
            placeholder="タイトル・場所・詳細で検索..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <select className="filter-select" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
            <option value="all">すべてのカテゴリ</option>
            {CATEGORY_COLORS.map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </select>
          <div className="filter-dates">
            <input type="date" value={filterStartDate} onChange={(e) => setFilterStartDate(e.target.value)} />
            <span>〜</span>
            <input type="date" value={filterEndDate} onChange={(e) => setFilterEndDate(e.target.value)} />
          </div>
          <button type="button" className="clear-filter-btn" onClick={clearFilters}>クリア</button>
        </section>
      )}

      <div className="cal-body">
        <div className="cal-main-wrapper">
          <img src={kuroImg} alt="" className="pome-peek-left" />
          <img src={mixImg} alt="" className="pome-peek-right" />

          <main className="cal-main-panel">
            {viewMode === 'month' && (
              <div className="month-grid">
                {WEEKDAYS.map((w) => (
                  <div key={w} className="weekday-header">{w}</div>
                ))}
                {monthCells.map(({ date: cellDate, isCurrentMonth }) => {
                  const key = formatDateKey(cellDate)
                  const dayEvents = visibleOccurrences.filter((occ) => occursOnDate(occ, key))
                  const visibleLimit = 2
                  const hiddenCount = Math.max(dayEvents.length - visibleLimit, 0)
                  const isToday = key === todayKey
                  const isSelected = key === selectedDateKey

                  return (
                    <div
                      key={key}
                      className={`month-cell ${!isCurrentMonth ? 'is-outside' : ''} ${isToday ? 'is-today' : ''} ${isSelected ? 'is-selected' : ''}`}
                      onClick={() => handleDayClick(cellDate)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => handleDropOnDay(cellDate)}
                    >
                      <div className="cell-top">
                        <span className="cell-day-num">{cellDate.getDate()}</span>
                      </div>
                      <div className="cell-events">
                        {dayEvents.slice(0, visibleLimit).map((occ) => {
                          const style = getCategoryStyle(occ.color)
                          const isMultiDay = formatDateKey(occ.occStart) !== formatDateKey(occ.occEnd)
                          return (
                            <div
                              key={occ.instanceId}
                              draggable
                              onDragStart={() => setDraggedOcc(occ)}
                              className="event-chip"
                              style={{ background: style.bg, color: style.text, borderColor: style.border }}
                              onClick={(e) => openEditModal(occ, e)}
                              title={`${occ.title} (${formatTime(occ.occStart)}〜${formatTime(occ.occEnd)})`}
                            >
                              {isMultiDay ? '↔ ' : `${formatTime(occ.occStart)} `}
                              {occ.title}
                            </div>
                          )
                        })}
                        {hiddenCount > 0 && (
                          <button
                            type="button"
                            className="more-events-btn"
                            onClick={(e) => {
                              e.stopPropagation()
                              handleDayClick(cellDate)
                            }}
                          >
                            他{hiddenCount}件
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        className="mini-add-btn"
                        title="この日に追加"
                        onClick={(e) => {
                          e.stopPropagation()
                          handleDayClick(cellDate)
                          openCreateModal(key)
                        }}
                      >
                        +
                      </button>
                    </div>
                  )
                })}
              </div>
            )}

            {viewMode === 'week' && (
              <div className="time-grid-wrap">
                <div className="week-time-header">
                  <div className="time-gutter-head" />
                  {weekDays.map((d, idx) => {
                    const key = formatDateKey(d)
                    return (
                      <div
                        key={key}
                        className={`week-day-head ${key === todayKey ? 'is-today' : ''} ${key === selectedDateKey ? 'is-selected' : ''}`}
                        onClick={() => handleDayClick(d)}
                      >
                        <span>{WEEKDAYS[idx]}</span>
                        <strong>{d.getMonth() + 1}/{d.getDate()}</strong>
                      </div>
                    )
                  })}
                </div>
                <div className="week-time-body">
                  {HOURS.map((hour) => (
                    <div key={hour} className="week-time-row">
                      <div className="time-gutter">{String(hour).padStart(2, '0')}:00</div>
                      {weekDays.map((d) => {
                        const key = formatDateKey(d)
                        const slotEvents = visibleOccurrences.filter(
                          (occ) => occursOnDate(occ, key) && occ.occStart.getHours() === hour
                        )
                        return (
                          <div
                            key={`${key}-${hour}`}
                            className="time-slot"
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={() => handleDropOnSlot(d, hour)}
                            onClick={() => {
                              handleDayClick(d)
                              openCreateModal(key, hour)
                            }}
                          >
                            {slotEvents.map((occ) => {
                              const style = getCategoryStyle(occ.color)
                              return (
                                <div
                                  key={occ.instanceId}
                                  draggable
                                  onDragStart={(e) => {
                                    e.stopPropagation()
                                    setDraggedOcc(occ)
                                  }}
                                  onClick={(e) => openEditModal(occ, e)}
                                  className="slot-event-chip"
                                  style={{ background: style.bg, color: style.text, borderColor: style.border }}
                                >
                                  {formatTime(occ.occStart)}-{formatTime(occ.occEnd)} {occ.title}
                                </div>
                              )
                            })}
                          </div>
                        )
                      })}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {viewMode === 'day' && (
              <div className="day-time-wrap">
                <div className="day-view-top">
                  <h2>{currentDate.getMonth() + 1}月{currentDate.getDate()}日（{WEEKDAYS[currentDate.getDay()]}）</h2>
                  <button type="button" className="add-event-btn" onClick={() => openCreateModal(formatDateKey(currentDate), 10)}>
                    + この日に追加
                  </button>
                </div>
                <div className="day-time-body">
                  {HOURS.map((hour) => {
                    const key = formatDateKey(currentDate)
                    const slotEvents = visibleOccurrences.filter(
                      (occ) => occursOnDate(occ, key) && occ.occStart.getHours() === hour
                    )
                    return (
                      <div key={hour} className="day-time-row">
                        <div className="time-gutter">{String(hour).padStart(2, '0')}:00</div>
                        <div
                          className="day-time-slot"
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={() => handleDropOnSlot(currentDate, hour)}
                          onClick={() => openCreateModal(key, hour)}
                        >
                          {slotEvents.map((occ) => {
                            const style = getCategoryStyle(occ.color)
                            return (
                              <div
                                key={occ.instanceId}
                                draggable
                                onDragStart={(e) => {
                                  e.stopPropagation()
                                  setDraggedOcc(occ)
                                }}
                                onClick={(e) => openEditModal(occ, e)}
                                className="slot-event-card"
                                style={{ background: style.bg, color: style.text, borderColor: style.border }}
                              >
                                <strong>{formatTime(occ.occStart)} 〜 {formatTime(occ.occEnd)} {occ.title}</strong>
                                {occ.location && <div className="slot-meta">場所: {occ.location}</div>}
                                {occ.description && <div className="slot-meta">{occ.description}</div>}
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </main>
        </div>

        <div className="cal-side-col">
          <aside className="cal-detail-panel">
            <div className="detail-header">
              <h3>
                {selectedDateObj.getMonth() + 1}月{selectedDateObj.getDate()}日({WEEKDAYS[selectedDateObj.getDay()]}) の予定
              </h3>
              <button type="button" className="small-btn" onClick={() => openCreateModal(selectedDateKey)}>
                + 追加
              </button>
            </div>

            {selectedDayOccurrences.length === 0 ? (
              <p className="empty-msg">予定はありません</p>
            ) : (
              <ul className="detail-list">
                {selectedDayOccurrences.map((occ) => {
                  const style = getCategoryStyle(occ.color)
                  return (
                    <li
                      key={occ.instanceId}
                      className="detail-item"
                      style={{ background: style.bg, color: style.text, borderColor: style.border }}
                    >
                      <div className="detail-item-main" onClick={(e) => openEditModal(occ, e)}>
                        <span className="detail-time">
                          {formatTime(occ.occStart)} 〜 {formatTime(occ.occEnd)}
                          {occ.repeat && occ.repeat !== 'none' && '（繰り返し）'}
                        </span>
                        <strong className="detail-title">{occ.title}</strong>
                        {occ.location && <div className="detail-meta">場所: {occ.location}</div>}
                        {occ.description && <p className="detail-memo">{occ.description}</p>}
                      </div>
                      <div className="detail-actions">
                        <button type="button" onClick={(e) => openEditModal(occ, e)}>編集</button>
                        <button type="button" className="del-btn" onClick={(e) => requestDelete(occ, e)}>削除</button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}

            <div className="empty-deco-row">
              <img src={esaImg} alt="" className="empty-deco-img" />
              <img src={honeImg} alt="" className="empty-deco-img" />
              <img src={boruImg} alt="" className="empty-deco-img boru-img" />
              <img src={teImg} alt="" className="empty-deco-img" />
            </div>
          </aside>

          <div className="side-pome-area">
            <div className="pome-speech-bubble">今日もいい日になあれ！</div>
            <div className="side-pome-row">
              <img src={pomenoriImg} alt="" className="side-pome-img" />
              <img src={kuriimuImg} alt="" className="side-pome-img" />
            </div>
          </div>
        </div>
      </div>

      {isModalOpen && (
        <div className="modal-backdrop" onClick={() => setIsModalOpen(false)}>
          <form className="event-modal" onClick={(e) => e.stopPropagation()} onSubmit={handleSave}>
            <h2>{editingEvent ? 'イベントを編集' : '新しいイベント'}</h2>
            {formError && <p className="form-error">{formError}</p>}
            <label>
              タイトル（必須・50文字以内）
              <input
                type="text"
                required
                maxLength={50}
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder="例：歯医者、勉強会"
              />
            </label>
            <div className="form-row-2">
              <label>
                開始日時
                <input
                  type="datetime-local"
                  required
                  value={formStart}
                  onChange={(e) => setFormStart(e.target.value)}
                />
              </label>
              <label>
                終了日時
                <input
                  type="datetime-local"
                  required
                  value={formEnd}
                  onChange={(e) => setFormEnd(e.target.value)}
                />
              </label>
            </div>
            <label>
              場所（任意・30文字以内）
              <input
                type="text"
                maxLength={30}
                value={formLocation}
                onChange={(e) => setFormLocation(e.target.value)}
                placeholder="例：オンライン、カフェ"
              />
            </label>
            <label>
              詳細（任意・200文字以内）
              <textarea
                rows={3}
                maxLength={200}
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                placeholder="持ち物やメモなど"
              />
            </label>
            <div className="form-row-2">
              <label>
                カテゴリ色（5色）
                <div className="color-picker-row">
                  {CATEGORY_COLORS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className={`color-dot ${formColor === c.id ? 'selected' : ''}`}
                      style={{ background: c.bg, borderColor: formColor === c.id ? '#d96b93' : c.border }}
                      title={c.label}
                      onClick={() => setFormColor(c.id)}
                    />
                  ))}
                </div>
              </label>
              <label>
                繰り返し
                <select value={formRepeat} onChange={(e) => setFormRepeat(e.target.value)}>
                  {REPEAT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </label>
            </div>

            {formRepeat === 'monthly' && (
              <label>
                毎月何日に繰り返す？
                <select
                  value={formRepeatMonthDay}
                  onChange={(e) => setFormRepeatMonthDay(Number(e.target.value))}
                >
                  {Array.from({ length: 31 }, (_, i) => i + 1).map((dayNum) => (
                    <option key={dayNum} value={dayNum}>
                      毎月 {dayNum} 日
                    </option>
                  ))}
                </select>
              </label>
            )}

            {formRepeat === 'weekly' && (
              <label>
                毎週どの曜日に繰り返す？
                <div className="color-picker-row">
                  {WEEKDAYS.map((w, idx) => {
                    const active = formRepeatWeekdays.includes(idx)
                    return (
                      <button
                        key={w}
                        type="button"
                        className={`color-dot ${active ? 'selected' : ''}`}
                        style={{
                          background: active ? '#ff8fb3' : '#fff0f5',
                          color: active ? '#ffffff' : '#6b4d58',
                          borderColor: active ? '#d95d8c' : '#f4d0de',
                          fontSize: '0.78rem',
                          fontWeight: 'bold',
                        }}
                        onClick={() => toggleWeekday(idx)}
                      >
                        {w}
                      </button>
                    )
                  })}
                </div>
              </label>
            )}

            {formRepeat !== 'none' && (
              <label>
                繰り返し終了日（任意）
                <input
                  type="date"
                  value={formRepeatUntil}
                  min={formStart ? formStart.slice(0, 10) : undefined}
                  onChange={(e) => setFormRepeatUntil(e.target.value)}
                />
              </label>
            )}

            <div className="modal-footer">
              {editingEvent && (
                <button
                  type="button"
                  className="delete-modal-btn"
                  onClick={() => requestDelete(editingEvent.occ)}
                >
                  削除
                </button>
              )}
              <button type="button" className="cancel-btn" onClick={() => setIsModalOpen(false)}>キャンセル</button>
              <button type="submit" className="save-btn">保存</button>
            </div>
          </form>
        </div>
      )}

      {deleteTarget && (
        <div className="modal-backdrop" onClick={() => setDeleteTarget(null)}>
          <div className="event-modal delete-confirm-modal" onClick={(e) => e.stopPropagation()}>
            <h2>イベントを削除</h2>
            <p className="confirm-text">「{deleteTarget.title}」を削除しますか？</p>
            {deleteTarget.repeat && deleteTarget.repeat !== 'none' ? (
              <div className="delete-choice-btns">
                <button type="button" className="delete-modal-btn" onClick={confirmDeleteSingle}>
                  このイベントのみ削除
                </button>
                <button type="button" className="delete-all-btn" onClick={confirmDeleteFollowing}>
                  以降すべて削除
                </button>
                <button type="button" className="cancel-btn" onClick={() => setDeleteTarget(null)}>
                  キャンセル
                </button>
              </div>
            ) : (
              <div className="modal-footer">
                <button type="button" className="cancel-btn" onClick={() => setDeleteTarget(null)}>キャンセル</button>
                <button type="button" className="delete-modal-btn" onClick={confirmDeleteSingle}>削除する</button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default App