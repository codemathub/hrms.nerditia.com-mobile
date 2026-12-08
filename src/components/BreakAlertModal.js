import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Vibration,
  AppState,
  Alert,
  Platform,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import * as Location from 'expo-location'
import * as Notifications from 'expo-notifications'
import api from '../api/client'
import { useAuth } from '../context/AuthContext'
import { useAutoRefresh } from '../context/SyncContext'
import {
  BREAK_BUZZER_CHANNEL_ID,
  BREAK_CATEGORY_ID,
  cancelCheckoutReminderNotifications,
  syncCheckoutReminderNotification,
} from '../services/notifications'

const BREAK_NAMES = {
  lunch: 'Lunch Break',
  power1: 'Power Break 1',
  power2: 'Power Break 2',
}

function fmtCountdown(sec) {
  const safe = Math.max(0, sec)
  const m = String(Math.floor(safe / 60)).padStart(2, '0')
  const s = String(safe % 60).padStart(2, '0')
  return `${m}:${s}`
}

export default function BreakAlertModal() {
  const { user, isAdmin } = useAuth()
  const shouldWatch = Boolean(user && !isAdmin)

  const [activeBreakType, setActiveBreakType] = useState(null)
  const [remainingSec, setRemainingSec] = useState(0)
  const [showModal, setShowModal] = useState(false)
  const [autoClosedLabel, setAutoClosedLabel] = useState(null)
  const [busy, setBusy] = useState(false)

  const breakEndMsRef = useRef(0)
  const breakKeyRef = useRef(null)
  const warnedKeyRef = useRef(null)
  const autoClosedKeyRef = useRef(null)
  const buzzerPlayedKeyRef = useRef(null)
  const endedBreakKeysRef = useRef(new Set())
  const scheduledKeyRef = useRef(null)
  const scheduledIdsRef = useRef([])

  const cancelScheduledAlerts = useCallback(async () => {
    const ids = scheduledIdsRef.current
    scheduledIdsRef.current = []
    scheduledKeyRef.current = null
    for (const id of ids) {
      await Notifications.cancelScheduledNotificationAsync(id).catch(() => {})
    }
    try {
      const pending = await Notifications.getAllScheduledNotificationsAsync()
      for (const req of pending || []) {
        const kind = req?.content?.data?.type
        if (kind === 'break_warning' || kind === 'break_ended') {
          await Notifications.cancelScheduledNotificationAsync(req.identifier).catch(() => {})
        }
      }
    } catch {
      // Ignore on unsupported environments
    }
  }, [])

  const scheduleBreakNotifications = useCallback(
    async (key, label, remSeconds) => {
      if (endedBreakKeysRef.current.has(key)) return
      if (scheduledKeyRef.current === key) return
      await cancelScheduledAlerts()
      scheduledKeyRef.current = key
      const created = []
      const nowMs = Date.now()
      const endAtMs = nowMs + Math.max(0, remSeconds) * 1000
      try {
        // Schedule 2-minute (120s) pre-end warning only if > 2m2s remain
        const warnAtMs = endAtMs - 120 * 1000
        const warnSec = Math.round((warnAtMs - nowMs) / 1000)
        if (warnSec > 2) {
          const id1 = await Notifications.scheduleNotificationAsync({
            content: {
              title: `⏰ ${label} Ending in 2 Min`,
              body: `Your ${label} ends in 2 minutes. Tap End Break Now when back at work.`,
              sound: 'default',
              categoryIdentifier: BREAK_CATEGORY_ID,
              priority: Notifications.AndroidNotificationPriority.MAX,
              data: { type: 'break_warning', screen: 'Home', breakKey: key },
            },
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
              seconds: warnSec,
              repeats: false,
              channelId: 'nerditia-alerts',
            },
          })
          if (id1) created.push(id1)
        }
        // Schedule exact break-end buzzer + actionable overlay notification
        const endSec = Math.round((endAtMs - nowMs) / 1000)
        if (endSec > 2) {
          const id2 = await Notifications.scheduleNotificationAsync({
            content: {
              title: `🔔 ${label} Ended — End Break Now`,
              body: `Your allowed ${label} time is complete. Tap End Break Now to resume work.`,
              sound: 'buzzer.wav',
              categoryIdentifier: BREAK_CATEGORY_ID,
              priority: Notifications.AndroidNotificationPriority.MAX,
              sticky: false,
              data: { type: 'break_ended', screen: 'Home', breakKey: key },
            },
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
              seconds: endSec,
              repeats: false,
              channelId: BREAK_BUZZER_CHANNEL_ID,
            },
          })
          if (id2) created.push(id2)
        }
      } catch {
        // Ignore on unsupported simulators/environments
      }
      scheduledIdsRef.current = created
    },
    [cancelScheduledAlerts]
  )

  const triggerBuzzerOnce = useCallback(async (key, title, body, withBuzzer = true) => {
    if (key && endedBreakKeysRef.current.has(key)) return
    if (withBuzzer) {
      if (key && buzzerPlayedKeyRef.current === key) return
      if (key) buzzerPlayedKeyRef.current = key
      try {
        Vibration.vibrate([0, 500, 200, 500, 200, 600])
      } catch {}
    }
    try {
      await Notifications.scheduleNotificationAsync({
        content: {
          title,
          body,
          sound: withBuzzer ? 'buzzer.wav' : 'default',
          categoryIdentifier: BREAK_CATEGORY_ID,
          priority: Notifications.AndroidNotificationPriority.MAX,
          data: { type: withBuzzer ? 'break_ended' : 'break_warning', screen: 'Home', breakKey: key || '' },
        },
        trigger: Platform.OS === 'android'
          ? { channelId: withBuzzer ? BREAK_BUZZER_CHANNEL_ID : 'nerditia-alerts' }
          : null,
      })
    } catch {}
  }, [])

  const fetchBreakState = useCallback(async () => {
    if (!shouldWatch) return
    try {
      const res = await api.get('/attendance/today')
      const data = res.data || {}
      const att = data.attendance
      syncCheckoutReminderNotification(
        data.expected_checkout_reminder_at,
        data.server_time,
        data.checkout_reminder_grace_minutes
      )
      const bType = att?.active_break_type || data?.break_summary?.active_break_type || null
      const rem = Number(data.break_remaining_seconds || 0)

      if (data.auto_closed_break) {
        const closedLbl = BREAK_NAMES[data.auto_closed_break] || 'Break'
        const autoKey = breakKeyRef.current || `${att?.att_date || ''}-${data.auto_closed_break}`
        await cancelScheduledAlerts()
        triggerBuzzerOnce(
          autoKey,
          `⏱ ${closedLbl} Auto-Closed`,
          `Your ${closedLbl} reached its allowed limit and was closed automatically.`,
          true
        )
        setAutoClosedLabel(closedLbl)
      }

      if (bType && att?.in_time && !att?.out_time && rem > 0) {
        const key = `${att.att_date}-${bType}-${att.break_started_at || ''}`
        breakKeyRef.current = key
        breakEndMsRef.current = Date.now() + rem * 1000
        setActiveBreakType(bType)
        setRemainingSec(rem)
        scheduleBreakNotifications(key, BREAK_NAMES[bType] || 'Break', rem)
      } else {
        if (breakKeyRef.current) {
          endedBreakKeysRef.current.add(breakKeyRef.current)
        }
        breakKeyRef.current = null
        breakEndMsRef.current = 0
        setActiveBreakType(null)
        setRemainingSec(0)
        setShowModal(false)
        await cancelScheduledAlerts()
      }
    } catch {
      // Ignore transient network errors
    }
  }, [shouldWatch, cancelScheduledAlerts, scheduleBreakNotifications, triggerBuzzerOnce])

  useEffect(() => {
    if (!shouldWatch) {
      setActiveBreakType(null)
      setShowModal(false)
      cancelScheduledAlerts()
      cancelCheckoutReminderNotifications()
      return undefined
    }
    fetchBreakState()
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') fetchBreakState()
    })
    return () => sub.remove()
  }, [shouldWatch, user?.user_id, fetchBreakState, cancelScheduledAlerts])

  useAutoRefresh(['attendance', 'settings'], fetchBreakState, shouldWatch)

  // Countdown loop for running-out buzzer + popup + automatic break close
  useEffect(() => {
    if (!shouldWatch || !activeBreakType || !breakEndMsRef.current) return undefined

    const tick = () => {
      const rem = Math.max(0, Math.ceil((breakEndMsRef.current - Date.now()) / 1000))
      setRemainingSec(rem)
      const key = breakKeyRef.current
      const label = BREAK_NAMES[activeBreakType] || 'Break'

      // Trigger 2-minute pre-end warning popup & backend notification once (no buzzer yet)
      if (rem > 0 && rem <= 120 && key && warnedKeyRef.current !== key && !endedBreakKeysRef.current.has(key)) {
        warnedKeyRef.current = key
        setShowModal(true)
        triggerBuzzerOnce(
          `${key}-warn`,
          `⏰ ${label} Ending in 2 Min`,
          `${fmtCountdown(rem)} remaining. Please end your break when you return to work.`,
          false
        )
        api.post('/attendance/break/warn-ending').catch(() => {})
      }

      // Time elapsed -> fire buzzer and attempt geofence-only auto-close
      if (rem <= 0 && key && autoClosedKeyRef.current !== key && !endedBreakKeysRef.current.has(key)) {
        autoClosedKeyRef.current = key
        setShowModal(false)
        cancelScheduledAlerts()
        ;(async () => {
          try {
            let coords = null
            const perm = await Location.getForegroundPermissionsAsync().catch(() => ({ status: 'denied' }))
            if (perm.status === 'granted') {
              const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null)
              if (loc?.coords) {
                coords = {
                  latitude: Number(loc.coords.latitude.toFixed(7)),
                  longitude: Number(loc.coords.longitude.toFixed(7)),
                  accuracy: loc.coords.accuracy ? Number(loc.coords.accuracy.toFixed(1)) : null,
                }
              }
            }
            if (!coords) {
              triggerBuzzerOnce(
                key,
                `⏰ ${label} Time Over`,
                `Your ${label} time is over. Please end your break when you return to work.`,
                true
              )
              fetchBreakState()
              return
            }
            const res = await api.post('/attendance/break/end?auto=true', coords)
            if (!res.data?.active_break_type) {
              triggerBuzzerOnce(
                key,
                `⏱ ${label} Closed`,
                `Your ${label} time ended and was closed. Work resumed.`,
                true
              )
              setAutoClosedLabel(label)
            } else {
              triggerBuzzerOnce(
                key,
                `⏰ ${label} Time Over`,
                `Your ${label} time is over. Please end your break when you return to work.`,
                true
              )
            }
            fetchBreakState()
          } catch {
            fetchBreakState()
          }
        })()
      }
    }

    tick()
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [shouldWatch, activeBreakType, cancelScheduledAlerts, triggerBuzzerOnce, fetchBreakState])

  const handleEndBreakNow = async () => {
    setBusy(true)
    const activeKey = breakKeyRef.current
    if (activeKey) {
      endedBreakKeysRef.current.add(activeKey)
    }
    try {
      await api.post('/attendance/break/end')
      await cancelScheduledAlerts()
      setShowModal(false)
      await fetchBreakState()
    } catch (err) {
      Alert.alert('Error', err.response?.data?.detail || 'Could not end break.')
    } finally {
      setBusy(false)
    }
  }

  if (!shouldWatch || (!showModal && !autoClosedLabel)) return null
  if (autoClosedLabel && !showModal) {
    return (
      <Modal visible transparent animationType="fade" onRequestClose={() => setAutoClosedLabel(null)}>
        <View style={styles.overlay}>
          <View style={styles.card}>
            <View style={[styles.header, { backgroundColor: '#4F46E5' }]}>
              <Ionicons name="checkmark-circle" size={22} color="#FFFFFF" />
              <Text style={styles.headerTitle}>{autoClosedLabel} Auto-Closed</Text>
            </View>
            <View style={styles.body}>
              <Text style={styles.message}>
                Your {autoClosedLabel} reached its allowed time and was closed automatically. Shift work has resumed.
              </Text>
              <TouchableOpacity
                style={[styles.endBtn, { backgroundColor: '#4F46E5' }]}
                onPress={() => setAutoClosedLabel(null)}
              >
                <Text style={styles.endBtnText}>Got It</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    )
  }
  if (!activeBreakType) return null
  const label = BREAK_NAMES[activeBreakType] || 'Break'

  return (
    <Modal visible={showModal} transparent animationType="fade" onRequestClose={() => setShowModal(false)}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.header}>
            <Ionicons name="alarm" size={22} color="#FFFFFF" />
            <Text style={styles.headerTitle}>{label} Time Running Out!</Text>
          </View>

          <View style={styles.body}>
            <View style={styles.timerBox}>
              <Text style={styles.timerLabel}>REMAINING BREAK TIME</Text>
              <Text style={styles.timerValue}>{fmtCountdown(remainingSec)}</Text>
            </View>
            <Text style={styles.desc}>
              Your <Text style={{ fontWeight: '800', color: '#0F172A' }}>{label}</Text> is almost over. Please return and
              tap <Text style={{ fontWeight: '800' }}>End {label}</Text> when ready.
            </Text>

            <View style={styles.actions}>
              <TouchableOpacity
                style={styles.dismissBtn}
                onPress={() => setShowModal(false)}
                disabled={busy}
                activeOpacity={0.8}
              >
                <Text style={styles.dismissText}>Dismiss</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.endBtn}
                onPress={handleEndBreakNow}
                disabled={busy}
                activeOpacity={0.85}
              >
                <Text style={styles.endText}>{busy ? 'Ending...' : `End ${label}`}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    overflow: 'hidden',
    elevation: 10,
  },
  header: {
    backgroundColor: '#D97706',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 18,
    paddingVertical: 15,
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
    flex: 1,
  },
  body: {
    padding: 18,
  },
  timerBox: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginBottom: 14,
  },
  timerLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#B45309',
    letterSpacing: 0.6,
    marginBottom: 2,
  },
  timerValue: {
    fontSize: 34,
    fontWeight: '900',
    color: '#D97706',
  },
  desc: {
    fontSize: 13.5,
    color: '#475569',
    lineHeight: 20,
    marginBottom: 18,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
  },
  dismissBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
  },
  dismissText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#475569',
  },
  endBtn: {
    flex: 1.5,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#DC2626',
    alignItems: 'center',
  },
  endText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
})
