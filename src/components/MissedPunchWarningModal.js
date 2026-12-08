import React, { useEffect, useState } from 'react'
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  TextInput,
  ActivityIndicator,
  Alert,
  AppState,
  ScrollView,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import api from '../api/client'
import { useAuth } from '../context/AuthContext'
import { useAutoRefresh } from '../context/SyncContext'
import { TimePickerField } from './TimePickerModal'
import { KeyboardModalOverlay } from './KeyboardModalOverlay'

export default function MissedPunchWarningModal() {
  const { user, isAdmin } = useAuth()
  const [alerts, setAlerts] = useState([])
  const [meta, setMeta] = useState({ warnings_this_month: 0, remaining_fixes: 3, max_free_monthly: 3 })
  const [showFixForm, setShowFixForm] = useState(false)
  const [outTime, setOutTime] = useState('18:30')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)

  const shouldCheck = Boolean(user && !isAdmin)

  const fetchAlerts = async () => {
    if (!shouldCheck) return
    try {
      const res = await api.get('/missed-punch/my-alerts')
      setAlerts(res.data?.alerts || [])
      if (res.data?.default_check_out_time) {
        setOutTime(res.data.default_check_out_time)
      }
      setMeta({
        warnings_this_month: res.data?.warnings_this_month || 0,
        remaining_fixes: res.data?.remaining_fixes ?? 3,
        max_free_monthly: res.data?.max_free_monthly || 3,
      })
    } catch {
      // ignore transient error
    }
  }

  useEffect(() => {
    if (!shouldCheck) {
      setAlerts([])
      return
    }
    fetchAlerts()
  }, [user?.user_id, isAdmin])

  useAutoRefresh(['missed_punch'], fetchAlerts, shouldCheck)

  if (!shouldCheck || alerts.length === 0) return null
  const current = alerts[0]
  const isPenalty = current.penalty_applied || current.warning_number > meta.max_free_monthly

  const formatTime = (iso) => {
    if (!iso) return '--:--'
    try {
      return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
    } catch {
      return iso
    }
  }

  const handleAcknowledge = async () => {
    setBusy(true)
    try {
      await api.post(`/missed-punch/${current.log_id}/acknowledge`)
      setShowFixForm(false)
      setReason('')
      await fetchAlerts()
    } catch (err) {
      Alert.alert('Error', err.response?.data?.detail || 'Failed to acknowledge warning.')
    } finally {
      setBusy(false)
    }
  }

  const handleSubmitFix = async () => {
    if (!/^\d{2}:\d{2}$/.test(outTime.trim())) {
      Alert.alert('Invalid Time', 'Enter OUT time in HH:MM 24-hour format (e.g. 18:30).')
      return
    }
    if (!reason.trim()) {
      Alert.alert('Required', 'Please enter a valid reason.')
      return
    }
    const isEdit = current.request_status === 'pending'
    setBusy(true)
    try {
      if (isEdit) {
        await api.put(`/missed-punch/${current.attendance_id}/request-fix`, {
          out_time: outTime.trim(),
          reason: reason.trim(),
        })
        Alert.alert('Updated', 'Punch-Out fix request updated!')
      } else {
        await api.post(`/missed-punch/${current.attendance_id}/request-fix`, {
          out_time: outTime.trim(),
          reason: reason.trim(),
        })
        Alert.alert('Submitted', 'Punch-Out fix request sent to HR!')
      }
      setShowFixForm(false)
      setReason('')
      await fetchAlerts()
    } catch (err) {
      Alert.alert('Notice', err.response?.data?.detail || 'Could not submit request.')
      await fetchAlerts()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal visible transparent animationType="fade">
      <KeyboardModalOverlay style={styles.overlay}>
        <View style={styles.card}>
          <View style={[styles.header, { backgroundColor: isPenalty ? '#DC2626' : '#D97706' }]}>
            <Ionicons name="warning" size={20} color="#FFFFFF" />
            <Text style={styles.headerTitle}>
              {isPenalty
                ? `Penalty Applied (#${current.warning_number})`
                : `Warning ${current.warning_number} of ${meta.max_free_monthly}: Missed OUT`}
            </Text>
          </View>

          <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            <View style={styles.pillRow}>
              <View style={styles.infoPill}>
                <Text style={styles.infoPillText}>Date: {current.att_date}</Text>
              </View>
              <View style={styles.infoPill}>
                <Text style={styles.infoPillText}>IN: {formatTime(current.in_time)}</Text>
              </View>
              <View style={[styles.infoPill, { backgroundColor: '#FEF3C7' }]}>
                <Text style={[styles.infoPillText, { color: '#B45309' }]}>
                  Warnings: {meta.warnings_this_month}/{meta.max_free_monthly}
                </Text>
              </View>
              <View style={[styles.infoPill, { backgroundColor: '#EEF2FF' }]}>
                <Text style={[styles.infoPillText, { color: '#4338CA' }]}>
                  Fixes Left: {meta.remaining_fixes}/{meta.max_free_monthly}
                </Text>
              </View>
            </View>

            {isPenalty ? (
              <View style={styles.penaltyBox}>
                <Text style={styles.penaltyText}>
                  Monthly free limit ({meta.max_free_monthly}) exceeded. {current.penalty_hours}h salary penalty has been applied for {current.att_date}.
                </Text>
              </View>
            ) : (
              <Text style={styles.desc}>
                You forgot to Mark OUT on {current.att_date}. You get up to {meta.max_free_monthly} warnings/fixes per month — a 4th repeat automatically deducts Half Day / penalty hours from salary.
              </Text>
            )}

            {current.warning_note ? (
              <View style={styles.noteBox}>
                <Text style={styles.noteText}>HR Note: {current.warning_note}</Text>
              </View>
            ) : null}

            {showFixForm && !isPenalty && (
              <View style={styles.formBox}>
                <Text style={styles.inputLabel}>Actual Punch-OUT Time (24h) *</Text>
                <TimePickerField
                  value={outTime}
                  placeholder="18:30"
                  title="Select Punch-OUT Time (24h)"
                  onChange={setOutTime}
                  style={{ marginBottom: 10 }}
                />
                <Text style={styles.inputLabel}>Valid Reason *</Text>
                <TextInput
                  style={[styles.input, { height: 70, textAlignVertical: 'top' }]}
                  multiline
                  placeholder="Explain why you forgot to punch OUT..."
                  value={reason}
                  onChangeText={setReason}
                />
                <View style={styles.btnRow}>
                  <TouchableOpacity
                    style={styles.secBtn}
                    onPress={() => setShowFixForm(false)}
                    disabled={busy}
                  >
                    <Text style={styles.secBtnText}>Back</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.primBtn, { backgroundColor: '#4F46E5' }]}
                    onPress={handleSubmitFix}
                    disabled={busy}
                  >
                    {busy ? (
                      <ActivityIndicator color="#FFF" size="small" />
                    ) : (
                      <Text style={styles.primBtnText}>
                        {current.request_status === 'pending' ? 'Update Fix' : 'Submit Fix'}
                      </Text>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </ScrollView>

          {!showFixForm && (
            <View style={styles.footer}>
              {!isPenalty && (current.request_status === 'none' || current.request_status === 'pending') && meta.remaining_fixes > 0 && (
                <TouchableOpacity
                  style={styles.secBtn}
                  onPress={() => {
                    if (current.request_status === 'pending') {
                      if (current.requested_out_time) {
                        const d = new Date(current.requested_out_time)
                        if (!Number.isNaN(d.getTime())) {
                          setOutTime(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`)
                        }
                      }
                      setReason(current.request_reason || '')
                    }
                    setShowFixForm(true)
                  }}
                  disabled={busy}
                >
                  <Text style={styles.secBtnText}>
                    {current.request_status === 'pending'
                      ? 'Edit Fix Request'
                      : `Request Fix (${meta.remaining_fixes} left)`}
                  </Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                style={[styles.primBtn, { backgroundColor: isPenalty ? '#DC2626' : '#D97706' }]}
                onPress={handleAcknowledge}
                disabled={busy}
              >
                {busy ? <ActivityIndicator color="#FFF" size="small" /> : <Text style={styles.primBtnText}>Acknowledge</Text>}
              </TouchableOpacity>
            </View>
          )}
        </View>
      </KeyboardModalOverlay>
    </Modal>
  )
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.72)', justifyContent: 'center', padding: 18 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 16, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 14 },
  headerTitle: { color: '#FFFFFF', fontSize: 15, fontWeight: '800', flex: 1 },
  body: { padding: 16 },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  infoPill: { backgroundColor: '#F1F5F9', paddingHorizontal: 9, paddingVertical: 5, borderRadius: 8 },
  infoPillText: { fontSize: 11.5, fontWeight: '700', color: '#334155' },
  desc: { fontSize: 13.5, color: '#475569', lineHeight: 20, marginBottom: 10 },
  penaltyBox: { backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#FECACA', borderRadius: 10, padding: 12, marginBottom: 10 },
  penaltyText: { fontSize: 13, color: '#B91C1C', fontWeight: '700', lineHeight: 19 },
  noteBox: { backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 10, padding: 10, marginBottom: 10 },
  noteText: { fontSize: 12.5, color: '#0F172A', fontWeight: '600' },
  formBox: { borderTopWidth: 1, borderTopColor: '#E2E8F0', paddingTop: 12, marginTop: 6 },
  inputLabel: { fontSize: 12, fontWeight: '700', color: '#334155', marginBottom: 5 },
  input: { backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 13.5, marginBottom: 10 },
  footer: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, padding: 14, borderTopWidth: 1, borderTopColor: '#E2E8F0', backgroundColor: '#F8FAFC' },
  btnRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 4 },
  secBtn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: '#CBD5E1', backgroundColor: '#FFFFFF' },
  secBtnText: { fontSize: 12.5, fontWeight: '700', color: '#475569' },
  primBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  primBtnText: { fontSize: 12.5, fontWeight: '800', color: '#FFFFFF' },
})
