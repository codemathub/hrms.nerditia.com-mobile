import React, { useEffect, useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Modal,
  TextInput,
  RefreshControl,
  ScrollView,
  Switch,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import api from '../api/client'
import { KeyboardModalOverlay } from '../components/KeyboardModalOverlay'
import { useAuth } from '../context/AuthContext'
import { useAutoRefresh } from '../context/SyncContext'
import { TimePickerField } from '../components/TimePickerModal'
import { getLocalMonthString } from '../utils/date'

export default function MissedPunchScreen({ onBack, initialParams }) {
  const { isAdmin, isHR } = useAuth()
  const isQueueMode = isAdmin || isHR
  const highlightLogId = initialParams?.logId ? Number(initialParams.logId) : 0

  const [currentDate, setCurrentDate] = useState(() => new Date())
  const monthString = getLocalMonthString(currentDate)

  const [employees, setEmployees] = useState([])
  const [selectedEmpId, setSelectedEmpId] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [includeToday, setIncludeToday] = useState(false)
  const [data, setData] = useState({ items: [], max_free_monthly: 3, penalty_hours: 4.0 })
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  // HR Send Warning Modal
  const [warnTarget, setWarnTarget] = useState(null)
  const [warnNote, setWarnNote] = useState('')
  const [sendingWarn, setSendingWarn] = useState(false)

  // Employee Fix Modal
  const [fixTarget, setFixTarget] = useState(null)
  const [fixOutTime, setFixOutTime] = useState('18:30')
  const [fixReason, setFixReason] = useState('')
  const [submittingFix, setSubmittingFix] = useState(false)

  useEffect(() => {
    if (isQueueMode) {
      api.get('/users?status=1').then((res) => {
        setEmployees((res.data || []).filter((u) => u.user_type !== 1))
      }).catch(() => {})
    }
  }, [isQueueMode])

  useEffect(() => {
    fetchRows()
  }, [monthString, selectedEmpId, includeToday, isQueueMode])

  const changeMonth = (offset) => {
    setCurrentDate((prev) => {
      const d = new Date(prev)
      d.setMonth(d.getMonth() + offset)
      return d
    })
  }

  const fetchRows = async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      if (isQueueMode) {
        const params = { month: monthString, include_today: includeToday }
        if (selectedEmpId) params.employee_id = selectedEmpId
        const res = await api.get('/missed-punch/queue', { params })
        setData(res.data || { items: [], max_free_monthly: 3, penalty_hours: 4.0, default_check_out_time: '18:30' })
      } else {
        const res = await api.get('/missed-punch/my', { params: { month: monthString } })
        setData(res.data || { items: [], max_free_monthly: 3, warnings_count: 0, approved_fixes_count: 0, remaining_fixes: 3, default_check_out_time: '18:30' })
        if (res.data?.default_check_out_time) {
          setFixOutTime((prev) => prev || res.data.default_check_out_time)
        }
      }
    } catch (err) {
      console.warn('Missed punch fetch error:', err.message)
    } finally {
      if (!silent) setLoading(false)
      setRefreshing(false)
    }
  }

  useAutoRefresh(['missed_punch', 'attendance'], () => fetchRows(true))

  const handleSendWarning = async () => {
    if (!warnTarget) return
    setSendingWarn(true)
    try {
      const res = await api.post(`/missed-punch/${warnTarget.attendance_id}/warn`, {
        note: warnNote.trim() || null,
      })
      Alert.alert('Warning Sent', res.data?.message || 'Alert sent to employee.')
      setWarnTarget(null)
      setWarnNote('')
      fetchRows()
    } catch (err) {
      Alert.alert('Error', err.response?.data?.detail || 'Failed to send warning.')
    } finally {
      setSendingWarn(false)
    }
  }

  const handleReviewFix = (row, action) => {
    const label = action === 'approve' ? 'Approve Fix' : 'Reject Fix'
    Alert.alert(label, `${label} for ${row.user_name} on ${row.att_date}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Confirm',
        onPress: async () => {
          try {
            const res = await api.post(`/missed-punch/requests/${row.log_id}/review`, { action })
            Alert.alert('Updated', res.data?.message || 'Updated.')
            fetchRows()
          } catch (err) {
            Alert.alert('Notice', err.response?.data?.detail || 'Action failed.')
            fetchRows()
          }
        },
      },
    ])
  }

  const toHHMM = (iso) => {
    const fallback = data?.default_check_out_time || '18:30'
    if (!iso) return fallback
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return fallback
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  }

  const handleSubmitFix = async () => {
    if (!fixTarget) return
    if (!/^\d{2}:\d{2}$/.test(fixOutTime.trim())) {
      Alert.alert('Invalid Time', 'Enter OUT time in HH:MM format (e.g. 18:30).')
      return
    }
    if (!fixReason.trim()) {
      Alert.alert('Required', 'Please enter a valid reason.')
      return
    }
    const isEdit = fixTarget.request_status === 'pending'
    setSubmittingFix(true)
    try {
      if (isEdit) {
        await api.put(`/missed-punch/${fixTarget.attendance_id}/request-fix`, {
          out_time: fixOutTime.trim(),
          reason: fixReason.trim(),
        })
        Alert.alert('Updated', 'Punch-Out fix request updated!')
      } else {
        await api.post(`/missed-punch/${fixTarget.attendance_id}/request-fix`, {
          out_time: fixOutTime.trim(),
          reason: fixReason.trim(),
        })
        Alert.alert('Submitted', 'Punch-Out fix request sent to HR!')
      }
      setFixTarget(null)
      setFixReason('')
      fetchRows()
    } catch (err) {
      Alert.alert('Notice', err.response?.data?.detail || 'Could not submit request.')
      fetchRows()
    } finally {
      setSubmittingFix(false)
    }
  }

  const fmtTime = (iso) => {
    if (!iso) return '--:--'
    try {
      return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
    } catch {
      return iso
    }
  }

  const items = (data.items || []).filter((r) => {
    if (statusFilter === 'pending_fix') return r.request_status === 'pending'
    if (statusFilter === 'unwarned') return (r.warning_count_in_month || 0) === 0 && !r.penalty_applied
    if (statusFilter === 'warned') return (r.warning_count_in_month || 0) > 0 && !r.penalty_applied
    if (statusFilter === 'penalized') return r.penalty_applied
    return true
  })

  const renderCard = ({ item }) => {
    const isHighlighted = Boolean(highlightLogId && item.log_id === highlightLogId)
    return (
      <View style={[styles.card, isHighlighted && { borderColor: '#4F46E5', borderWidth: 2, backgroundColor: '#EEF2FF' }]}>
      <View style={styles.cardTop}>
        <View style={{ flex: 1 }}>
          {isQueueMode && <Text style={styles.empName}>{item.user_name} ({item.employee_id})</Text>}
          <Text style={styles.dateText}>
            {item.att_date} • IN: {fmtTime(item.in_time)} {item.out_time ? `→ OUT: ${fmtTime(item.out_time)}` : '→ Missing OUT'}
          </Text>
        </View>
        {item.penalty_applied ? (
          <View style={[styles.badge, { backgroundColor: '#DC2626' }]}>
            <Text style={[styles.badgeText, { color: '#FFFFFF' }]}>-{item.penalty_hours}h</Text>
          </View>
        ) : item.warning_count_in_month > 0 ? (
          <View style={[styles.badge, { backgroundColor: '#FEF3C7' }]}>
            <Text style={[styles.badgeText, { color: '#B45309' }]}>
              Warn {item.warning_count_in_month}/{item.max_free_monthly}
            </Text>
          </View>
        ) : (
          <View style={[styles.badge, { backgroundColor: '#F1F5F9' }]}>
            <Text style={[styles.badgeText, { color: '#64748B' }]}>Unwarned</Text>
          </View>
        )}
      </View>

      <View style={styles.countRow}>
        <Text style={styles.countText}>
          Warnings: {item.monthly_warnings_count}/{item.max_free_monthly}  •  Fixes Allowed: {item.monthly_approved_fixes}/{item.max_free_monthly}
        </Text>
      </View>

      {item.request_status !== 'none' && (
        <View style={styles.reqBox}>
          <Text style={styles.reqTitle}>
            Fix Request ({item.request_status.toUpperCase()}): OUT {fmtTime(item.requested_out_time)}
          </Text>
          <Text style={styles.reqReason}>{item.request_reason}</Text>
        </View>
      )}

      <View style={styles.actionRow}>
        {isQueueMode ? (
          <>
            {!item.out_time && !item.penalty_applied && (item.warning_count_in_month || 0) === 0 && !item.warning_sent_at ? (
              <TouchableOpacity
                style={[styles.btn, { backgroundColor: '#F59E0B' }]}
                onPress={() => {
                  setWarnTarget(item)
                  setWarnNote('')
                }}
              >
                <Text style={styles.btnText}>Send Warning</Text>
              </TouchableOpacity>
            ) : ((item.warning_count_in_month || 0) > 0 || item.warning_sent_at) && !item.penalty_applied ? (
              <View style={[styles.btn, { backgroundColor: '#E2E8F0' }]}>
                <Text style={[styles.btnText, { color: '#475569' }]}>Warning Sent</Text>
              </View>
            ) : null}
            {item.request_status === 'pending' && item.log_id && (
              <>
                <TouchableOpacity
                  style={[styles.btn, { backgroundColor: '#10B981' }]}
                  onPress={() => handleReviewFix(item, 'approve')}
                >
                  <Text style={styles.btnText}>Approve</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.btn, { backgroundColor: '#EF4444' }]}
                  onPress={() => handleReviewFix(item, 'reject')}
                >
                  <Text style={styles.btnText}>Reject</Text>
                </TouchableOpacity>
              </>
            )}
          </>
        ) : (
          !item.out_time && !item.penalty_applied && (item.request_status === 'none' || item.request_status === 'pending') && (
            <TouchableOpacity
              style={[styles.btn, { backgroundColor: item.request_status === 'pending' ? '#0284C7' : '#4F46E5' }]}
              onPress={() => {
                setFixTarget(item)
                setFixOutTime(
                  item.request_status === 'pending'
                    ? toHHMM(item.requested_out_time)
                    : (data?.default_check_out_time || '18:30')
                )
                setFixReason(item.request_status === 'pending' ? (item.request_reason || '') : '')
              }}
            >
              <Text style={styles.btnText}>
                {item.request_status === 'pending' ? 'Edit Request' : 'Request Punch-Out Fix'}
              </Text>
            </TouchableOpacity>
          )
        )}
      </View>
    </View>
    )
  }

  return (
    <View style={styles.container}>
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={onBack}>
          <Ionicons name="chevron-back" size={24} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.topTitle}>{isQueueMode ? 'Missed Punch Queue' : 'Missed Punch-Outs'}</Text>
        <View style={{ width: 34 }} />
      </View>

      {/* Month & Filters */}
      <View style={styles.filterBox}>
        <View style={styles.monthRow}>
          <TouchableOpacity onPress={() => changeMonth(-1)} style={styles.monthArrow}>
            <Ionicons name="chevron-back" size={18} color="#334155" />
          </TouchableOpacity>
          <Text style={styles.monthLabel}>
            {currentDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
          </Text>
          {!isQueueMode && (
            <View style={styles.warnHeaderPill}>
              <Text style={styles.warnHeaderText}>
                {data.warnings_count || 0}/{data.max_free_monthly || 3} Warn
              </Text>
            </View>
          )}
          <TouchableOpacity onPress={() => changeMonth(1)} style={styles.monthArrow}>
            <Ionicons name="chevron-forward" size={18} color="#334155" />
          </TouchableOpacity>
        </View>

        {isQueueMode && (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 4 }}>
              <TouchableOpacity
                onPress={() => setSelectedEmpId('')}
                style={[styles.pill, selectedEmpId === '' && styles.pillActive]}
              >
                <Text style={[styles.pillText, selectedEmpId === '' && styles.pillTextActive]}>All Employees</Text>
              </TouchableOpacity>
              {employees.map((e) => {
                const active = selectedEmpId === e.employee_id
                return (
                  <TouchableOpacity
                    key={e.employee_id}
                    onPress={() => setSelectedEmpId(e.employee_id)}
                    style={[styles.pill, active && styles.pillActive]}
                  >
                    <Text style={[styles.pillText, active && styles.pillTextActive]}>{e.user_name}</Text>
                  </TouchableOpacity>
                )
              })}
            </ScrollView>

            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
              <Text style={{ fontSize: 12, fontWeight: '600', color: '#475569' }}>Include Today's Open Punches</Text>
              <Switch value={includeToday} onValueChange={setIncludeToday} trackColor={{ true: '#4F46E5' }} />
            </View>
          </>
        )}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginTop: 4 }}>
          {[
            { id: 'all', label: 'All' },
            { id: 'unwarned', label: 'Unwarned' },
            { id: 'warned', label: 'Warned' },
            { id: 'pending_fix', label: 'Fix Requests' },
            { id: 'penalized', label: 'Penalized' },
          ].map((s) => {
            const active = statusFilter === s.id
            return (
              <TouchableOpacity
                key={s.id}
                onPress={() => setStatusFilter(s.id)}
                style={[styles.pill, active && styles.pillActive]}
              >
                <Text style={[styles.pillText, active && styles.pillTextActive]}>{s.label}</Text>
              </TouchableOpacity>
            )
          })}
        </ScrollView>
      </View>

      {loading && !refreshing ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#4F46E5" />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => String(item.attendance_id)}
          renderItem={renderCard}
          contentContainerStyle={{ padding: 16, paddingBottom: 36 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchRows() }} />}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons name="checkmark-done-circle-outline" size={48} color="#94A3B8" />
              <Text style={styles.emptyText}>No missed punch-out items found.</Text>
            </View>
          }
        />
      )}

      {/* HR Warning Modal */}
      <Modal visible={Boolean(warnTarget)} transparent animationType="fade" onRequestClose={() => setWarnTarget(null)}>
        <KeyboardModalOverlay style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Send Warning — {warnTarget?.user_name}</Text>
              <TouchableOpacity onPress={() => setWarnTarget(null)}>
                <Ionicons name="close" size={22} color="#64748B" />
              </TouchableOpacity>
            </View>
            <Text style={styles.modalDesc}>
              Warnings this month: {warnTarget?.monthly_warnings_count}/{warnTarget?.max_free_monthly}
              {warnTarget && warnTarget.monthly_warnings_count >= warnTarget.max_free_monthly && !warnTarget.warning_count_in_month
                ? `\n4th strike — ${data.penalty_hours}h salary penalty will be applied automatically.`
                : ''}
            </Text>
            <TextInput
              style={styles.modalInput}
              placeholder="Optional note for employee..."
              value={warnNote}
              onChangeText={setWarnNote}
            />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setWarnTarget(null)}>
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.saveBtn, { backgroundColor: '#D97706' }]} onPress={handleSendWarning} disabled={sendingWarn}>
                {sendingWarn ? <ActivityIndicator color="#FFF" size="small" /> : <Text style={styles.saveText}>Send Warning</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardModalOverlay>
      </Modal>

      {/* Employee Fix Request Modal */}
      <Modal visible={Boolean(fixTarget)} transparent animationType="fade" onRequestClose={() => setFixTarget(null)}>
        <KeyboardModalOverlay style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {fixTarget?.request_status === 'pending' ? 'Edit Fix OUT' : 'Fix OUT'} — {fixTarget?.att_date}
              </Text>
              <TouchableOpacity onPress={() => setFixTarget(null)}>
                <Ionicons name="close" size={22} color="#64748B" />
              </TouchableOpacity>
            </View>
            <Text style={styles.modalDesc}>
              Monthly fixes used: {fixTarget?.monthly_approved_fixes}/{fixTarget?.max_free_monthly}
            </Text>
            <TimePickerField
              value={fixOutTime}
              placeholder="18:30"
              title="Select Punch-OUT Time (24h)"
              onChange={setFixOutTime}
              style={{ marginBottom: 10 }}
            />
            <TextInput
              style={[styles.modalInput, { height: 75, textAlignVertical: 'top' }]}
              multiline
              placeholder="Valid reason..."
              value={fixReason}
              onChangeText={setFixReason}
            />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setFixTarget(null)}>
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.saveBtn} onPress={handleSubmitFix} disabled={submittingFix}>
                {submittingFix ? (
                  <ActivityIndicator color="#FFF" size="small" />
                ) : (
                  <Text style={styles.saveText}>
                    {fixTarget?.request_status === 'pending' ? 'Update Request' : 'Submit Request'}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardModalOverlay>
      </Modal>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 48, paddingBottom: 14, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  backBtn: { padding: 6 },
  topTitle: { fontSize: 17, fontWeight: '800', color: '#0F172A' },
  filterBox: { backgroundColor: '#FFFFFF', paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#E2E8F0', gap: 6 },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  monthArrow: { padding: 6, backgroundColor: '#F1F5F9', borderRadius: 8 },
  monthLabel: { fontSize: 14, fontWeight: '800', color: '#0F172A' },
  warnHeaderPill: { backgroundColor: '#FEF3C7', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  warnHeaderText: { fontSize: 11, fontWeight: '800', color: '#B45309' },
  pill: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 16, backgroundColor: '#F1F5F9', borderWidth: 1, borderColor: '#E2E8F0' },
  pillActive: { backgroundColor: '#4F46E5', borderColor: '#4F46E5' },
  pillText: { fontSize: 11.5, fontWeight: '700', color: '#64748B' },
  pillTextActive: { color: '#FFFFFF' },
  card: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: '#E2E8F0' },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  empName: { fontSize: 14.5, fontWeight: '800', color: '#0F172A', marginBottom: 2 },
  dateText: { fontSize: 12, fontWeight: '600', color: '#475569' },
  badge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  badgeText: { fontSize: 11, fontWeight: '800' },
  countRow: { marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#F1F5F9' },
  countText: { fontSize: 11.5, fontWeight: '700', color: '#4F46E5' },
  reqBox: { marginTop: 8, backgroundColor: '#F8FAFC', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: '#E2E8F0' },
  reqTitle: { fontSize: 12, fontWeight: '800', color: '#0F172A', marginBottom: 2 },
  reqReason: { fontSize: 12, color: '#475569' },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  btn: { flex: 1, paddingVertical: 9, borderRadius: 10, alignItems: 'center' },
  btnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  emptyBox: { alignItems: 'center', paddingVertical: 48 },
  emptyText: { marginTop: 12, fontSize: 14, color: '#94A3B8', fontWeight: '600' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.6)', justifyContent: 'center', padding: 18 },
  modalCard: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 16 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  modalTitle: { fontSize: 15, fontWeight: '800', color: '#0F172A', flex: 1 },
  modalDesc: { fontSize: 12.5, color: '#475569', marginBottom: 10, fontWeight: '600' },
  modalInput: { backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 13.5, marginBottom: 10 },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 4 },
  cancelBtn: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10, borderWidth: 1, borderColor: '#CBD5E1' },
  cancelText: { fontSize: 12.5, fontWeight: '700', color: '#475569' },
  saveBtn: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: 10, backgroundColor: '#4F46E5' },
  saveText: { fontSize: 12.5, fontWeight: '800', color: '#FFFFFF' },
})
