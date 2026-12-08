import React, { useEffect, useMemo, useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Modal,
  Alert,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import api from '../api/client'
import { KeyboardModalOverlay } from '../components/KeyboardModalOverlay'
import { useAutoRefresh } from '../context/SyncContext'

function currentMonthStr() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function shiftMonth(monthStr, delta) {
  const [y, m] = monthStr.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

const SORT_OPTIONS = [
  { id: 'least_leaves', label: 'Fewest Leaves' },
  { id: 'avg_break_minutes', label: 'Lowest Breaks' },
  { id: 'zero_break_days', label: 'Zero-Break Days' },
  { id: 'late_days', label: 'Most Punctual' },
  { id: 'present_days', label: 'Most Present' },
  { id: 'eod_rate_pct', label: 'EOD Rate' },
  { id: 'task_rate_pct', label: 'Tasks Done' },
]

export default function PerformanceScreen({ onBack }) {
  const [month, setMonth] = useState(currentMonthStr())
  const [search, setSearch] = useState('')
  const [sortBy, setSortBy] = useState('least_leaves')
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)

  const [detail, setDetail] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [showTopDropdown, setShowTopDropdown] = useState(false)

  const todayNow = new Date()
  const todayMonthStr = `${todayNow.getFullYear()}-${String(todayNow.getMonth() + 1).padStart(2, '0')}`
  const isHighlightsUnlocked = month < todayMonthStr || (month === todayMonthStr && todayNow.getDate() >= 15)

  const load = async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const res = await api.get('/performance/summary', { params: { month } })
      setData(res.data)
    } catch (err) {
      if (!silent) Alert.alert('Access / Load Error', err.response?.data?.detail || 'Could not load performance data.')
    } finally {
      if (!silent) setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [month])

  useAutoRefresh(['attendance', 'leaves', 'eod', 'tasks', 'missed_punch'], () => load(true))

  const openEmployeeDetail = async (row) => {
    setDetail({ ...row, days: [] })
    setDetailLoading(true)
    try {
      const res = await api.get(`/performance/employee/${encodeURIComponent(row.employee_id)}`, {
        params: { month },
      })
      setDetail(res.data || row)
    } catch {
      setDetail(null)
      Alert.alert('Error', 'Could not load employee daily breakdown.')
    } finally {
      setDetailLoading(false)
    }
  }

  const list = useMemo(() => {
    const items = data?.items || []
    const q = search.trim().toLowerCase()
    const filtered = items.filter((r) =>
      !q
        ? true
        : `${r.user_name} ${r.employee_id} ${r.department_name || ''}`.toLowerCase().includes(q)
    )
    return [...filtered].sort((a, b) => {
      if (sortBy === 'least_leaves') {
        const av = a.absent_days + a.full_leave_days + a.half_day_count * 0.5 + a.short_leave_count * 0.25
        const bv = b.absent_days + b.full_leave_days + b.half_day_count * 0.5 + b.short_leave_count * 0.25
        return av !== bv ? av - bv : b.present_days - a.present_days
      }
      if (sortBy === 'avg_break_minutes') return a.avg_break_minutes - b.avg_break_minutes
      if (sortBy === 'zero_break_days') return b.zero_break_days - a.zero_break_days
      if (sortBy === 'late_days') return a.late_days !== b.late_days ? a.late_days - b.late_days : b.on_time_days - a.on_time_days
      if (sortBy === 'present_days') return b.present_days - a.present_days
      if (sortBy === 'eod_rate_pct') return b.eod_rate_pct - a.eod_rate_pct
      if (sortBy === 'task_rate_pct') return b.task_rate_pct - a.task_rate_pct
      return 0
    })
  }, [data, search, sortBy])

  const zeroLeaves = data?.highlights?.zero_leave_employees || []
  const lowBreaks = data?.highlights?.lowest_break_employees || []

  return (
    <View style={styles.container}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={onBack} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={24} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.topBarTitle}>Performance Check</Text>
        <View style={{ width: 40 }} />
      </View>

      <View style={styles.monthBar}>
        <TouchableOpacity onPress={() => setMonth((m) => shiftMonth(m, -1))} style={styles.monthArrow}>
          <Ionicons name="chevron-back" size={20} color="#4F46E5" />
        </TouchableOpacity>
        <Text style={styles.monthText}>{month}</Text>
        <TouchableOpacity onPress={() => setMonth((m) => shiftMonth(m, 1))} style={styles.monthArrow}>
          <Ionicons name="chevron-forward" size={20} color="#4F46E5" />
        </TouchableOpacity>
      </View>

      <View style={{ paddingHorizontal: 14, paddingTop: 10 }}>
        <TextInput
          style={styles.searchInput}
          placeholder="Search employee name or ID..."
          placeholderTextColor="#94A3B8"
          value={search}
          onChangeText={setSearch}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 8 }}>
          {SORT_OPTIONS.map((s) => {
            const active = sortBy === s.id
            return (
              <TouchableOpacity
                key={s.id}
                onPress={() => setSortBy(s.id)}
                style={[styles.sortPill, active && styles.sortPillActive]}
              >
                <Text style={[styles.sortText, active && styles.sortTextActive]}>{s.label}</Text>
              </TouchableOpacity>
            )
          })}
        </ScrollView>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#4F46E5" />
          <Text style={{ marginTop: 10, color: '#64748B' }}>Loading performance metrics...</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          {/* Highlights Strip (unlocks after 15 days of the month) */}
          {isHighlightsUnlocked ? (
            <View style={styles.highlightBox}>
              <TouchableOpacity
                style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
                onPress={() => setShowTopDropdown((v) => !v)}
                activeOpacity={0.8}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.highlightTitle}>
                    Top Performance &amp; Zero-Leave Staff ({zeroLeaves.length})
                  </Text>
                  <Text style={styles.highlightSub}>
                    {showTopDropdown ? 'Tap to hide list' : 'Tap to view all top employees'}
                  </Text>
                </View>
                <Ionicons name={showTopDropdown ? 'chevron-up' : 'chevron-down'} size={18} color="#4F46E5" />
              </TouchableOpacity>

              {showTopDropdown && (
                <View style={{ marginTop: 10, borderTopWidth: 1, borderTopColor: '#C7D2FE', paddingTop: 8, gap: 6 }}>
                  {zeroLeaves.length === 0 ? (
                    <Text style={styles.highlightSub}>No staff with zero leaves this month.</Text>
                  ) : (
                    zeroLeaves.map((x) => (
                      <TouchableOpacity
                        key={x.employee_id}
                        style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 }}
                        onPress={() => openEmployeeDetail(x)}
                      >
                        <Text style={{ fontSize: 12.5, fontWeight: '700', color: '#1E1B4B' }}>
                          {x.user_name}
                        </Text>
                        <Text style={{ fontSize: 12, color: '#4338CA', fontWeight: '600' }}>
                          {x.present_days} days • {x.avg_break_minutes}m brk
                        </Text>
                      </TouchableOpacity>
                    ))
                  )}
                </View>
              )}
            </View>
          ) : (
            <View style={styles.highlightBox}>
              <Text style={styles.highlightSub}>
                Monthly zero-leave &amp; top performance highlights unlock after day 15 of the month.
              </Text>
            </View>
          )}

          {list.map((r) => (
            <TouchableOpacity
              key={r.employee_id}
              style={styles.empCard}
              onPress={() => openEmployeeDetail(r)}
              activeOpacity={0.85}
            >
              <View style={styles.empHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.empName}>{r.user_name}</Text>
                  <Text style={styles.empSub}>
                    {r.employee_id}{r.department_name ? ` • ${r.department_name}` : ''}
                  </Text>
                </View>
                <View style={styles.presentBadge}>
                  <Text style={styles.presentBadgeText}>
                    {r.present_days} days present
                  </Text>
                </View>
              </View>

              <View style={styles.vList}>
                <View style={styles.vRow}>
                  <Text style={styles.vLabel}>Leaves &amp; Absent</Text>
                  <Text style={[styles.vVal, (r.absent_days > 0 || r.full_leave_days > 0) && { color: '#DC2626' }]}>
                    {r.full_leave_days} Full • {r.half_day_count} Half • {r.short_leave_count} Short • {r.absent_days} Absent
                  </Text>
                </View>
                <View style={styles.vRow}>
                  <Text style={styles.vLabel}>Punctuality</Text>
                  <Text style={styles.vVal}>
                    {r.on_time_days} On Time • {r.late_days} Late
                  </Text>
                </View>
                <View style={styles.vRow}>
                  <Text style={styles.vLabel}>Breaks</Text>
                  <Text style={styles.vVal}>
                    {r.avg_break_minutes}m avg/day ({r.zero_break_days} zero-break)
                  </Text>
                </View>
                <View style={styles.vRow}>
                  <Text style={styles.vLabel}>Hours Worked</Text>
                  <Text style={styles.vVal}>{r.worked_hours}h (excl. break)</Text>
                </View>
                <View style={styles.vRow}>
                  <Text style={styles.vLabel}>EOD &amp; Tasks</Text>
                  <Text style={styles.vVal}>
                    EOD {r.eod_submitted_days}/{r.punched_days} • Tasks {r.tasks_completed}/{r.tasks_total}
                  </Text>
                </View>
                {(r.missed_punch_hits || 0) > 0 && (
                  <View style={styles.vRow}>
                    <Text style={styles.vLabel}>Missed Punch-Out</Text>
                    <Text style={[styles.vVal, { color: '#DC2626' }]}>
                      {r.missed_punch_hits} hit(s) • {r.missed_punch_warnings} warn
                      {r.missed_punch_penalties > 0 ? ` (-${r.missed_punch_penalty_hours}h)` : ''}
                    </Text>
                  </View>
                )}
              </View>
              <View style={styles.cardTapHint}>
                <Text style={styles.cardTapHintText}>Tap to view daily log</Text>
                <Ionicons name="chevron-forward" size={14} color="#4F46E5" />
              </View>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      {/* Daily Breakdown Modal */}
      <Modal visible={Boolean(detail)} animationType="slide" transparent onRequestClose={() => setDetail(null)}>
        <KeyboardModalOverlay style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>{detail?.user_name}</Text>
                <Text style={{ fontSize: 12, color: '#64748B', marginTop: 2 }}>
                  {detail?.employee_id} • {month}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setDetail(null)}>
                <Ionicons name="close" size={24} color="#64748B" />
              </TouchableOpacity>
            </View>
            {detailLoading ? (
              <View style={{ padding: 30, alignItems: 'center' }}>
                <ActivityIndicator size="large" color="#4F46E5" />
                <Text style={{ marginTop: 8, color: '#64748B', fontSize: 12.5 }}>Loading daily breakdown...</Text>
              </View>
            ) : (
              <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 28 }} keyboardShouldPersistTaps="handled">
                {detail && (
                  <View style={styles.detailSummaryBox}>
                    <View style={styles.vRow}>
                      <Text style={styles.vLabel}>Present / Working</Text>
                      <Text style={styles.vVal}>{detail.present_days ?? 0} / {detail.working_days ?? 0} days</Text>
                    </View>
                    <View style={styles.vRow}>
                      <Text style={styles.vLabel}>Worked / Productive</Text>
                      <Text style={styles.vVal}>{detail.worked_hours ?? 0}h / {detail.productive_hours ?? 0}h</Text>
                    </View>
                    <View style={styles.vRow}>
                      <Text style={styles.vLabel}>On Time / Late</Text>
                      <Text style={styles.vVal}>{detail.on_time_days ?? 0} On Time • {detail.late_days ?? 0} Late</Text>
                    </View>
                    <View style={styles.vRow}>
                      <Text style={styles.vLabel}>Avg Break</Text>
                      <Text style={styles.vVal}>{detail.avg_break_minutes ?? 0}m/day ({detail.zero_break_days ?? 0} zero)</Text>
                    </View>
                    <View style={styles.vRow}>
                      <Text style={styles.vLabel}>EOD / Tasks</Text>
                      <Text style={styles.vVal}>
                        {detail.eod_submitted_days ?? 0}/{detail.punched_days ?? 0} EOD • {detail.tasks_completed ?? 0}/{detail.tasks_total ?? 0} Tasks
                      </Text>
                    </View>
                  </View>
                )}

                {([...(detail?.days || [])].reverse()).map((d) => (
                  <View key={d.date} style={styles.dayCard}>
                    <View style={styles.dayCardTop}>
                      <Text style={{ fontWeight: '800', color: '#0F172A', fontSize: 13 }}>
                        {d.date} ({d.day_name})
                      </Text>
                      <View style={styles.dayStatusBadge}>
                        <Text style={{ fontWeight: '700', color: '#4F46E5', fontSize: 11.5 }}>
                          {d.status_label}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.vList}>
                      <View style={styles.vRow}>
                        <Text style={styles.vLabel}>Punch IN / OUT</Text>
                        <Text style={styles.vVal}>{d.in_time || '--:--'} → {d.out_time || '--:--'}</Text>
                      </View>
                      <View style={styles.vRow}>
                        <Text style={styles.vLabel}>Break Time</Text>
                        <Text style={styles.vVal}>{d.breaks_minutes ?? 0}m</Text>
                      </View>
                      <View style={styles.vRow}>
                        <Text style={styles.vLabel}>Hours Worked</Text>
                        <Text style={styles.vVal}>{d.worked_hours ?? 0}h</Text>
                      </View>
                      <View style={styles.vRow}>
                        <Text style={styles.vLabel}>EOD Report</Text>
                        <Text style={[styles.vVal, { color: d.eod_submitted ? '#059669' : '#64748B' }]}>
                          {d.eod_submitted ? 'Submitted' : 'Not Submitted'}
                        </Text>
                      </View>
                    </View>
                    {(d.missed_punch_hit || d.missed_punch_warning) && (
                      <Text style={{ fontSize: 11.5, color: '#DC2626', fontWeight: '700', marginTop: 6 }}>
                        Missed Punch-Out{d.missed_punch_warning_no > 0 ? ` #${d.missed_punch_warning_no}` : ''}{d.missed_punch_penalty_hours > 0 ? ` (-${d.missed_punch_penalty_hours}h)` : ''}
                      </Text>
                    )}
                  </View>
                ))}
              </ScrollView>
            )}
          </View>
        </KeyboardModalOverlay>
      </Modal>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 50,
    paddingBottom: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  backBtn: { padding: 6 },
  topBarTitle: { fontSize: 17, fontWeight: '800', color: '#0F172A' },
  monthBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    gap: 20,
  },
  monthArrow: { padding: 6, backgroundColor: '#EEF2FF', borderRadius: 8 },
  monthText: { fontSize: 15, fontWeight: '800', color: '#0F172A' },
  searchInput: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13.5,
  },
  sortPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: '#E2E8F0',
  },
  sortPillActive: { backgroundColor: '#4F46E5' },
  sortText: { fontSize: 12, fontWeight: '700', color: '#334155' },
  sortTextActive: { color: '#FFFFFF' },
  scrollContent: { padding: 14, paddingBottom: 36 },
  highlightBox: {
    backgroundColor: '#EEF2FF',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  highlightTitle: { fontSize: 12.5, fontWeight: '800', color: '#3730A3' },
  highlightSub: { fontSize: 11.5, color: '#4338CA', marginTop: 3 },
  empCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  empHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  empName: { fontSize: 14.5, fontWeight: '800', color: '#0F172A' },
  empSub: { fontSize: 11.5, color: '#64748B', marginTop: 1 },
  presentBadge: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  presentBadgeText: { fontSize: 11.5, fontWeight: '800', color: '#047857' },
  vList: { gap: 6 },
  vRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    gap: 8,
  },
  vLabel: { fontSize: 12, fontWeight: '600', color: '#64748B' },
  vVal: { fontSize: 12.5, fontWeight: '700', color: '#0F172A', textAlign: 'right', flexShrink: 1 },
  cardTapHint: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    marginTop: 8,
  },
  cardTapHintText: { fontSize: 12, fontWeight: '700', color: '#4F46E5' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.55)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '88%',
    width: '100%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  modalTitle: { fontSize: 16, fontWeight: '800', color: '#0F172A' },
  detailSummaryBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 4,
  },
  dayCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  dayCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  dayStatusBadge: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
})
