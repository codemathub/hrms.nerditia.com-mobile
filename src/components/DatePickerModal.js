import React, { useState, useEffect } from 'react'
import { View, Text, TouchableOpacity, Modal, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

const WEEK_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function formatIsoDateLocal(d) {
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

function parseIsoDate(isoStr) {
  if (!isoStr || !/^\d{4}-\d{2}-\d{2}$/.test(String(isoStr).trim())) {
    return null
  }
  const [y, m, d] = String(isoStr).trim().split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function DatePickerField({ value, placeholder = 'Tap to pick date', onPress, style }) {
  return (
    <TouchableOpacity
      style={[styles.fieldBtn, style]}
      onPress={onPress}
      activeOpacity={0.75}
    >
      <Ionicons name="calendar-outline" size={17} color="#4F46E5" style={{ marginRight: 8 }} />
      <Text style={[styles.fieldText, !value && styles.fieldPlaceholder]} numberOfLines={1}>
        {value || placeholder}
      </Text>
      <Ionicons name="chevron-down" size={16} color="#94A3B8" />
    </TouchableOpacity>
  )
}

export default function DatePickerModal({
  visible,
  value,
  title = 'Select Date',
  allowClear = false,
  minDate = null,
  disabledWeekdays = [],
  disabledDates = [],
  onSelect,
  onClear,
  onClose,
}) {
  const todayStr = formatIsoDateLocal(new Date())
  const initialDate = parseIsoDate(value) || new Date()

  const [viewYear, setViewYear] = useState(initialDate.getFullYear())
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth())

  useEffect(() => {
    if (visible) {
      const target = parseIsoDate(value) || new Date()
      setViewYear(target.getFullYear())
      setViewMonth(target.getMonth())
    }
  }, [visible, value])

  const stepMonth = (offset) => {
    const d = new Date(viewYear, viewMonth + offset, 1)
    setViewYear(d.getFullYear())
    setViewMonth(d.getMonth())
  }

  const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay()
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate()

  // Build 42 cells (6 rows x 7 cols) for stable grid layout
  const cells = []
  for (let i = 0; i < firstDayOfWeek; i++) {
    cells.push(null)
  }
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push(day)
  }
  while (cells.length % 7 !== 0) {
    cells.push(null)
  }

  const isOffDate = (dateObj, dateStr) => {
    const pyWeekday = (dateObj.getDay() + 6) % 7 // 0=Mon .. 5=Sat, 6=Sun
    const isWeekdayOff = Array.isArray(disabledWeekdays) && disabledWeekdays.includes(pyWeekday)
    const isHolidayOff = Array.isArray(disabledDates) && disabledDates.includes(dateStr)
    return isWeekdayOff || isHolidayOff
  }

  const todayObj = new Date()
  const isTodayDisabled = Boolean(minDate && todayStr < minDate) || isOffDate(todayObj, todayStr)

  const handleDayPress = (day) => {
    const pickedObj = new Date(viewYear, viewMonth, day)
    const selectedStr = formatIsoDateLocal(pickedObj)
    if (minDate && selectedStr < minDate) return
    if (isOffDate(pickedObj, selectedStr)) return
    onSelect?.(selectedStr)
    onClose?.()
  }

  return (
    <Modal visible={Boolean(visible)} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          {/* Header */}
          <View style={styles.header}>
            <Text style={styles.title}>{title}</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeIconBtn}>
              <Ionicons name="close" size={22} color="#64748B" />
            </TouchableOpacity>
          </View>

          {/* Month & Year Navigator */}
          <View style={styles.monthNav}>
            <TouchableOpacity style={styles.navArrowBtn} onPress={() => stepMonth(-1)}>
              <Ionicons name="chevron-back" size={18} color="#4F46E5" />
            </TouchableOpacity>
            <Text style={styles.monthLabel}>
              {MONTH_NAMES[viewMonth]} {viewYear}
            </Text>
            <TouchableOpacity style={styles.navArrowBtn} onPress={() => stepMonth(1)}>
              <Ionicons name="chevron-forward" size={18} color="#4F46E5" />
            </TouchableOpacity>
          </View>

          {/* Weekday Headers */}
          <View style={styles.weekRow}>
            {WEEK_DAYS.map((wd) => (
              <Text key={wd} style={styles.weekDayText}>
                {wd}
              </Text>
            ))}
          </View>

          {/* Calendar Grid */}
          <View style={styles.grid}>
            {cells.map((day, idx) => {
              if (!day) {
                return <View key={`empty-${idx}`} style={styles.dayCell} />
              }
              const cellObj = new Date(viewYear, viewMonth, day)
              const cellStr = formatIsoDateLocal(cellObj)
              const isSelected = value === cellStr
              const isToday = todayStr === cellStr
              const isOff = isOffDate(cellObj, cellStr)
              const isDisabled = Boolean(minDate && cellStr < minDate) || isOff

              return (
                <TouchableOpacity
                  key={cellStr}
                  style={[
                    styles.dayCell,
                    isToday && !isSelected && styles.dayCellToday,
                    isOff && !isSelected && styles.dayCellOff,
                    isSelected && styles.dayCellSelected,
                    isDisabled && styles.dayCellDisabled,
                  ]}
                  onPress={() => handleDayPress(day)}
                  disabled={isDisabled}
                  activeOpacity={0.75}
                >
                  <Text
                    style={[
                      styles.dayText,
                      isToday && !isSelected && styles.dayTextToday,
                      isOff && !isSelected && styles.dayTextOff,
                      isSelected && styles.dayTextSelected,
                    ]}
                  >
                    {day}
                  </Text>
                  {isOff && !isSelected && <Text style={styles.offMiniTag}>OFF</Text>}
                </TouchableOpacity>
              )
            })}
          </View>

          {/* Footer Quick Actions */}
          <View style={styles.footer}>
            <TouchableOpacity
              style={[styles.todayBtn, isTodayDisabled && { opacity: 0.45 }]}
              disabled={isTodayDisabled}
              onPress={() => {
                if (isTodayDisabled) return
                onSelect?.(todayStr)
                onClose?.()
              }}
            >
              <Ionicons name="today-outline" size={14} color="#4F46E5" />
              <Text style={styles.todayBtnText}>Today</Text>
            </TouchableOpacity>

            <View style={{ flexDirection: 'row', gap: 8 }}>
              {allowClear && (
                <TouchableOpacity
                  style={styles.clearBtn}
                  onPress={() => {
                    onClear?.()
                    onClose?.()
                  }}
                >
                  <Text style={styles.clearBtnText}>All Dates</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity style={styles.cancelBtn} onPress={onClose}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  fieldBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 44,
    marginBottom: 4,
  },
  fieldText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
  },
  fieldPlaceholder: {
    color: '#94A3B8',
    fontWeight: '500',
  },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.58)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 14,
    elevation: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  closeIconBtn: {
    padding: 2,
  },
  monthNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 6,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  navArrowBtn: {
    width: 34,
    height: 34,
    borderRadius: 9,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthLabel: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#0F172A',
  },
  weekRow: {
    flexDirection: 'row',
    marginBottom: 6,
  },
  weekDayText: {
    width: '14.2857%',
    textAlign: 'center',
    fontSize: 11.5,
    fontWeight: '700',
    color: '#94A3B8',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCell: {
    width: '14.2857%',
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    marginVertical: 1,
  },
  dayCellToday: {
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  dayCellSelected: {
    backgroundColor: '#4F46E5',
  },
  dayCellDisabled: {
    opacity: 0.3,
  },
  dayCellOff: {
    backgroundColor: '#F1F5F9',
    opacity: 0.65,
  },
  dayText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#0F172A',
  },
  dayTextToday: {
    color: '#4F46E5',
    fontWeight: '800',
  },
  dayTextOff: {
    color: '#94A3B8',
    fontSize: 12,
    textDecorationLine: 'line-through',
  },
  offMiniTag: {
    fontSize: 8,
    fontWeight: '800',
    color: '#94A3B8',
    marginTop: -1,
  },
  dayTextSelected: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  todayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#EEF2FF',
  },
  todayBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#4F46E5',
  },
  clearBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#FFF7ED',
    borderWidth: 1,
    borderColor: '#FED7AA',
  },
  clearBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#C2410C',
  },
  cancelBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
  },
  cancelBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#64748B',
  },
})
