import React, { useState, useEffect, useRef } from 'react'
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Alert,
  Modal,
  RefreshControl,
  Image,
  AppState,
} from 'react-native'
import { Ionicons, MaterialCommunityIcons, FontAwesome5 } from '@expo/vector-icons'
import * as Location from 'expo-location'
import { useAuth } from '../context/AuthContext'
import { useAutoRefresh } from '../context/SyncContext'
import api, { getBaseUrl } from '../api/client'
import { resolveUploadUrl } from '../components/ImagePreviewModal'
import DailyAttendanceSummaryCard from '../components/DailyAttendanceSummaryCard'
import { HomeSkeleton } from '../components/Skeleton'
import { useConfirm, useToast } from '../context/ToastContext'

export default function HomeScreen({ onNavigate }) {
  const { user, isAdmin, isHR, hasPermission } = useAuth()
  const toast = useToast()
  const confirm = useConfirm()
  const isManager = Number(user?.user_type) === 2
  const [attData, setAttData] = useState(null)
  const [appSettings, setAppSettings] = useState(null)
  const [dashboardSummary, setDashboardSummary] = useState(null)
  const [onBreakCount, setOnBreakCount] = useState(0)
  const [unreadNotifs, setUnreadNotifs] = useState(0)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [punching, setPunching] = useState(false)

  // Real device GPS & human-readable address
  const [currentGps, setCurrentGps] = useState(null)
  const [currentAddress, setCurrentAddress] = useState('')
  const [locating, setLocating] = useState(false)
  const gpsPromiseRef = React.useRef(null)
  const punchLockRef = React.useRef(false)

  // Timer states
  const [workingSeconds, setWorkingSeconds] = useState(0)

  // Break countdown timer (like web remainingSec)
  const [breakRemainingSec, setBreakRemainingSec] = useState(0)

  useEffect(() => {
    fetchDashboardData()
    if (!isAdmin) {
      acquireGPS()
    }

    // Silent background auto-refresh every 20 seconds
    const pollInterval = setInterval(() => {
      fetchDashboardData()
    }, 20000)

    // Auto-refresh immediately when employee opens or switches back to app
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active') {
        fetchDashboardData()
        if (!isAdmin) {
          acquireGPS()
        }
      }
    })
    return () => {
      clearInterval(pollInterval)
      subscription.remove()
    }
  }, [user?.user_id, isAdmin, isHR])

  useAutoRefresh(['attendance', 'tasks', 'notifications', 'settings', 'missed_punch', 'leaves'], fetchDashboardData)

  // Live timer for active shift + break countdown
  useEffect(() => {
    let interval = null
    const inTime = attData?.attendance?.in_time
    const outTime = attData?.attendance?.out_time

    if (inTime && !outTime) {
      const startMs = new Date(inTime).getTime()
      interval = setInterval(() => {
        const diffSec = Math.max(0, Math.floor((Date.now() - startMs) / 1000))
        setWorkingSeconds(diffSec)
        // Countdown break timer and refresh once expired
        setBreakRemainingSec((s) => {
          if (s === 1) {
            setTimeout(() => fetchDashboardData(), 700)
            return 0
          }
          return s > 0 ? s - 1 : 0
        })
      }, 1000)
    } else {
      setWorkingSeconds(0)
    }
    return () => clearInterval(interval)
  }, [attData?.attendance?.in_time, attData?.attendance?.out_time])

  // Sync break remaining from API data
  useEffect(() => {
    if (attData?.break_remaining_seconds != null) {
      setBreakRemainingSec(attData.break_remaining_seconds)
    }
  }, [attData?.break_remaining_seconds])

  const fetchDashboardData = async () => {
    try {
      const promises = [
        isAdmin ? Promise.resolve({ data: null }) : api.get('/attendance/today').catch(() => ({ data: null })),
        api.get('/admin/settings/current').catch(() =>
          api.get('/admin-settings/current').catch(() => ({ data: null }))
        ),
        api.get('/tasks/dashboard-summary').catch(() => ({ data: null })),
        api.get('/notifications/unread-count').catch(() => ({ data: { unread_count: 0 } })),
      ]

      if (hasPermission('view_break_queue', true)) {
        promises.push(
          api.get('/attendance/break-queue', { params: { scope: 'all' } }).catch(() => ({ data: [] }))
        )
      }

      const [todayRes, settingsRes, summaryRes, notifRes, queueRes] = await Promise.all(promises)
      if (todayRes?.data) setAttData(todayRes.data)
      if (settingsRes?.data) setAppSettings(settingsRes.data)
      if (summaryRes?.data) setDashboardSummary(summaryRes.data)
      setUnreadNotifs(notifRes?.data?.unread_count || 0)
      if (queueRes?.data) {
        const activeBreaks = (queueRes.data || []).filter((r) => r.on_break_now).length
        setOnBreakCount(activeBreaks)
      }
    } catch (err) {
      console.warn('Dashboard fetch error:', err.message)
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  // Acquire REAL GPS with timeouts + last-known fallback so indoors never hangs
  const withTimeout = (promise, ms) =>
    Promise.race([
      promise,
      new Promise((_, reject) => setTimeout(() => reject(new Error('GPS timeout')), ms)),
    ])

  const acquireGPS = async () => {
    if (gpsPromiseRef.current) return gpsPromiseRef.current
    const task = (async () => {
      setLocating(true)
      try {
      const { status } = await Location.requestForegroundPermissionsAsync()
      if (status !== 'granted') {
        setCurrentAddress('GPS Permission Required')
        return null
      }

      const servicesEnabled = await Location.hasServicesEnabledAsync().catch(() => true)
      if (!servicesEnabled) {
        setCurrentAddress('Turn on Phone Location (GPS)')
        return null
      }

      let loc = null
      try {
        loc = await withTimeout(
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
          6000
        )
      } catch {
        try {
          loc = await withTimeout(
            Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
            5000
          )
        } catch {
          loc = await Location.getLastKnownPositionAsync({
            maxAge: 600000,
            requiredAccuracy: 500,
          }).catch(() => null)
        }
      }

      if (!loc?.coords) {
        setCurrentAddress('Could not acquire GPS (Tap to retry)')
        return null
      }

      const { latitude, longitude, accuracy } = loc.coords
      setCurrentGps({ latitude, longitude, accuracy, capturedAt: Date.now() })

      // Try backend reverse geocode (which guarantees English via Nominatim)
      let resolved = ''
      try {
        const revRes = await api.get('/admin/settings/reverse-geocode', {
          params: { lat: latitude, lon: longitude },
          timeout: 4000,
        })
        if (revRes.data?.location_name) {
          resolved = revRes.data.location_name
        }
      } catch (err) {
        console.warn('Backend reverse geocode error:', err.message)
      }

      // If backend reverse geocode didn't resolve or returned non-latin, fallback cleanly in English
      if (!resolved || /[\u0900-\u097F]/.test(resolved)) {
        try {
          const rev = await Location.reverseGeocodeAsync({ latitude, longitude })
          if (rev && rev.length > 0) {
            const item = rev[0]
            const parts = [
              item.name || item.street,
              item.district || item.subregion,
              item.city,
              item.region,
            ].filter((p) => p && !/[\u0900-\u097F]/.test(p)) // Strictly filter out any Hindi characters
            resolved = parts.slice(0, 3).join(', ')
          }
        } catch { }
      }

      if (!resolved || /[\u0900-\u097F]/.test(resolved)) {
        resolved = `Lat: ${latitude.toFixed(4)}, Lon: ${longitude.toFixed(4)}`
      }

      setCurrentAddress(resolved)
      return { latitude, longitude, accuracy, location_name: resolved }
    } catch (err) {
      console.warn('GPS acquire error:', err)
      setCurrentAddress('Could not acquire GPS')
      return null
      } finally {
        gpsPromiseRef.current = null
        setLocating(false)
      }
    })()
    gpsPromiseRef.current = task
    return task
  }

  // Haversine distance in meters to configured office with accuracy error deduction
  const getDistanceToOffice = () => {
    if (
      !appSettings?.office_latitude ||
      !appSettings?.office_longitude ||
      !currentGps?.latitude ||
      !currentGps?.longitude
    ) {
      return null
    }
    const R = 6371000
    const dLat = ((appSettings.office_latitude - currentGps.latitude) * Math.PI) / 180
    const dLon = ((appSettings.office_longitude - currentGps.longitude) * Math.PI) / 180
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((currentGps.latitude * Math.PI) / 180) *
      Math.cos((appSettings.office_latitude * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2)
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
    const rawDist = Math.round(R * c)
    const acc = currentGps?.accuracy || 0
    return Math.max(0, rawDist - Math.min(Math.round(acc), 50))
  }

  const getPunchCoordsIfNeeded = async () => {
    const geoOn = Boolean(appSettings?.geofence_enabled)
    const isFresh =
      currentGps?.capturedAt &&
      Date.now() - currentGps.capturedAt < 15000 &&
      (currentGps.accuracy || 999) <= 40
    if (isFresh) return { ...currentGps, location_name: currentAddress }
    const fresh = await acquireGPS()
    if (fresh) return fresh
    if (!geoOn) return { latitude: null, longitude: null, accuracy: null, location_name: currentAddress || 'Office' }
    return null
  }

  const handleMarkIn = async () => {
    if (punchLockRef.current) return
    punchLockRef.current = true
    setPunching(true)
    try {
      const coords = await getPunchCoordsIfNeeded()
      if (!coords) {
        toast.warning('Please enable GPS permission to punch in.', 'Location Required')
        return
      }

      await api.post('/attendance/mark-in', {
        latitude: coords.latitude,
        longitude: coords.longitude,
        accuracy: coords.accuracy,
        location_name: coords.location_name || currentAddress,
      })
      toast.success('Marked IN successfully! Have a productive day.', 'Marked IN')
      fetchDashboardData()
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Could not mark in.', 'Punch In Blocked')
    } finally {
      punchLockRef.current = false
      setPunching(false)
    }
  }

  const handleMarkOut = async () => {
    const ok = await confirm({
      title: 'Confirm Checkout',
      message: 'Are you sure you want to Mark OUT for the day?',
      confirmText: 'Mark OUT',
      cancelText: 'Cancel',
      tone: 'danger',
    })
    if (!ok) return
    if (punchLockRef.current) return
    punchLockRef.current = true
    setPunching(true)
    try {
      const coords = await getPunchCoordsIfNeeded()
      if (!coords) {
        toast.warning('Please enable GPS permission to Mark OUT.', 'Location Required')
        return
      }

      await api.post('/attendance/mark-out', {
        latitude: coords?.latitude,
        longitude: coords?.longitude,
        accuracy: coords?.accuracy,
        location_name: coords?.location_name || currentAddress,
      })
      toast.success('Marked OUT successfully! Rest well.', 'Checkout Complete')
      fetchDashboardData()
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Could not mark out.', 'Checkout Failed')
    } finally {
      punchLockRef.current = false
      setPunching(false)
    }
  }

  const handleStartBreak = async (type) => {
    if (punchLockRef.current) return
    punchLockRef.current = true
    setPunching(true)
    try {
      const coords = appSettings?.geofence_enabled ? await getPunchCoordsIfNeeded() : {}
      if (appSettings?.geofence_enabled && !coords) {
        toast.warning('Please enable GPS permission to start a break.', 'Location Required')
        return
      }
      await api.post('/attendance/break', {
        break_type: type,
        latitude: coords?.latitude ?? null,
        longitude: coords?.longitude ?? null,
        accuracy: coords?.accuracy ?? null,
      })
      toast.success(`Enjoy your ${type === 'lunch' ? 'Lunch' : 'Power'} break!`, 'Break Started')
      fetchDashboardData()
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Could not start break.', 'Break Error')
    } finally {
      punchLockRef.current = false
      setPunching(false)
    }
  }

  const handleEndBreak = async () => {
    if (punchLockRef.current) return
    punchLockRef.current = true
    setPunching(true)
    try {
      const coords = appSettings?.geofence_enabled ? await getPunchCoordsIfNeeded() : {}
      if (appSettings?.geofence_enabled && !coords) {
        toast.warning('Please enable GPS permission to end your break.', 'Location Required')
        return
      }
      await api.post('/attendance/break/end', {
        latitude: coords?.latitude ?? null,
        longitude: coords?.longitude ?? null,
        accuracy: coords?.accuracy ?? null,
      })
      toast.success('Welcome back! Productive time resumed.', 'Break Ended')
      fetchDashboardData()
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Could not end break.', 'Break Error')
    } finally {
      punchLockRef.current = false
      setPunching(false)
    }
  }

  const handleOtIn = async () => {
    if (punchLockRef.current) return
    punchLockRef.current = true
    setPunching(true)
    try {
      await api.post('/attendance/ot-in')
      toast.success('Overtime clock is now running.', 'OT Started')
      fetchDashboardData()
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Could not start OT.', 'OT Error')
    } finally {
      punchLockRef.current = false
      setPunching(false)
    }
  }

  const handleOtOut = async () => {
    if (punchLockRef.current) return
    punchLockRef.current = true
    setPunching(true)
    try {
      await api.post('/attendance/ot-out')
      toast.success('Overtime has been recorded.', 'OT Ended')
      fetchDashboardData()
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Could not end OT.', 'OT Error')
    } finally {
      punchLockRef.current = false
      setPunching(false)
    }
  }

  const formatTimer = (sec) => {
    const h = String(Math.floor(sec / 3600)).padStart(2, '0')
    const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0')
    const s = String(sec % 60).padStart(2, '0')
    return `${h}:${m}:${s}`
  }

  const formatBreakTimer = (sec) => {
    const m = String(Math.floor(sec / 60)).padStart(2, '0')
    const s = String(sec % 60).padStart(2, '0')
    return `${m}:${s}`
  }

  const formatDistance = (m) => {
    if (m === null || m === undefined) return 'Checking...'
    if (m < 1000) return `${m}m`
    return `${(m / 1000).toFixed(2)} km`
  }

  const formatBreakDur = (sec, fallbackMin = 0) => {
    const totalSec = sec > 0 ? sec : (fallbackMin || 0) * 60
    if (totalSec <= 0) return '0m'
    const m = Math.floor(totalSec / 60)
    const s = totalSec % 60
    if (m === 0) return `${s}s`
    return s > 0 ? `${m}m ${s}s` : `${m}m`
  }

  const isClockedIn = !!attData?.attendance?.in_time
  const isClockedOut = !!attData?.attendance?.out_time
  const isOnBreak = Boolean(
    attData?.attendance?.active_break_type || attData?.break_summary?.active_break_type || breakRemainingSec > 0
  )
  const att = attData?.attendance
  const breaksUnlocked = attData?.breaks_unlocked
  const otUnlocked = attData?.ot_unlocked

  const breakSummary = attData?.break_summary || {}
  const breakSlots = breakSummary.slots || {}
  const halfDayMode = breakSummary.half_day_mode || null
  const lunchAllowed = breakSlots.lunch?.allowed !== false
  const power1Allowed = breakSlots.power1?.allowed !== false
  const power2Allowed = breakSlots.power2?.allowed !== false
  const anyBreakAllowed = lunchAllowed || power1Allowed || power2Allowed
  const carryoverSec = breakSummary.carryover_seconds || 0

  // Break used checks & real durations
  const lunchUsed = breakSlots.lunch ? breakSlots.lunch.used : (att?.lunch_minutes || 0) > 0
  const power1Used = breakSlots.power1 ? breakSlots.power1.used : (att?.power1_minutes || 0) > 0
  const power2Used = breakSlots.power2 ? breakSlots.power2.used : (att?.power2_minutes || 0) > 0

  const lunchAvailSec = breakSlots.lunch?.available_seconds ?? ((attData?.settings?.lunch_minutes || appSettings?.lunch_minutes || 30) * 60 + carryoverSec)
  const p1AvailSec = breakSlots.power1?.available_seconds ?? ((attData?.settings?.power1_minutes || appSettings?.power1_minutes || 15) * 60 + carryoverSec)
  const p2AvailSec = breakSlots.power2?.available_seconds ?? ((attData?.settings?.power2_minutes || appSettings?.power2_minutes || 15) * 60 + carryoverSec)

  // Real distance to office
  const dist = getDistanceToOffice()
  const radius = appSettings?.office_radius_meters || 150
  const isGeofenceActive = !!appSettings?.geofence_enabled && appSettings?.office_latitude
  const isInsideFence = dist !== null && dist <= radius

  if (loading && !refreshing) {
    return <HomeSkeleton />
  }

  return (
    <View style={styles.container}>
      {/* 1. Header Navigation Bar — Clean, Auto-Refreshing, No Clutter */}
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.avatarWrap} onPress={() => onNavigate('Profile')} activeOpacity={0.8}>
          {user?.profile_image ? (
            <Image
              source={{ uri: resolveUploadUrl(user.profile_image, getBaseUrl()) }}
              style={[styles.avatar, { borderWidth: 1.5, borderColor: '#C7D2FE' }]}
            />
          ) : (
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>
                {(user?.user_name || user?.login_user_name || 'U').substring(0, 2).toUpperCase()}
              </Text>
            </View>
          )}
        </TouchableOpacity>

        {/* Real Nerditia Logo & Wordmark — 100% Clear & Centered */}
        <View style={styles.brandRow}>
          <Image
            source={require('../../assets/logo-icon.png')}
            style={styles.brandIconImg}
          />
          <Text style={styles.brandTitleText}>NERDITIA</Text>
        </View>

        {/* Notification Bell Button (opens NotificationScreen) */}
        <TouchableOpacity
          style={styles.notifBellBtn}
          onPress={() => onNavigate('Notifications')}
          activeOpacity={0.8}
        >
          <Ionicons name="notifications-outline" size={21} color="#0F172A" />
          {unreadNotifs > 0 && (
            <View style={styles.notifBadge}>
              <Text style={styles.notifBadgeText}>
                {unreadNotifs > 99 ? '99+' : unreadNotifs}
              </Text>
            </View>
          )}
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true)
              fetchDashboardData()
              if (!isAdmin) acquireGPS()
            }}
          />
        }
      >
        {/* Compact Welcome Profile Bar */}
        <View style={styles.profileCard}>
          <View style={styles.profileCardLeft}>
            <Text style={styles.greetingText} numberOfLines={1}>
              Welcome back,{' '}
              <Text style={styles.profileNameText}>
                {user?.user_name || user?.login_user_name || 'Team Member'}
              </Text>
            </Text>
          </View>
          <View style={styles.designationPill}>
            <Ionicons name="briefcase-outline" size={11} color="#4F46E5" />
            <Text style={styles.designationPillText} numberOfLines={1}>
              {isAdmin ? 'Master Admin' : isHR ? 'HR Manager' : isManager ? 'Manager' : user?.designation || 'Employee'}
            </Text>
          </View>
        </View>

        {/* Role-Based Single-Line Overview Metrics */}
        {(hasPermission('manage_leaves', true) || hasPermission('view_break_queue', true) || hasPermission('manage_petty_cash', true) || hasPermission('view_eod_reports', true)) ? (
          <View style={styles.metricsRow}>
            {hasPermission('manage_leaves', true) && (
              <TouchableOpacity
                style={[styles.metricTile, { backgroundColor: '#EEF2FF', borderColor: '#C7D2FE' }]}
                onPress={() => onNavigate('Leave')}
                activeOpacity={0.8}
              >
                <View style={styles.metricCardTop}>
                  <Text style={[styles.metricValue, { color: '#4338CA' }]} numberOfLines={1} adjustsFontSizeToFit>
                    {dashboardSummary?.pending_leaves_count ?? 0}
                  </Text>
                  <Ionicons name="airplane" size={13} color="#6366F1" />
                </View>
                <Text style={styles.metricLabel} numberOfLines={1} adjustsFontSizeToFit>Leaves</Text>
              </TouchableOpacity>
            )}

            {hasPermission('view_break_queue', true) && (
              <TouchableOpacity
                style={[styles.metricTile, { backgroundColor: '#FEF3C7', borderColor: '#FDE68A' }]}
                onPress={() => onNavigate('BreakQueue')}
                activeOpacity={0.8}
              >
                <View style={styles.metricCardTop}>
                  <Text style={[styles.metricValue, { color: '#B45309' }]} numberOfLines={1} adjustsFontSizeToFit>
                    {onBreakCount}
                  </Text>
                  <Ionicons name="cafe" size={13} color="#D97706" />
                </View>
                <Text style={styles.metricLabel} numberOfLines={1} adjustsFontSizeToFit>On Break</Text>
              </TouchableOpacity>
            )}

            {hasPermission('manage_petty_cash', true) && (
              <TouchableOpacity
                style={[styles.metricTile, { backgroundColor: '#F0FDF4', borderColor: '#BBF7D0' }]}
                onPress={() => onNavigate('Expenses')}
                activeOpacity={0.8}
              >
                <View style={styles.metricCardTop}>
                  <Text style={[styles.metricValue, { color: '#15803D' }]} numberOfLines={1} adjustsFontSizeToFit>
                    {dashboardSummary?.pending_petty_cash_count ?? 0}
                  </Text>
                  <Ionicons name="wallet" size={13} color="#16A34A" />
                </View>
                <Text style={styles.metricLabel} numberOfLines={1} adjustsFontSizeToFit>Petty Cash</Text>
              </TouchableOpacity>
            )}

            {hasPermission('view_eod_reports', true) && (
              <TouchableOpacity
                style={[styles.metricTile, { backgroundColor: '#F3E8FF', borderColor: '#E9D5FF' }]}
                onPress={() => onNavigate('EOD')}
                activeOpacity={0.8}
              >
                <View style={styles.metricCardTop}>
                  <Text style={[styles.metricValue, { color: '#7E22CE' }]} numberOfLines={1} adjustsFontSizeToFit>
                    {dashboardSummary?.today_eods_count ?? 0}
                  </Text>
                  <Ionicons name="document-text" size={13} color="#9333EA" />
                </View>
                <Text style={styles.metricLabel} numberOfLines={1} adjustsFontSizeToFit>EODs</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          <View style={styles.metricsRow}>
            <TouchableOpacity
              style={[styles.metricTile, { backgroundColor: '#EEF2FF', borderColor: '#C7D2FE' }]}
              onPress={() => onNavigate('Leave')}
              activeOpacity={0.8}
            >
              <View style={styles.metricCardTop}>
                <Text style={[styles.metricValue, { color: '#4338CA' }]} numberOfLines={1} adjustsFontSizeToFit>
                  {user?.paid_leave_balance ?? 0}d
                </Text>
                <Ionicons name="airplane" size={14} color="#6366F1" />
              </View>
              <Text style={styles.metricLabel} numberOfLines={1} adjustsFontSizeToFit>Leave Balance</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.metricTile,
                dashboardSummary?.my_eod_submitted_today
                  ? { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' }
                  : { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' },
              ]}
              onPress={() => onNavigate('EOD')}
              activeOpacity={0.8}
            >
              <View style={styles.metricCardTop}>
                <Text
                  style={[
                    styles.metricValue,
                    { color: dashboardSummary?.my_eod_submitted_today ? '#047857' : '#B45309' },
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {dashboardSummary?.my_eod_submitted_today ? 'Submitted ✓' : 'Pending'}
                </Text>
                <Ionicons
                  name="document-text"
                  size={14}
                  color={dashboardSummary?.my_eod_submitted_today ? '#059669' : '#D97706'}
                />
              </View>
              <Text style={styles.metricLabel} numberOfLines={1} adjustsFontSizeToFit>Today's EOD</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.metricTile, { backgroundColor: '#F3E8FF', borderColor: '#E9D5FF' }]}
              onPress={() => onNavigate('Tasks')}
              activeOpacity={0.8}
            >
              <View style={styles.metricCardTop}>
                <Text style={[styles.metricValue, { color: '#7E22CE' }]} numberOfLines={1} adjustsFontSizeToFit>
                  View
                </Text>
                <Ionicons name="checkbox" size={14} color="#9333EA" />
              </View>
              <Text style={styles.metricLabel} numberOfLines={1} adjustsFontSizeToFit>My Tasks</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* 2. Primary Attendance Hero Card (Strictly for Employees / Staff - Master Admin does not punch) */}
        {!isAdmin && (
          <View style={styles.heroCard}>
            <View style={styles.heroTop}>
              <View style={styles.heroStats}>
                <Text style={styles.heroStatLine}>
                  Shift:{' '}
                  <Text style={styles.statValWhite}>
                    {appSettings?.check_in_time || '09:30'} - {appSettings?.check_out_time || '18:30'}
                  </Text>
                </Text>
                <Text style={styles.heroStatLine}>
                  Target:{' '}
                  <Text style={styles.statValWhite}>
                    {appSettings?.total_productive_hours || 8.0} hrs
                  </Text>
                </Text>
                {isClockedIn && !isClockedOut && (
                  <Text style={styles.heroStatLine}>
                    Worked:{' '}
                    <Text style={[styles.statValWhite, { color: '#6EE7B7' }]}>
                      {formatTimer(workingSeconds)}
                    </Text>
                  </Text>
                )}
              </View>

              {/* Primary Action Buttons (Mark IN / Mark OUT) */}
              <View style={styles.heroActionBtns}>
                {punching ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : !isClockedIn ? (
                  <TouchableOpacity
                    style={[styles.punchBtn, styles.checkInBtn]}
                    onPress={handleMarkIn}
                    activeOpacity={0.85}
                  >
                    <Ionicons name="finger-print" size={17} color="#FFFFFF" style={{ marginRight: 5 }} />
                    <Text style={styles.punchBtnText}>Mark IN</Text>
                  </TouchableOpacity>
                ) : !isClockedOut ? (
                  <TouchableOpacity
                    style={[styles.punchBtn, styles.checkOutBtn]}
                    onPress={handleMarkOut}
                    activeOpacity={0.85}
                  >
                    <Ionicons name="log-out-outline" size={15} color="#FFFFFF" style={{ marginRight: 4 }} />
                    <Text style={styles.punchBtnText}>Mark OUT</Text>
                  </TouchableOpacity>
                ) : (
                  <View style={styles.checkedOutPill}>
                    <Text style={styles.checkedOutText}>Checked Out ✓</Text>
                  </View>
                )}
              </View>
            </View>

            {/* Break Status Bar — Live countdown, used badges, inline break buttons (matches web AttendanceBar) */}
            {isClockedIn && !isClockedOut && (
              <View style={styles.breakStatusBar}>
                {breakRemainingSec > 0 ? (
                  /* Active Break — End Break button with live countdown */
                  <View style={styles.breakActiveRow}>
                    <View style={styles.breakActiveBadge}>
                      <Ionicons name="cafe" size={13} color="#D97706" />
                      <Text style={styles.breakActiveText}>Break Active: {formatBreakTimer(breakRemainingSec)}</Text>
                    </View>
                    <TouchableOpacity
                      style={styles.endBreakInlineBtn}
                      onPress={handleEndBreak}
                      disabled={punching}
                      activeOpacity={0.85}
                    >
                      <Text style={styles.endBreakInlineText}>End Active Break ({formatBreakTimer(breakRemainingSec)})</Text>
                    </TouchableOpacity>
                  </View>
                ) : !anyBreakAllowed ? (
                  <View style={[styles.breakActiveBadge, { backgroundColor: '#F1F5F9' }]}>
                    <Ionicons name="ban" size={13} color="#64748B" />
                    <Text style={[styles.breakActiveText, { color: '#475569' }]}>
                      Half-Day Shift: No breaks allowed
                    </Text>
                  </View>
                ) : (
                  /* No active break — Show individual break buttons with used/unused state */
                  <View style={styles.breakButtonsRow}>
                    {/* Lunch Break */}
                    {lunchAllowed && (
                      <TouchableOpacity
                        style={[
                          styles.breakInlineBtn,
                          lunchUsed ? styles.breakUsedBtn : styles.breakAvailBtn,
                          (!breaksUnlocked || lunchUsed) && styles.breakDisabledBtn,
                        ]}
                        onPress={() => handleStartBreak('lunch')}
                        disabled={punching || !breaksUnlocked || lunchUsed}
                        activeOpacity={0.8}
                      >
                        <Ionicons
                          name="restaurant"
                          size={13}
                          color={lunchUsed ? '#15803D' : breaksUnlocked ? '#D97706' : '#94A3B8'}
                        />
                        <Text style={[
                          styles.breakInlineBtnText,
                          lunchUsed ? styles.breakUsedText : breaksUnlocked ? styles.breakAvailText : styles.breakLockedText,
                        ]}>
                          {lunchUsed
                            ? `Lunch (${formatBreakDur(breakSlots.lunch?.used_seconds || 0, att?.lunch_minutes)}) ✓`
                            : `Lunch (${formatBreakDur(lunchAvailSec)})`}
                        </Text>
                      </TouchableOpacity>
                    )}

                    {/* Power Break 1 */}
                    {power1Allowed && (
                      <TouchableOpacity
                        style={[
                          styles.breakInlineBtn,
                          power1Used ? styles.breakUsedBtn : styles.breakAvailBtn,
                          (!breaksUnlocked || power1Used) && styles.breakDisabledBtn,
                        ]}
                        onPress={() => handleStartBreak('power1')}
                        disabled={punching || !breaksUnlocked || power1Used}
                        activeOpacity={0.8}
                      >
                        <Ionicons
                          name="cafe"
                          size={13}
                          color={power1Used ? '#15803D' : breaksUnlocked ? '#4F46E5' : '#94A3B8'}
                        />
                        <Text style={[
                          styles.breakInlineBtnText,
                          power1Used ? styles.breakUsedText : breaksUnlocked ? styles.breakAvailText : styles.breakLockedText,
                        ]}>
                          {power1Used
                            ? `P1 (${formatBreakDur(breakSlots.power1?.used_seconds || 0, att?.power1_minutes)}) ✓`
                            : `P1 (${formatBreakDur(p1AvailSec)})`}
                        </Text>
                      </TouchableOpacity>
                    )}

                    {/* Power Break 2 */}
                    {power2Allowed && (
                      <TouchableOpacity
                        style={[
                          styles.breakInlineBtn,
                          power2Used ? styles.breakUsedBtn : styles.breakAvailBtn,
                          (!breaksUnlocked || power2Used) && styles.breakDisabledBtn,
                        ]}
                        onPress={() => handleStartBreak('power2')}
                        disabled={punching || !breaksUnlocked || power2Used}
                        activeOpacity={0.8}
                      >
                        <Ionicons
                          name="flash"
                          size={13}
                          color={power2Used ? '#15803D' : breaksUnlocked ? '#0EA5E9' : '#94A3B8'}
                        />
                        <Text style={[
                          styles.breakInlineBtnText,
                          power2Used ? styles.breakUsedText : breaksUnlocked ? styles.breakAvailText : styles.breakLockedText,
                        ]}>
                          {power2Used
                            ? `P2 (${formatBreakDur(breakSlots.power2?.used_seconds || 0, att?.power2_minutes)}) ✓`
                            : `P2 (${formatBreakDur(p2AvailSec)})`}
                        </Text>
                      </TouchableOpacity>
                    )}
                    {halfDayMode && (
                      <Text style={{ fontSize: 11, color: '#0369A1', fontWeight: '600', width: '100%' }}>
                        Half-Day Allowed: {(breakSummary.allowed_breaks || []).map((b) => (b === 'lunch' ? 'Lunch' : b === 'power1' ? 'Power 1' : 'Power 2')).join(', ')} (not deducted)
                      </Text>
                    )}
                  </View>
                )}

                {/* Break unlock reason if locked */}
                {!breaksUnlocked && breakRemainingSec <= 0 && (
                  <Text style={styles.breakUnlockReason}>
                    🔒 {attData?.break_unlock_reason || 'Breaks are currently locked'}
                  </Text>
                )}
              </View>
            )}

            {/* OT Controls Bar — matches web OT IN / OT OUT / OT Completed */}
            {isClockedIn && (
              <View style={styles.otBar}>
                {!att?.ot_in && (
                  <TouchableOpacity
                    style={[
                      styles.otBtn,
                      otUnlocked ? styles.otBtnActive : styles.otBtnLocked,
                    ]}
                    onPress={handleOtIn}
                    disabled={punching || !otUnlocked}
                    activeOpacity={0.85}
                  >
                    <Ionicons name="time" size={14} color={otUnlocked ? '#FFFFFF' : '#94A3B8'} />
                    <Text style={[styles.otBtnText, !otUnlocked && { color: '#94A3B8' }]}>
                      OT IN{' '}
                      {!otUnlocked && attData?.ot_unlock_at
                        ? `(Unlocks ${new Date(attData.ot_unlock_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })})`
                        : ''}
                    </Text>
                  </TouchableOpacity>
                )}
                {att?.ot_in && !att?.ot_out && (
                  <TouchableOpacity
                    style={[styles.otBtn, styles.otBtnOut]}
                    onPress={handleOtOut}
                    disabled={punching}
                    activeOpacity={0.85}
                  >
                    <Ionicons name="stop-circle" size={14} color="#FFFFFF" />
                    <Text style={styles.otBtnText}>OT OUT</Text>
                  </TouchableOpacity>
                )}
                {att?.ot_out && (
                  <View style={styles.otCompletedBadge}>
                    <Ionicons name="checkmark-circle" size={14} color="#059669" />
                    <Text style={styles.otCompletedText}>OT Completed: {att.total_ot_hours || '0.00'} hrs</Text>
                  </View>
                )}
              </View>
            )}

            {/* Bottom GPS Location Strip */}
            <View style={styles.heroLocationStrip}>
              <View style={styles.locationInfoLeft}>
                <Ionicons
                  name={isInsideFence ? 'checkmark-circle' : 'location'}
                  size={16}
                  color={isInsideFence ? '#34D399' : '#FCD34D'}
                  style={{ marginRight: 6 }}
                />
                <View style={{ flex: 1 }}>
                  <Text style={styles.locationTitle} numberOfLines={1}>
                    {locating ? 'Acquiring GPS...' : currentAddress || 'Capturing location...'}
                  </Text>
                </View>
              </View>
            </View>
          </View>
        )}

        <DailyAttendanceSummaryCard showEmployees={false} onNavigate={onNavigate} />

        {/* 3. Role-Based Action Grids */}
        {isAdmin ? (
    <>
      <View style={styles.gridSectionHeader}>
        <Text style={styles.gridSectionTitle}>Master Admin Controls</Text>
        <Text style={styles.gridSectionSub}>Full operational tools &amp; enterprise management</Text>
      </View>
      <View style={styles.gridContainer}>
        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('AdminAttendance')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#FEF3C7' }]}>
            <Ionicons name="time" size={24} color="#D97706" />
          </View>
          <Text style={styles.cardTitle}>Manage Attendance</Text>
          <Text style={styles.cardSubtitle}>Daily Logs &amp; Edits</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('Leave')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#EFF6FF' }]}>
            <Ionicons name="airplane" size={24} color="#2563EB" />
          </View>
          <Text style={styles.cardTitle}>Leave Approvals</Text>
          <Text style={styles.cardSubtitle}>Review &amp; Approve</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('BreakQueue')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#FFFBEB' }]}>
            <Ionicons name="cafe" size={24} color="#F59E0B" />
          </View>
          <Text style={styles.cardTitle}>Live Break Queue</Text>
          <Text style={styles.cardSubtitle}>Real-time Monitoring</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('MissedPunch')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#FFF7ED' }]}>
            <Ionicons name="alert-circle" size={24} color="#EA580C" />
          </View>
          <Text style={styles.cardTitle}>Missed Punch</Text>
          <Text style={styles.cardSubtitle}>Queue &amp; Warnings</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('Tasks')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#EFF6FF' }]}>
            <Ionicons name="checkbox" size={24} color="#3B82F6" />
          </View>
          <Text style={styles.cardTitle}>Tasks</Text>
          <Text style={styles.cardSubtitle}>All Assignments</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('EOD')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#F3E8FF' }]}>
            <Ionicons name="document-text" size={24} color="#9333EA" />
          </View>
          <Text style={styles.cardTitle}>All EOD Reports</Text>
          <Text style={styles.cardSubtitle}>Company Daily Logs</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('SalaryReport')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#ECFDF5' }]}>
            <Ionicons name="cash" size={24} color="#059669" />
          </View>
          <Text style={styles.cardTitle}>Salary Report</Text>
          <Text style={styles.cardSubtitle}>Payroll &amp; Net Payable</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('Performance')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#ECFDF5' }]}>
            <Ionicons name="stats-chart" size={24} color="#059669" />
          </View>
          <Text style={styles.cardTitle}>Performance Check</Text>
          <Text style={styles.cardSubtitle}>Leaves, Breaks &amp; EOD</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('UserManage')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#EEF2FF' }]}>
            <Ionicons name="people" size={24} color="#4F46E5" />
          </View>
          <Text style={styles.cardTitle}>Staff Directory</Text>
          <Text style={styles.cardSubtitle}>Manage &amp; Add Users</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('Expenses')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#F0FDF4' }]}>
            <Ionicons name="wallet" size={24} color="#15803D" />
          </View>
          <Text style={styles.cardTitle}>Petty Cash</Text>
          <Text style={styles.cardSubtitle}>Ledger &amp; Approvals</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('Holidays')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#FEF2F2' }]}>
            <Ionicons name="gift" size={24} color="#DC2626" />
          </View>
          <Text style={styles.cardTitle}>Holidays</Text>
          <Text style={styles.cardSubtitle}>Company Offs</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('AdminSettings')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#E0F2FE' }]}>
            <Ionicons name="settings" size={24} color="#0284C7" />
          </View>
          <Text style={styles.cardTitle}>Office Settings</Text>
          <Text style={styles.cardSubtitle}>GPS &amp; Geofence Rules</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('HRPermissions')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#F5F3FF' }]}>
            <Ionicons name="shield-checkmark" size={24} color="#7C3AED" />
          </View>
          <Text style={styles.cardTitle}>HR Permissions</Text>
          <Text style={styles.cardSubtitle}>Feature Access Rules</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('AuditLogs')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#F1F5F9' }]}>
            <Ionicons name="time-outline" size={24} color="#334155" />
          </View>
          <Text style={styles.cardTitle}>Activity Log</Text>
          <Text style={styles.cardSubtitle}>Admin Audit Trail</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('Profile')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#F1F5F9' }]}>
            <Ionicons name="person" size={24} color="#475569" />
          </View>
          <Text style={styles.cardTitle}>My Profile</Text>
          <Text style={styles.cardSubtitle}>Account &amp; Security</Text>
        </TouchableOpacity>
      </View>
    </>
  ) : isHR ? (
    <>
      <View style={styles.gridSectionHeader}>
        <Text style={styles.gridSectionTitle}>HR Operations</Text>
        <Text style={styles.gridSectionSub}>Staff, leaves, break queue &amp; daily tracking</Text>
      </View>
      <View style={styles.gridContainer}>
        {hasPermission('view_other_attendance') && (
          <TouchableOpacity
            style={styles.card}
            onPress={() => onNavigate('AdminAttendance')}
            activeOpacity={0.75}
          >
            <View style={[styles.cardIconWrap, { backgroundColor: '#FEF3C7' }]}>
              <Ionicons name="time" size={24} color="#D97706" />
            </View>
            <Text style={styles.cardTitle}>Team Attendance</Text>
            <Text style={styles.cardSubtitle}>Logs &amp; Grid</Text>
          </TouchableOpacity>
        )}

        {hasPermission('manage_leaves') && (
          <TouchableOpacity
            style={styles.card}
            onPress={() => onNavigate('Leave')}
            activeOpacity={0.75}
          >
            <View style={[styles.cardIconWrap, { backgroundColor: '#EFF6FF' }]}>
              <Ionicons name="airplane" size={24} color="#2563EB" />
            </View>
            <Text style={styles.cardTitle}>Leave Approvals</Text>
            <Text style={styles.cardSubtitle}>Review &amp; Approve</Text>
          </TouchableOpacity>
        )}

        {hasPermission('view_break_queue') && (
          <TouchableOpacity
            style={styles.card}
            onPress={() => onNavigate('BreakQueue')}
            activeOpacity={0.75}
          >
            <View style={[styles.cardIconWrap, { backgroundColor: '#FFFBEB' }]}>
              <Ionicons name="cafe" size={24} color="#F59E0B" />
            </View>
            <Text style={styles.cardTitle}>Live Break Queue</Text>
            <Text style={styles.cardSubtitle}>Active Break Monitor</Text>
          </TouchableOpacity>
        )}

        {hasPermission('manage_missed_punch') && (
          <TouchableOpacity
            style={styles.card}
            onPress={() => onNavigate('MissedPunch')}
            activeOpacity={0.75}
          >
            <View style={[styles.cardIconWrap, { backgroundColor: '#FFF7ED' }]}>
              <Ionicons name="alert-circle" size={24} color="#EA580C" />
            </View>
            <Text style={styles.cardTitle}>Missed Punch</Text>
            <Text style={styles.cardSubtitle}>Queue &amp; Warnings</Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('Tasks')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#EFF6FF' }]}>
            <Ionicons name="checkbox" size={24} color="#3B82F6" />
          </View>
          <Text style={styles.cardTitle}>{hasPermission('manage_tasks') ? 'Team Tasks' : 'My Tasks'}</Text>
          <Text style={styles.cardSubtitle}>{hasPermission('manage_tasks') ? 'Assign & Track' : 'Assignments'}</Text>
        </TouchableOpacity>

        {hasPermission('view_eod_reports') ? (
          <TouchableOpacity
            style={styles.card}
            onPress={() => onNavigate('EOD')}
            activeOpacity={0.75}
          >
            <View style={[styles.cardIconWrap, { backgroundColor: '#F3E8FF' }]}>
              <Ionicons name="document-text" size={24} color="#9333EA" />
            </View>
            <Text style={styles.cardTitle}>All EOD Reports</Text>
            <Text style={styles.cardSubtitle}>Team Daily Reports</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={styles.card}
            onPress={() => onNavigate('EOD')}
            activeOpacity={0.75}
          >
            <View style={[styles.cardIconWrap, { backgroundColor: '#F3E8FF' }]}>
              <Ionicons name="document-text" size={24} color="#9333EA" />
            </View>
            <Text style={styles.cardTitle}>My EOD</Text>
            <Text style={styles.cardSubtitle}>Submit Daily Log</Text>
          </TouchableOpacity>
        )}

        {hasPermission('view_salary_report') && (
          <TouchableOpacity
            style={styles.card}
            onPress={() => onNavigate('SalaryReport')}
            activeOpacity={0.75}
          >
            <View style={[styles.cardIconWrap, { backgroundColor: '#ECFDF5' }]}>
              <Ionicons name="cash" size={24} color="#059669" />
            </View>
            <Text style={styles.cardTitle}>Salary Report</Text>
            <Text style={styles.cardSubtitle}>Payroll &amp; Net Payable</Text>
          </TouchableOpacity>
        )}

        {hasPermission('view_hr_performance') && (
          <TouchableOpacity
            style={styles.card}
            onPress={() => onNavigate('Performance')}
            activeOpacity={0.75}
          >
            <View style={[styles.cardIconWrap, { backgroundColor: '#ECFDF5' }]}>
              <Ionicons name="stats-chart" size={24} color="#059669" />
            </View>
            <Text style={styles.cardTitle}>Performance Check</Text>
            <Text style={styles.cardSubtitle}>Leaves &amp; Breaks</Text>
          </TouchableOpacity>
        )}

        {(hasPermission('manage_users') || hasPermission('view_employee_salary_fields') || hasPermission('manage_user_policies')) && (
          <TouchableOpacity
            style={styles.card}
            onPress={() => onNavigate('UserManage')}
            activeOpacity={0.75}
          >
            <View style={[styles.cardIconWrap, { backgroundColor: '#EEF2FF' }]}>
              <Ionicons name="people" size={24} color="#4F46E5" />
            </View>
            <Text style={styles.cardTitle}>Staff Directory</Text>
            <Text style={styles.cardSubtitle}>Manage &amp; Add Users</Text>
          </TouchableOpacity>
        )}

        {hasPermission('manage_petty_cash') ? (
          <TouchableOpacity
            style={styles.card}
            onPress={() => onNavigate('Expenses')}
            activeOpacity={0.75}
          >
            <View style={[styles.cardIconWrap, { backgroundColor: '#F0FDF4' }]}>
              <Ionicons name="wallet" size={24} color="#15803D" />
            </View>
            <Text style={styles.cardTitle}>Petty Cash</Text>
            <Text style={styles.cardSubtitle}>Review Claims</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={styles.card}
            onPress={() => onNavigate('Expenses')}
            activeOpacity={0.75}
          >
            <View style={[styles.cardIconWrap, { backgroundColor: '#F0FDF4' }]}>
              <Ionicons name="wallet" size={24} color="#15803D" />
            </View>
            <Text style={styles.cardTitle}>My Petty Cash</Text>
            <Text style={styles.cardSubtitle}>Personal Claims</Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('Attendance')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#ECFDF5' }]}>
            <Ionicons name="calendar" size={24} color="#059669" />
          </View>
          <Text style={styles.cardTitle}>My Attendance</Text>
          <Text style={styles.cardSubtitle}>Personal Timesheet</Text>
        </TouchableOpacity>

        {hasPermission('manage_leaves') && (
          <TouchableOpacity
            style={styles.card}
            onPress={() => onNavigate('Holidays')}
            activeOpacity={0.75}
          >
            <View style={[styles.cardIconWrap, { backgroundColor: '#FEF2F2' }]}>
              <Ionicons name="gift" size={24} color="#DC2626" />
            </View>
            <Text style={styles.cardTitle}>Holidays</Text>
            <Text style={styles.cardSubtitle}>Company Offs</Text>
          </TouchableOpacity>
        )}

        {hasPermission('access_office_settings') && (
          <TouchableOpacity
            style={styles.card}
            onPress={() => onNavigate('AdminSettings')}
            activeOpacity={0.75}
          >
            <View style={[styles.cardIconWrap, { backgroundColor: '#E0F2FE' }]}>
              <Ionicons name="settings" size={24} color="#0284C7" />
            </View>
            <Text style={styles.cardTitle}>Office Settings</Text>
            <Text style={styles.cardSubtitle}>Shift &amp; Break Rules</Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('Profile')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#F1F5F9' }]}>
            <Ionicons name="person" size={24} color="#475569" />
          </View>
          <Text style={styles.cardTitle}>My Profile</Text>
          <Text style={styles.cardSubtitle}>Account &amp; Security</Text>
        </TouchableOpacity>
      </View>
    </>
  ) : isManager ? (
    <>
      <View style={styles.gridSectionHeader}>
        <Text style={styles.gridSectionTitle}>Manager Controls</Text>
        <Text style={styles.gridSectionSub}>Team oversight, tasks, breaks &amp; personal workspace</Text>
      </View>
      <View style={styles.gridContainer}>
        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('Tasks')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#EFF6FF' }]}>
            <Ionicons name="checkbox" size={24} color="#2563EB" />
          </View>
          <Text style={styles.cardTitle}>Team Tasks</Text>
          <Text style={styles.cardSubtitle}>Assign &amp; Review</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('BreakQueue')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#FFFBEB' }]}>
            <Ionicons name="cafe" size={24} color="#F59E0B" />
          </View>
          <Text style={styles.cardTitle}>Live Break Queue</Text>
          <Text style={styles.cardSubtitle}>Monitor Staff Breaks</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('EOD')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#F3E8FF' }]}>
            <Ionicons name="document-text" size={24} color="#9333EA" />
          </View>
          <Text style={styles.cardTitle}>EOD Reports</Text>
          <Text style={styles.cardSubtitle}>Team &amp; My EOD</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('UserManage')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#EEF2FF' }]}>
            <Ionicons name="people" size={24} color="#4F46E5" />
          </View>
          <Text style={styles.cardTitle}>Staff Directory</Text>
          <Text style={styles.cardSubtitle}>Manage Team</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('Attendance')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#ECFDF5' }]}>
            <Ionicons name="calendar" size={24} color="#059669" />
          </View>
          <Text style={styles.cardTitle}>My Attendance</Text>
          <Text style={styles.cardSubtitle}>Monthly Salary Log</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('Leave')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#DCFCE7' }]}>
            <Ionicons name="airplane" size={24} color="#10B981" />
          </View>
          <Text style={styles.cardTitle}>My Leaves</Text>
          <Text style={styles.cardSubtitle}>Apply &amp; Balance</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('Holidays')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#FEF3C7' }]}>
            <Ionicons name="gift" size={24} color="#D97706" />
          </View>
          <Text style={styles.cardTitle}>Holidays</Text>
          <Text style={styles.cardSubtitle}>Company Offs</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('Expenses')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#E0F2FE' }]}>
            <Ionicons name="cash" size={24} color="#0284C7" />
          </View>
          <Text style={styles.cardTitle}>Petty Cash</Text>
          <Text style={styles.cardSubtitle}>Claims &amp; Float</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('MissedPunch')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#FFF7ED' }]}>
            <Ionicons name="alert-circle" size={24} color="#EA580C" />
          </View>
          <Text style={styles.cardTitle}>Missed Punches</Text>
          <Text style={styles.cardSubtitle}>Warnings &amp; Fixes</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('Profile')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#F1F5F9' }]}>
            <Ionicons name="person" size={24} color="#475569" />
          </View>
          <Text style={styles.cardTitle}>My Profile</Text>
          <Text style={styles.cardSubtitle}>Account &amp; Security</Text>
        </TouchableOpacity>
      </View>
    </>
  ) : (
    <>
      <View style={styles.gridSectionHeader}>
        <Text style={styles.gridSectionTitle}>My Workspace</Text>
        <Text style={styles.gridSectionSub}>Daily tasks, attendance &amp; personal reports</Text>
      </View>
      <View style={styles.gridContainer}>
        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('Attendance')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#EEF2FF' }]}>
            <Ionicons name="calendar" size={24} color="#4F46E5" />
          </View>
          <Text style={styles.cardTitle}>My Attendance</Text>
          <Text style={styles.cardSubtitle}>History &amp; Timesheets</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('Tasks')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#EFF6FF' }]}>
            <Ionicons name="checkbox" size={24} color="#2563EB" />
          </View>
          <Text style={styles.cardTitle}>My Tasks</Text>
          <Text style={styles.cardSubtitle}>Daily Assignments</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('EOD')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#F3E8FF' }]}>
            <Ionicons name="document-text" size={24} color="#9333EA" />
          </View>
          <Text style={styles.cardTitle}>EOD Reports</Text>
          <Text style={styles.cardSubtitle}>Submit Daily Report</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('BreakQueue')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#FFFBEB' }]}>
            <Ionicons name="cafe" size={24} color="#F59E0B" />
          </View>
          <Text style={styles.cardTitle}>My Break Log</Text>
          <Text style={styles.cardSubtitle}>Today's Break Details</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('Leave')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#ECFDF5' }]}>
            <Ionicons name="airplane" size={24} color="#10B981" />
          </View>
          <Text style={styles.cardTitle}>My Leaves</Text>
          <Text style={styles.cardSubtitle}>Apply &amp; Balance</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('MissedPunch')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#FFF7ED' }]}>
            <Ionicons name="alert-circle" size={24} color="#EA580C" />
          </View>
          <Text style={styles.cardTitle}>Missed Punches</Text>
          <Text style={styles.cardSubtitle}>Warnings &amp; Fixes</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('Expenses')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#E0F2FE' }]}>
            <Ionicons name="cash" size={24} color="#0284C7" />
          </View>
          <Text style={styles.cardTitle}>Petty Cash</Text>
          <Text style={styles.cardSubtitle}>Requests &amp; Claims</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('Holidays')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#FEF3C7' }]}>
            <Ionicons name="gift" size={24} color="#D97706" />
          </View>
          <Text style={styles.cardTitle}>Holidays</Text>
          <Text style={styles.cardSubtitle}>Upcoming Offs</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('UserManage')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#FEE2E2' }]}>
            <Ionicons name="people" size={24} color="#DC2626" />
          </View>
          <Text style={styles.cardTitle}>Team Directory</Text>
          <Text style={styles.cardSubtitle}>Colleagues &amp; Staff</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.card}
          onPress={() => onNavigate('Profile')}
          activeOpacity={0.75}
        >
          <View style={[styles.cardIconWrap, { backgroundColor: '#F1F5F9' }]}>
            <Ionicons name="person" size={24} color="#475569" />
          </View>
          <Text style={styles.cardTitle}>My Profile</Text>
          <Text style={styles.cardSubtitle}>Account &amp; Security</Text>
        </TouchableOpacity>
      </View>
    </>
  )
}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 48,
    paddingBottom: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  avatarWrap: {
    padding: 2,
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#EEF2FF',
    borderWidth: 1.5,
    borderColor: '#C7D2FE',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#4F46E5',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandIconImg: {
    width: 26,
    height: 26,
    resizeMode: 'contain',
    marginRight: 7,
  },
  brandTitleText: {
    fontSize: 18,
    fontWeight: '900',
    color: '#0F172A',
    letterSpacing: 1.2,
  },
  headerSpacer: {
    width: 38,
  },
  notifBellBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  notifBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: '#EF4444',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  notifBadgeText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '800',
  },
  scrollContent: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 32,
  },
  profileCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  profileCardLeft: {
    flex: 1,
  },
  greetingText: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '600',
  },
  profileNameText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  designationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#C7D2FE',
    maxWidth: 135,
  },
  designationPillText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#4F46E5',
  },
  heroCard: {
    backgroundColor: '#4338CA',
    borderRadius: 16,
    overflow: 'hidden',
    marginBottom: 14,
    shadowColor: '#4338CA',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    paddingBottom: 14,
  },
  heroStats: {
    flex: 1,
    gap: 5,
  },
  heroStatLine: {
    color: 'rgba(255, 255, 255, 0.8)',
    fontSize: 12.5,
    fontWeight: '500',
  },
  statValWhite: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  heroActionBtns: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  punchBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
    elevation: 2,
  },
  checkInBtn: {
    backgroundColor: '#10B981',
  },
  breakBtn: {
    backgroundColor: '#F59E0B',
  },
  endBreakBtn: {
    backgroundColor: '#EC4899',
  },
  checkOutBtn: {
    backgroundColor: '#EF4444',
  },
  punchBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
  checkedOutPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  checkedOutText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },

  /* ---- Break Status Bar (matches web AttendanceBar) ---- */
  breakStatusBar: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.1)',
  },
  breakActiveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  breakActiveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(251, 191, 36, 0.2)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  breakActiveText: {
    color: '#FCD34D',
    fontSize: 11,
    fontWeight: '800',
  },
  endBreakInlineBtn: {
    backgroundColor: '#EF4444',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  endBreakInlineText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
  breakButtonsRow: {
    flexDirection: 'row',
    gap: 6,
    flexWrap: 'wrap',
  },
  breakInlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
  },
  breakAvailBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  breakUsedBtn: {
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    borderColor: 'rgba(16, 185, 129, 0.3)',
  },
  breakDisabledBtn: {
    opacity: 0.6,
  },
  breakInlineBtnText: {
    fontSize: 11,
    fontWeight: '700',
  },
  breakAvailText: {
    color: '#FFFFFF',
  },
  breakUsedText: {
    color: '#6EE7B7',
  },
  breakLockedText: {
    color: '#94A3B8',
  },
  breakUnlockReason: {
    color: '#FCD34D',
    fontSize: 10,
    fontWeight: '600',
    marginTop: 6,
  },

  /* ---- OT Controls Bar (matches web OT IN / OT OUT) ---- */
  otBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.1)',
    flexWrap: 'wrap',
  },
  otBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  otBtnActive: {
    backgroundColor: '#6366F1',
  },
  otBtnLocked: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
  },
  otBtnOut: {
    backgroundColor: '#1E293B',
  },
  otBtnText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
  otCompletedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  otCompletedText: {
    color: '#6EE7B7',
    fontSize: 11,
    fontWeight: '700',
  },

  heroLocationStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#3730A3',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.12)',
  },
  locationInfoLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  locationTitle: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  geofenceDistanceText: {
    color: '#FCD34D',
    fontSize: 10,
    fontWeight: '600',
    marginTop: 2,
  },
  gridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  card: {
    width: '48.5%',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 13,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 2,
    elevation: 1,
  },
  cardIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 2,
  },
  cardSubtitle: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '500',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
    color: '#64748B',
    fontWeight: '500',
  },
  metricsRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 6,
    marginBottom: 12,
  },
  metricTile: {
    flex: 1,
    borderRadius: 11,
    paddingHorizontal: 8,
    paddingVertical: 9,
    borderWidth: 1,
    justifyContent: 'space-between',
  },
  metricCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 2,
  },
  metricValue: {
    fontSize: 15.5,
    fontWeight: '900',
    flexShrink: 1,
  },
  metricLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748B',
    marginTop: 3,
  },
  gridSectionHeader: {
    marginBottom: 8,
    marginTop: 2,
  },
  gridSectionTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#0F172A',
  },
  gridSectionSub: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 1,
  },
})
