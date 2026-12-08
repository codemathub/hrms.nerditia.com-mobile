import React, { useCallback, useEffect, useState } from 'react'
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import api from '../api/client'
import { useAuth } from '../context/AuthContext'
import { useAutoRefresh } from '../context/SyncContext'
import DatePickerModal from './DatePickerModal'
import { getLocalDateString } from '../utils/date'

export default function DailyAttendanceSummaryCard({ showEmployees = false, onNavigate = null }) {
  const { hasPermission } = useAuth()
  const canView = hasPermission('view_other_attendance')
  const todayStr = getLocalDateString()
  const [selectedDate, setSelectedDate] = useState(todayStr)
  const [showDatePicker, setShowDatePicker] = useState(false)
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(true)
  const [expanded, setExpanded] = useState(false)

  const load = useCallback(
    async (silent = false) => {
      if (!canView) return
      if (!silent) setLoading(true)
      try {
        const res = await api.get('/admin/attendance/daily-summary', {
          params: { date: selectedDate },
        })
        setSummary(res.data || null)
      } catch {
        // Ignore transient network errors
      } finally {
        if (!silent) setLoading(false)
      }
    },
    [canView, selectedDate]
  )

  useEffect(() => {
    load()
  }, [load])

  useAutoRefresh(
    ['attendance', 'leaves', 'missed_punch', 'holidays', 'users'],
    () => load(true),
    canView
  )

  if (!canView) return null

  const c = summary?.counts || {}
  const employees = summary?.employees || []
  const go = (screen, permKey) => {
    if (!onNavigate) return
    if (permKey && !hasPermission(permKey)) return
    onNavigate(screen)
  }

  const tiles = [
    { key: 'staff', label: 'Staff', val: c.total_staff ?? 0, bg: '#F1F5F9', color: '#0F172A', screen: 'UserManage', perm: 'manage_users' },
    { key: 'present', label: 'Present', val: c.present ?? 0, bg: '#ECFDF5', color: '#059669', screen: 'AdminAttendance', perm: 'view_other_attendance' },
    { key: 'absent', label: 'Absent', val: c.absent ?? 0, bg: '#FEF2F2', color: '#DC2626', screen: 'AdminAttendance', perm: 'view_other_attendance' },
    { key: 'leave', label: 'Leave/Half', val: (c.on_leave ?? 0) + (c.half_day ?? 0) + (c.short_leave ?? 0), bg: '#FFFBEB', color: '#D97706', screen: 'Leave', perm: 'manage_leaves' },
    { key: 'break', label: 'Break', val: c.on_break ?? 0, bg: '#EFF6FF', color: '#2563EB', screen: 'BreakQueue', perm: 'view_break_queue' },
    { key: 'missed', label: 'Missed OUT', val: c.missed_punch_out ?? 0, bg: '#FEF2F2', color: '#B91C1C', screen: 'MissedPunch', perm: 'manage_missed_punch' },
  ]

  const ydayMissed = c.yesterday_missed_out ?? 0
  const pendingFixes = c.pending_missed_fix_requests ?? 0

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.title} numberOfLines={1}>
          {summary?.is_today ? 'Today Summary' : `Summary (${selectedDate})`}
        </Text>
        <TouchableOpacity style={styles.dateBtn} onPress={() => setShowDatePicker(true)}>
          <Ionicons name="calendar-outline" size={12} color="#4F46E5" />
          <Text style={styles.dateBtnText}>{selectedDate}</Text>
        </TouchableOpacity>
      </View>

      {loading && !summary ? (
        <ActivityIndicator color="#4F46E5" style={{ marginVertical: 8 }} />
      ) : (
        <>
          <View style={styles.grid}>
            {tiles.map((t) => (
              <TouchableOpacity
                key={t.key}
                style={[styles.statBox, { backgroundColor: t.bg }]}
                onPress={() => go(t.screen, t.perm)}
                activeOpacity={0.75}
              >
                <Text style={[styles.statVal, { color: t.color }]}>{t.val}</Text>
                <Text style={styles.statLbl} numberOfLines={1}>{t.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {(ydayMissed > 0 || pendingFixes > 0) && (
            <TouchableOpacity
              style={styles.missedStrip}
              onPress={() => go('MissedPunch', 'manage_missed_punch')}
              activeOpacity={0.75}
            >
              <Ionicons name="alert-circle-outline" size={14} color="#B91C1C" />
              <Text style={styles.missedStripText} numberOfLines={1}>
                Yesterday Missed OUT: {ydayMissed} • Fix Requests: {pendingFixes}
              </Text>
              <Ionicons name="chevron-forward" size={14} color="#B91C1C" />
            </TouchableOpacity>
          )}

          {showEmployees && employees.length > 0 && (
            <>
              <TouchableOpacity
                style={styles.toggleBtn}
                onPress={() => setExpanded((e) => !e)}
              >
                <Text style={styles.toggleText}>
                  {expanded ? 'Hide List' : `View Staff (${employees.length})`}
                </Text>
                <Ionicons
                  name={expanded ? 'chevron-up' : 'chevron-down'}
                  size={14}
                  color="#4F46E5"
                />
              </TouchableOpacity>

              {expanded && (
                <View style={styles.list}>
                  {employees.map((emp) => (
                    <View key={emp.employee_id} style={styles.row}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.empName}>{emp.user_name}</Text>
                        <Text style={styles.empMeta}>
                          {emp.in_time ? `IN: ${emp.in_time}` : emp.status_label}
                          {emp.out_time ? ` • OUT: ${emp.out_time}` : ''}
                        </Text>
                      </View>
                      <Text
                        style={[
                          styles.statusTag,
                          emp.in_time
                            ? { color: '#059669' }
                            : emp.status_code === 'absent'
                              ? { color: '#DC2626' }
                              : { color: '#D97706' },
                        ]}
                      >
                        {emp.status_label}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            </>
          )}
        </>
      )}

      <DatePickerModal
        visible={showDatePicker}
        initialDate={selectedDate}
        maxDate={todayStr}
        onClose={() => setShowDatePicker(false)}
        onSelect={(d) => {
          setSelectedDate(d)
          setShowDatePicker(false)
        }}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 10,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  title: { fontSize: 13.5, fontWeight: '700', color: '#0F172A' },
  dateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  dateBtnText: { fontSize: 11, fontWeight: '700', color: '#4F46E5' },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 6,
  },
  statBox: {
    width: '32%',
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  statVal: { fontSize: 14, fontWeight: '800' },
  statLbl: { fontSize: 10, fontWeight: '600', color: '#64748B', marginTop: 1 },
  missedStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
    backgroundColor: '#FEF2F2',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  missedStripText: { flex: 1, fontSize: 11, fontWeight: '700', color: '#B91C1C' },
  toggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    marginTop: 8,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  toggleText: { fontSize: 11.5, fontWeight: '700', color: '#4F46E5' },
  list: { marginTop: 6, gap: 6 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#F8FAFC',
  },
  empName: { fontSize: 12, fontWeight: '700', color: '#1E293B' },
  empMeta: { fontSize: 10.5, color: '#64748B' },
  statusTag: { fontSize: 10.5, fontWeight: '700' },
})
