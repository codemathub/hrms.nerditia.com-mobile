import React, { useState, useEffect } from 'react'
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
  Image,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import * as ImagePicker from 'expo-image-picker'
import api, { getBaseUrl } from '../api/client'
import { useAuth } from '../context/AuthContext'
import { useAutoRefresh } from '../context/SyncContext'
import { KeyboardModalOverlay } from '../components/KeyboardModalOverlay'
import ImagePreviewModal, {
  isImageFile,
  openAttachment,
  resolveUploadUrl,
} from '../components/ImagePreviewModal'
import DatePickerModal, { DatePickerField } from '../components/DatePickerModal'
import { TimePickerField } from '../components/TimePickerModal'
import { getLocalDateString } from '../utils/date'

function calcShortHours(startStr, endStr) {
  if (!startStr || !endStr) return 0
  const [sh, sm] = startStr.split(':').map(Number)
  const [eh, em] = endStr.split(':').map(Number)
  if ([sh, sm, eh, em].some(Number.isNaN)) return 0
  const diffMin = eh * 60 + em - (sh * 60 + sm)
  return diffMin > 0 ? Number((diffMin / 60).toFixed(2)) : 0
}

function addMinutesToHHMM(hhmm, deltaMinutes) {
  const [h, m] = String(hhmm || '09:30').split(':').map(Number)
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm || '09:30'
  const total = Math.max(0, Math.min(23 * 60 + 59, h * 60 + m + Math.round(deltaMinutes)))
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

function resolveFullUrl(path) {
  if (!path) return ''
  if (path.startsWith('http://') || path.startsWith('https://')) return path
  const root = getBaseUrl().replace(/\/api$/, '')
  if (path.startsWith('/uploads/')) return `${root}${path}`
  if (path.startsWith('uploads/')) return `${root}/${path}`
  return `${root}/uploads/${path}`
}

function isImagePath(path = '') {
  return /\.(jpg|jpeg|png|webp|gif|bmp)(\?.*)?$/i.test(path)
}

function formatLeaveTypeDetail(item) {
  const ltype = (item?.leave_type || 'full').toLowerCase()
  const payText = item?.is_paid ? 'Paid' : 'Unpaid'
  if (ltype === 'half') {
    const slotText =
      item.half_slot === 'second_half' ? '2nd Half' : item.half_slot === 'first_half' ? '1st Half' : 'Half Day'
    return `Half Leave (${slotText}) • ${payText}`
  }
  if (ltype === 'short') {
    const timing =
      item.short_start_time && item.short_end_time
        ? `${item.short_start_time}–${item.short_end_time}`
        : ''
    const hrs = item.short_hours || 0
    return `Short Leave${timing ? ` (${timing}${hrs ? ` • ${hrs}h` : ''})` : ''} • ${payText}`
  }
  return `Leave (${payText})`
}

export default function LeaveScreen({ onBack, initialParams }) {
  const { user, isAdmin, isHR, hasPermission } = useAuth()
  const canManageLeaves = hasPermission('manage_leaves')

  // Master Admin strictly sees Team Requests; HR can toggle; Employees see My Leaves
  const [activeTab, setActiveTab] = useState(() => {
    if (initialParams?.type === 'leave_request' && canManageLeaves) return 'team'
    if (initialParams?.type && initialParams.type !== 'leave_request' && !isAdmin) return 'my'
    return canManageLeaves ? 'team' : 'my'
  })
  const [leaves, setLeaves] = useState([])
  const [leaveBalance, setLeaveBalance] = useState(user?.paid_leave_balance || 0)
  const [markedInToday, setMarkedInToday] = useState(false)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  // Filters & Search
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')

  // View & In-House Discussion Modal
  const [viewingLeave, setViewingLeave] = useState(null)
  const [previewImage, setPreviewImage] = useState(null)
  const [messages, setMessages] = useState([])
  const [loadingMsgs, setLoadingMsgs] = useState(false)
  const [chatText, setChatText] = useState('')
  const [chatImage, setChatImage] = useState(null)
  const [sendingChat, setSendingChat] = useState(false)
  const [showRejectNote, setShowRejectNote] = useState(false)
  const [rejectNote, setRejectNote] = useState('')

  // Apply Modal state (Employees & HR)
  const [showApplyModal, setShowApplyModal] = useState(false)
  const [leaveType, setLeaveType] = useState('full') // 'full' | 'half' | 'short'
  const [halfSlot, setHalfSlot] = useState('first_half') // 'first_half' | 'second_half'
  const [shortStart, setShortStart] = useState('16:30')
  const [shortEnd, setShortEnd] = useState('18:30')
  const [isPaid, setIsPaid] = useState(1)
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [datePickerTarget, setDatePickerTarget] = useState(null) // 'from' | 'to' | null
  const [reason, setReason] = useState('')
  const [applyImage, setApplyImage] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [applyPreview, setApplyPreview] = useState(null)
  const [loadingPreview, setLoadingPreview] = useState(false)
  const [viewSplitPreview, setViewSplitPreview] = useState(null)
  const [offWeekdays, setOffWeekdays] = useState([5, 6])
  const [shiftSettings, setShiftSettings] = useState(null)
  const [holidayDates, setHolidayDates] = useState([])
  const [todayInTime, setTodayInTime] = useState(null)

  useEffect(() => {
    fetchLeaves()
  }, [activeTab, statusFilter])

  useEffect(() => {
    Promise.all([
      api.get('/admin/settings/current').catch(() => ({ data: null })),
      api.get('/holidays').catch(() => ({ data: [] })),
      api.get('/attendance/today').catch(() => ({ data: null })),
    ]).then(([setRes, holRes, attRes]) => {
      if (setRes?.data) setShiftSettings(setRes.data)
      if (attRes?.data?.attendance?.in_time) {
        setTodayInTime(attRes.data.attendance.in_time)
      }
      const raw = setRes?.data?.week_off_days || '5,6'
      const parsed = String(raw)
        .split(',')
        .map((x) => parseInt(x.trim(), 10))
        .filter((n) => !Number.isNaN(n) && n >= 0 && n <= 6)
      if (parsed.length > 0) setOffWeekdays(parsed)
      const hList = Array.isArray(holRes?.data)
        ? holRes.data.map((h) => h.holiday_date).filter(Boolean)
        : []
      setHolidayDates(hList)
    })
  }, [])

  useEffect(() => {
    if (!showApplyModal || !fromDate || !toDate) {
      setApplyPreview(null)
      return
    }
    const hrs = calcShortHours(shortStart, shortEnd)
    let cancelled = false
    setLoadingPreview(true)
    api
      .get('/leaves/preview', {
        params: {
          from_date: fromDate,
          to_date: toDate,
          leave_type: leaveType,
          is_paid: isPaid,
          short_hours: leaveType === 'short' ? Math.max(hrs, 0) : 0,
          ...(leaveType === 'short'
            ? { short_start_time: shortStart, short_end_time: shortEnd }
            : {}),
        },
      })
      .then((res) => {
        if (!cancelled) setApplyPreview(res.data || null)
      })
      .catch((err) => {
        if (!cancelled) {
          setApplyPreview({
            can_submit: false,
            error: err?.response?.data?.detail || 'Could not calculate leave breakdown.',
          })
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPreview(false)
      })
    return () => {
      cancelled = true
    }
  }, [showApplyModal, fromDate, toDate, leaveType, isPaid, shortStart, shortEnd])

  useEffect(() => {
    const refId = initialParams?.referenceId
    if (!refId) return
    api.get(`/leaves/${refId}`).then((res) => {
      if (res.data) openLeaveDiscussion(res.data)
    }).catch(() => {})
  }, [initialParams?.referenceId])

  useAutoRefresh(['leaves', 'attendance', 'settings'], () => {
    fetchLeaves(true)
    if (viewingLeave?.id) fetchLeaveMessages(viewingLeave.id)
    api.get('/admin/settings/current').then((r) => {
      if (r?.data) setShiftSettings(r.data)
    }).catch(() => {})
  })

  const fetchLeaves = async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      if (!isAdmin) {
        const [meRes, todayRes] = await Promise.all([
          api.get('/auth/me'),
          api.get('/attendance/today').catch(() => ({ data: null })),
        ])
        setLeaveBalance(meRes.data?.paid_leave_balance || 0)
        setMarkedInToday(Boolean(todayRes?.data?.attendance?.in_time))
      }

      const q = statusFilter !== 'all' ? `status=${statusFilter}` : ''
      if ((isAdmin || activeTab === 'team') && canManageLeaves) {
        const res = await api.get(`/leaves?scope=all${q ? '&' + q : ''}`)
        setLeaves(res.data || [])
      } else {
        const res = await api.get(`/leaves?scope=my${q ? '&' + q : ''}`)
        setLeaves(res.data || [])
      }
    } catch (err) {
      console.warn('Leave fetch error:', err.message)
    } finally {
      if (!silent) setLoading(false)
      setRefreshing(false)
    }
  }

  const fetchLeaveMessages = async (leaveId) => {
    setLoadingMsgs(true)
    try {
      const res = await api.get(`/leaves/${leaveId}/messages`)
      setMessages(res.data || [])
    } catch (err) {
      console.warn('Message fetch error:', err.message)
    } finally {
      setLoadingMsgs(false)
    }
  }

  const openLeaveDiscussion = (item) => {
    setViewingLeave(item)
    setViewSplitPreview(null)
    setChatText('')
    setChatImage(null)
    setShowRejectNote(false)
    setRejectNote('')
    fetchLeaveMessages(item.id)
    if (item?.from_date && item?.to_date) {
      api
        .get('/leaves/preview', {
          params: {
            from_date: item.from_date,
            to_date: item.to_date,
            leave_type: item.leave_type || 'full',
            is_paid: item.is_paid ?? 1,
            short_hours: item.short_hours || 0,
            employee_id: item.employee_id,
          },
        })
        .then((res) => setViewSplitPreview(res.data || null))
        .catch(() => {})
    }
  }

  const pickImageFile = async (setter, useCamera = false) => {
    try {
      let result
      if (useCamera) {
        const { status } = await ImagePicker.requestCameraPermissionsAsync()
        if (status !== 'granted') {
          Alert.alert('Permission Denied', 'Camera permission is required.')
          return
        }
        result = await ImagePicker.launchCameraAsync({ quality: 0.8 })
      } else {
        result = await ImagePicker.launchImageLibraryAsync({ quality: 0.8 })
      }
      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0]
        const filename = asset.uri.split('/').pop() || 'proof.jpg'
        const match = /\.(\w+)$/.exec(filename)
        const type = match ? `image/${match[1]}` : 'image/jpeg'
        setter({ uri: asset.uri, name: filename, type })
      }
    } catch (err) {
      console.warn('Picker error:', err)
    }
  }

  const shortHrs = calcShortHours(shortStart, shortEnd)

  const handleApplyLeave = async () => {
    if (!fromDate.trim() || !toDate.trim()) {
      Alert.alert('Required Fields', 'Please enter From Date and To Date (YYYY-MM-DD).')
      return
    }
    if (!reason.trim()) {
      Alert.alert('Required Fields', 'Please enter the reason for your leave.')
      return
    }
    if (leaveType === 'short' && shortHrs <= 0) {
      Alert.alert('Invalid Timing', 'Short leave End Time must be after Start Time (e.g. 14:00 to 16:00).')
      return
    }
    if (applyPreview && !applyPreview.can_submit) {
      Alert.alert(
        'Cannot Apply on Off Day',
        applyPreview.error || 'Selected date is a Week Off or Company Holiday.'
      )
      return
    }

    setSubmitting(true)
    try {
      let attachmentUrl = null
      if (applyImage) {
        const fd = new FormData()
        fd.append('file', {
          uri: applyImage.uri,
          name: applyImage.name,
          type: applyImage.type,
        })
        const upRes = await api.post('/leaves/upload-attachment', fd, {
          headers: { 'Content-Type': 'multipart/form-data' },
        })
        attachmentUrl = upRes.data?.url || null
      }

      const payload = {
        from_date: fromDate.trim(),
        to_date: toDate.trim(),
        leave_type: leaveType,
        is_paid: isPaid,
        reason: reason.trim(),
        attachment_url: attachmentUrl,
      }
      if (leaveType === 'half') {
        payload.half_slot = halfSlot
      } else if (leaveType === 'short') {
        payload.short_start_time = shortStart.trim()
        payload.short_end_time = shortEnd.trim()
        payload.short_hours = shortHrs
      }

      await api.post('/leaves/request', payload)
      Alert.alert('Applied', 'Your leave request has been submitted!')
      setShowApplyModal(false)
      setFromDate('')
      setToDate('')
      setReason('')
      setApplyImage(null)
      setApplyPreview(null)
      fetchLeaves()
    } catch (err) {
      Alert.alert('Failed', err.response?.data?.detail || 'Could not submit leave application.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleSendChatMessage = async () => {
    if (!viewingLeave) return
    if (!chatText.trim() && !chatImage) {
      Alert.alert('Empty Message', 'Please write a message or attach a photo/document.')
      return
    }
    setSendingChat(true)
    try {
      const fd = new FormData()
      if (chatText.trim()) fd.append('message', chatText.trim())
      if (chatImage) {
        fd.append('file', {
          uri: chatImage.uri,
          name: chatImage.name,
          type: chatImage.type,
        })
      }

      await api.post(`/leaves/${viewingLeave.id}/messages`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      setChatText('')
      setChatImage(null)
      // Refresh both messages and parent leave (status moves pending -> in_discussion when Admin messages)
      const [leaveRes] = await Promise.all([
        api.get(`/leaves/${viewingLeave.id}`),
        fetchLeaveMessages(viewingLeave.id),
      ])
      if (leaveRes?.data) setViewingLeave(leaveRes.data)
      fetchLeaves()
    } catch (err) {
      Alert.alert('Error', err.response?.data?.detail || 'Failed to send message.')
    } finally {
      setSendingChat(false)
    }
  }

  // Approve (Locks against future cancel!)
  const handleApprove = (item) => {
    Alert.alert(
      'Approve Leave Request',
      `Approve #${item.id} for ${item.employee_name || item.employee_id}?\n\nOnce approved, it cannot be cancelled.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Approve',
          onPress: async () => {
            try {
              await api.post(`/leaves/${item.id}/approve`)
              Alert.alert('Approved', `Leave #${item.id} approved and synced to attendance!`)
              setViewingLeave(null)
              fetchLeaves()
            } catch (err) {
              Alert.alert('Error', err.response?.data?.detail || 'Approval failed.')
            }
          },
        },
      ]
    )
  }

  // Final Reject after discussion
  const handleReject = (item, noteStr = '') => {
    Alert.alert(
      'Final Reject Leave',
      `Reject #${item.id} for ${item.employee_name || item.employee_id}?\n\nAttendance will mark Absent for unpunched days.`,
      [
        { text: 'Keep Open', style: 'cancel' },
        {
          text: 'Reject',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.post(`/leaves/${item.id}/reject`, { reason: noteStr.trim() || null })
              Alert.alert('Rejected', `Leave #${item.id} rejected.`)
              setViewingLeave(null)
              fetchLeaves()
            } catch (err) {
              Alert.alert('Error', err.response?.data?.detail || 'Rejection failed.')
            }
          },
        },
      ]
    )
  }

  // Cancel ONLY pending / in_discussion (Strict lock: Approved cannot be cancelled, Cancelled cannot be approved!)
  const handleCancel = (item) => {
    Alert.alert(
      'Cancel Leave Request',
      `Cancel leave #${item.id}?\n\nOnce cancelled, it cannot be approved.`,
      [
        { text: 'Go Back', style: 'cancel' },
        {
          text: 'Cancel Leave',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.post(`/leaves/${item.id}/cancel`)
              Alert.alert('Cancelled', `Leave #${item.id} cancelled.`)
              setViewingLeave(null)
              fetchLeaves()
            } catch (err) {
              Alert.alert('Error', err.response?.data?.detail || 'Cancellation failed.')
            }
          },
        },
      ]
    )
  }

  const filteredLeaves = leaves.filter((l) => {
    const q = search.toLowerCase()
    return (
      String(l.id).includes(q) ||
      (l.employee_name || '').toLowerCase().includes(q) ||
      (l.employee_id || '').toLowerCase().includes(q) ||
      (l.reason || '').toLowerCase().includes(q)
    )
  })

  const getStatusBadgeStyle = (status) => {
    switch (status) {
      case 'approved':
        return { bg: '#ECFDF5', border: '#A7F3D0', text: '#059669', label: 'Approved' }
      case 'in_discussion':
        return { bg: '#EFF6FF', border: '#BFDBFE', text: '#2563EB', label: 'In Discussion' }
      case 'rejected':
        return { bg: '#FEF2F2', border: '#FECACA', text: '#DC2626', label: 'Rejected' }
      case 'cancelled':
        return { bg: '#F1F5F9', border: '#CBD5E1', text: '#64748B', label: 'Cancelled' }
      default:
        return { bg: '#FFFBEB', border: '#FDE68A', text: '#D97706', label: 'Pending' }
    }
  }

  const renderLeaveCard = ({ item }) => {
    const statusCfg = getStatusBadgeStyle(item.status)
    const isOpen = item.status === 'pending' || item.status === 'in_discussion'
    const isInDiscussion = item.status === 'in_discussion'
    const canManageThis = canManageLeaves && (isAdmin || activeTab === 'team')
    const canOwnerCancel = !canManageThis && item.employee_id === user?.employee_id

    return (
      <View style={styles.card}>
        <View style={styles.cardTopRow}>
          <View style={styles.idBadge}>
            <Text style={styles.idBadgeText}>#{item.id}</Text>
          </View>
          <View style={styles.cardEmpWrap}>
            <Text style={styles.empName} numberOfLines={1}>
              {item.employee_name || 'Staff Member'}
            </Text>
            <Text style={styles.empIdSub}>{item.employee_id}</Text>
          </View>
          <View
            style={[
              styles.statusPill,
              { backgroundColor: statusCfg.bg, borderColor: statusCfg.border },
            ]}
          >
            <Text style={[styles.statusPillText, { color: statusCfg.text }]}>
              {statusCfg.label}
            </Text>
          </View>
        </View>

        <View style={styles.metaRow}>
          <View style={styles.metaItem}>
            <Ionicons name="calendar-outline" size={14} color="#64748B" style={{ marginRight: 4 }} />
            <Text style={styles.metaLabel}>From: </Text>
            <Text style={styles.metaVal}>{item.from_date}</Text>
          </View>
          <View style={styles.metaItem}>
            <Ionicons name="arrow-forward" size={12} color="#94A3B8" style={{ marginRight: 4 }} />
            <Text style={styles.metaLabel}>To: </Text>
            <Text style={styles.metaVal}>{item.to_date}</Text>
          </View>
        </View>

        <View style={styles.typeBadgeRow}>
          <View style={[styles.typeBadge, item.is_paid ? styles.paidBadge : styles.unpaidBadge]}>
            <Ionicons
              name={item.is_paid ? 'cash-outline' : 'warning-outline'}
              size={12}
              color={item.is_paid ? '#059669' : '#DC2626'}
              style={{ marginRight: 4 }}
            />
            <Text
              style={[
                styles.typeBadgeText,
                { color: item.is_paid ? '#059669' : '#DC2626' },
              ]}
            >
              {formatLeaveTypeDetail(item)}
            </Text>
          </View>
        </View>

        <View style={styles.reasonBox}>
          <Text style={styles.reasonLabel}>REASON</Text>
          <Text style={styles.reasonText} numberOfLines={3}>
            {item.reason}
          </Text>
          {item.attachment_url ? (
            <TouchableOpacity
              onPress={() => openAttachment(item.attachment_url, getBaseUrl(), setPreviewImage)}
              style={styles.cardAttachLink}
            >
              <Ionicons
                name={isImageFile(item.attachment_url) ? 'image-outline' : 'attach'}
                size={14}
                color="#4F46E5"
              />
              <Text style={styles.cardAttachText}>
                {isImageFile(item.attachment_url) ? 'Preview Proof Image' : 'Open Attached Document / PDF'}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Actions: Strict Approve/Cancel locks + Discuss instead of blind reject */}
        <View style={styles.actionsRow}>
          <TouchableOpacity
            style={styles.viewBtn}
            onPress={() => openLeaveDiscussion(item)}
            activeOpacity={0.8}
          >
            <Ionicons name="chatbubbles-outline" size={14} color="#2563EB" style={{ marginRight: 4 }} />
            <Text style={styles.viewBtnText}>
              {isOpen ? `Discuss (${item.message_count || 0})` : `View (${item.message_count || 0})`}
            </Text>
          </TouchableOpacity>

          {canManageThis && isOpen && (
            <TouchableOpacity
              style={styles.approveBtn}
              onPress={() => handleApprove(item)}
              activeOpacity={0.85}
            >
              <Ionicons name="checkmark-sharp" size={14} color="#FFFFFF" style={{ marginRight: 4 }} />
              <Text style={styles.approveBtnText}>Approve</Text>
            </TouchableOpacity>
          )}

          {canManageThis && isInDiscussion && (
            <TouchableOpacity
              style={styles.rejectBtn}
              onPress={() => handleReject(item)}
              activeOpacity={0.85}
            >
              <Ionicons name="close-sharp" size={14} color="#FFFFFF" style={{ marginRight: 4 }} />
              <Text style={styles.rejectBtnText}>Reject</Text>
            </TouchableOpacity>
          )}

          {(canManageThis || canOwnerCancel) && isOpen && (
            <TouchableOpacity
              style={styles.cancelActionBtn}
              onPress={() => handleCancel(item)}
              activeOpacity={0.85}
            >
              <Ionicons name="close-circle-outline" size={14} color="#D97706" style={{ marginRight: 4 }} />
              <Text style={styles.cancelActionBtnText}>Cancel</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    )
  }

  const openCount = leaves.filter((l) => l.status === 'pending' || l.status === 'in_discussion').length

  return (
    <View style={styles.container}>
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={onBack} activeOpacity={0.7}>
          <Ionicons name="arrow-back" size={24} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.topTitle}>Leave Requests</Text>
        {!isAdmin ? (
          <TouchableOpacity
            style={styles.applyBtn}
            onPress={() => {
              const todayStr = getLocalDateString()
              setFromDate(todayStr)
              setToDate(todayStr)
              if (markedInToday && leaveType === 'full') {
                setLeaveType('half')
              }
              setApplyImage(null)
              setShowApplyModal(true)
            }}
            activeOpacity={0.7}
          >
            <Ionicons name="add-circle" size={26} color="#4F46E5" />
          </TouchableOpacity>
        ) : (
          <View style={{ width: 34 }} />
        )}
      </View>

      {!isAdmin && (
        <View style={styles.balanceCard}>
          <View style={styles.balanceInfo}>
            <Text style={styles.balanceLabel}>Remaining Paid Leave Balance</Text>
            <Text style={styles.balanceValue}>
              {Number(leaveBalance).toFixed(1)} <Text style={styles.balanceUnit}>Days</Text>
            </Text>
          </View>
          <TouchableOpacity
            style={{
              backgroundColor: markedInToday ? '#E2E8F0' : '#4F46E5',
              paddingHorizontal: 12,
              paddingVertical: 8,
              borderRadius: 10,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 5,
            }}
            onPress={() => {
              if (markedInToday) {
                Alert.alert(
                  'Marked IN Today',
                  'Since you have already Marked IN today, you cannot use a full-day paid leave. Tap + to apply for Half Day or Short Leave instead.'
                )
                return
              }
              Alert.alert(
                'Use Paid Leave Today',
                'Apply 1 Full-Day Paid Leave for today from your balance?',
                [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Apply Today',
                    onPress: async () => {
                      try {
                        await api.post('/leaves/take-paid', { leave_duration: 'full' })
                        Alert.alert('Applied', 'Paid leave applied for today!')
                        fetchLeaves()
                      } catch (err) {
                        Alert.alert('Cannot Apply', err.response?.data?.detail || 'Failed to apply paid leave.')
                      }
                    },
                  },
                ]
              )
            }}
          >
            <Ionicons name="flash" size={14} color={markedInToday ? '#64748B' : '#FFFFFF'} />
            <Text style={{ color: markedInToday ? '#475569' : '#FFFFFF', fontSize: 12, fontWeight: '700' }}>
              {markedInToday ? 'Marked IN' : 'Use Today'}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {isHR && (
        <View style={styles.tabBar}>
          <TouchableOpacity
            style={[styles.tabItem, activeTab === 'team' && styles.tabItemActive]}
            onPress={() => setActiveTab('team')}
            activeOpacity={0.8}
          >
            <Text style={[styles.tabText, activeTab === 'team' && styles.tabTextActive]}>
              All Company Leaves {openCount > 0 ? `(${openCount})` : ''}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabItem, activeTab === 'my' && styles.tabItemActive]}
            onPress={() => setActiveTab('my')}
            activeOpacity={0.8}
          >
            <Text style={[styles.tabText, activeTab === 'my' && styles.tabTextActive]}>
              My Leaves
            </Text>
          </TouchableOpacity>
        </View>
      )}

      <View style={styles.searchSection}>
        <View style={styles.searchWrap}>
          <Ionicons name="search" size={17} color="#94A3B8" />
          <TextInput
            style={styles.searchInput}
            placeholder="Search employee or reason..."
            placeholderTextColor="#94A3B8"
            value={search}
            onChangeText={setSearch}
          />
          {search ? (
            <TouchableOpacity onPress={() => setSearch('')}>
              <Ionicons name="close-circle" size={18} color="#94A3B8" />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      <View style={styles.filterSection}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterScroll}
        >
          {[
            { id: 'all', label: 'All Statuses' },
            { id: 'pending', label: 'Pending' },
            { id: 'in_discussion', label: 'In Discussion' },
            { id: 'approved', label: 'Approved' },
            { id: 'rejected', label: 'Rejected' },
            { id: 'cancelled', label: 'Cancelled' },
          ].map((f) => {
            const isSelected = statusFilter === f.id
            return (
              <TouchableOpacity
                key={f.id}
                style={[styles.filterPill, isSelected && styles.filterPillActive]}
                onPress={() => setStatusFilter(f.id)}
                activeOpacity={0.8}
              >
                <Text
                  style={[styles.filterPillText, isSelected && styles.filterPillTextActive]}
                >
                  {f.label}
                </Text>
              </TouchableOpacity>
            )
          })}
        </ScrollView>
      </View>

      {loading && !refreshing ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#4F46E5" />
          <Text style={styles.loadingText}>Loading leave requests...</Text>
        </View>
      ) : (
        <FlatList
          data={filteredLeaves}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderLeaveCard}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true)
                fetchLeaves()
              }}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Ionicons name="calendar-outline" size={48} color="#CBD5E1" />
              <Text style={styles.emptyTitle}>No Leave Requests Found</Text>
              <Text style={styles.emptySub}>
                {search ? 'No leaves match your search criteria.' : 'No leave records for this status filter.'}
              </Text>
            </View>
          }
        />
      )}

      {/* =====================================================================
          1. VIEW & IN-HOUSE DISCUSSION CHAT MODAL
         ===================================================================== */}
      <Modal
        visible={!!viewingLeave}
        transparent
        animationType="slide"
        onRequestClose={() => setViewingLeave(null)}
      >
        <KeyboardModalOverlay style={styles.modalOverlay}>
          <View style={[styles.modalCard, { maxHeight: '92%' }]}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>Leave Request #{viewingLeave?.id}</Text>
                <Text style={styles.modalSub}>
                  {viewingLeave?.employee_name} ({viewingLeave?.employee_id})
                </Text>
              </View>
              <TouchableOpacity onPress={() => setViewingLeave(null)}>
                <Ionicons name="close" size={24} color="#64748B" />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.viewModalScroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              {/* Status & Leave Slot Pill */}
              <View style={styles.viewBadgeRow}>
                <View
                  style={[
                    styles.statusPill,
                    {
                      backgroundColor: getStatusBadgeStyle(viewingLeave?.status).bg,
                      borderColor: getStatusBadgeStyle(viewingLeave?.status).border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.statusPillText,
                      { color: getStatusBadgeStyle(viewingLeave?.status).text },
                    ]}
                  >
                    {getStatusBadgeStyle(viewingLeave?.status).label}
                  </Text>
                </View>

                <View
                  style={[
                    styles.typeBadge,
                    viewingLeave?.is_paid ? styles.paidBadge : styles.unpaidBadge,
                  ]}
                >
                  <Text
                    style={[
                      styles.typeBadgeText,
                      { color: viewingLeave?.is_paid ? '#059669' : '#DC2626' },
                    ]}
                  >
                    {formatLeaveTypeDetail(viewingLeave)}
                  </Text>
                </View>
              </View>

              <View style={styles.viewInfoSection}>
                <View style={styles.viewInfoBox}>
                  <View style={styles.viewInfoRow}>
                    <Text style={styles.viewRowTitle}>Dates:</Text>
                    <Text style={styles.viewRowVal}>
                      {viewingLeave?.from_date} → {viewingLeave?.to_date}
                    </Text>
                  </View>
                  {viewingLeave?.hr_employee_id ? (
                    <View style={styles.viewInfoRow}>
                      <Text style={styles.viewRowTitle}>Processed By:</Text>
                      <Text style={styles.viewRowVal}>{viewingLeave.hr_employee_id}</Text>
                    </View>
                  ) : null}
                </View>
              </View>

              <View style={styles.viewInfoSection}>
                <Text style={styles.viewInfoLabel}>REASON PROVIDED</Text>
                <View style={[styles.viewInfoBox, { backgroundColor: '#F8FAFC' }]}>
                  <Text style={styles.viewReasonContent}>{viewingLeave?.reason}</Text>
                </View>
              </View>

              {viewingLeave?.attachment_url ? (
                <View style={styles.viewInfoSection}>
                  <Text style={styles.viewInfoLabel}>PROOF ATTACHMENT</Text>
                  {isImageFile(viewingLeave.attachment_url) && (
                    <TouchableOpacity
                      onPress={() =>
                        openAttachment(viewingLeave.attachment_url, getBaseUrl(), setPreviewImage)
                      }
                      activeOpacity={0.85}
                    >
                      <Image
                        source={{ uri: resolveUploadUrl(viewingLeave.attachment_url, getBaseUrl()) }}
                        style={styles.modalProofImg}
                      />
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    style={styles.openDocBtn}
                    onPress={() =>
                      openAttachment(viewingLeave.attachment_url, getBaseUrl(), setPreviewImage)
                    }
                  >
                    <Ionicons
                      name={isImageFile(viewingLeave.attachment_url) ? 'expand-outline' : 'open-outline'}
                      size={14}
                      color="#4F46E5"
                    />
                    <Text style={styles.openDocBtnText}>
                      {isImageFile(viewingLeave.attachment_url)
                        ? 'View Proof Image Fullscreen'
                        : 'Open Uploaded Document / PDF'}
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              {/* Lock Notices */}
              {viewingLeave?.status === 'approved' && (
                <View style={[styles.lockBanner, { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' }]}>
                  <Text style={{ fontSize: 12, color: '#059669', fontWeight: '700' }}>
                    ✓ Approved — Locked (cannot be cancelled)
                  </Text>
                </View>
              )}
              {viewingLeave?.status === 'cancelled' && (
                <View style={[styles.lockBanner, { backgroundColor: '#F1F5F9', borderColor: '#CBD5E1' }]}>
                  <Text style={{ fontSize: 12, color: '#64748B', fontWeight: '700' }}>
                    Cancelled — Locked (cannot be approved)
                  </Text>
                </View>
              )}

              {viewSplitPreview && viewSplitPreview.can_submit && (
                <View style={styles.splitSummaryBox}>
                  <Text style={styles.splitSummaryTitle}>Real Working Days & Pay Split</Text>
                  <Text style={styles.splitSummaryLine}>
                    Working Leave Days: <Text style={styles.splitBold}>{viewSplitPreview.working_days_count} day(s)</Text>
                    {viewSplitPreview.excluded_off_dates?.length > 0
                      ? ` (${viewSplitPreview.excluded_off_dates.length} Week Off / Holiday skipped)`
                      : ''}
                  </Text>
                  {viewingLeave?.leave_type === 'full' && Number(viewingLeave?.is_paid) === 1 && (
                    <Text style={styles.splitSummaryLine}>
                      Paid Leave: <Text style={[styles.splitBold, { color: '#059669' }]}>{viewSplitPreview.paid_days_used}d</Text>
                      {viewSplitPreview.unpaid_days_count > 0
                        ? `  •  Auto Unpaid: ${viewSplitPreview.unpaid_days_count}d`
                        : ''}
                    </Text>
                  )}
                  {viewSplitPreview.excluded_off_dates?.length > 0 && (
                    <Text style={styles.splitSkippedNote}>
                      Skipped off dates: {viewSplitPreview.excluded_off_dates.map((d) => `${d.date} (${d.reason})`).join(', ')}
                    </Text>
                  )}
                </View>
              )}

              {/* In-House Discussion Thread */}
              <View style={styles.chatContainer}>
                <Text style={styles.viewInfoLabel}>IN-HOUSE DISCUSSION ({messages.length})</Text>
                {loadingMsgs ? (
                  <ActivityIndicator size="small" color="#4F46E5" style={{ marginVertical: 10 }} />
                ) : messages.length === 0 ? (
                  <Text style={styles.noMsgsText}>
                    No messages yet. Admin/HR can ask questions or request proof below before making a decision.
                  </Text>
                ) : (
                  messages.map((m) => {
                    const isMine = m.sender_employee_id === user?.employee_id
                    return (
                      <View
                        key={m.id}
                        style={[styles.chatBubble, isMine ? styles.chatBubbleMine : styles.chatBubbleOther]}
                      >
                        <View style={styles.chatMetaRow}>
                          <Text style={styles.chatSender}>
                            {m.sender_name || m.sender_employee_id} ({m.sender_role_label})
                          </Text>
                          <Text style={styles.chatTime}>
                            {m.created_at ? new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }) : ''}
                          </Text>
                        </View>
                        {m.message ? <Text style={styles.chatMsgText}>{m.message}</Text> : null}
                        {m.attachment_url ? (
                          <TouchableOpacity
                            onPress={() => openAttachment(m.attachment_url, getBaseUrl(), setPreviewImage)}
                            style={{ marginTop: 6 }}
                          >
                            {isImageFile(m.attachment_url) && (
                              <Image
                                source={{ uri: resolveUploadUrl(m.attachment_url, getBaseUrl()) }}
                                style={{ width: 140, height: 100, borderRadius: 8, marginBottom: 4 }}
                              />
                            )}
                            <Text style={{ fontSize: 11.5, color: '#4F46E5', fontWeight: '700' }}>
                              {isImageFile(m.attachment_url) ? '🖼 Preview Image In-App' : '📄 Open Document / PDF'}
                            </Text>
                          </TouchableOpacity>
                        ) : null}
                      </View>
                    )
                  })
                )}

                {/* Send Chat Reply + Optional Image */}
                {viewingLeave?.status !== 'cancelled' && (
                  <View style={styles.chatComposer}>
                    <TextInput
                      style={styles.chatInput}
                      placeholder={
                        canManageLeaves && (isAdmin || activeTab === 'team')
                          ? 'Ask question / request proof...'
                          : 'Reply or explain to Admin/HR...'
                      }
                      placeholderTextColor="#94A3B8"
                      value={chatText}
                      onChangeText={setChatText}
                      multiline
                    />
                    <View style={styles.chatActionsRow}>
                      <TouchableOpacity
                        style={styles.chatImgBtn}
                        onPress={() => pickImageFile(setChatImage, false)}
                      >
                        <Ionicons name="images-outline" size={16} color="#4F46E5" />
                        <Text style={styles.chatImgBtnText}>Gallery</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.chatImgBtn}
                        onPress={() => pickImageFile(setChatImage, true)}
                      >
                        <Ionicons name="camera-outline" size={16} color="#4F46E5" />
                        <Text style={styles.chatImgBtnText}>Camera</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.chatSendBtn}
                        onPress={handleSendChatMessage}
                        disabled={sendingChat}
                      >
                        {sendingChat ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                          <Text style={styles.chatSendBtnText}>Send</Text>
                        )}
                      </TouchableOpacity>
                    </View>
                    {chatImage && (
                      <View style={styles.previewChip}>
                        <Text style={styles.previewChipText} numberOfLines={1}>
                          Attached: {chatImage.name}
                        </Text>
                        <TouchableOpacity onPress={() => setChatImage(null)}>
                          <Ionicons name="close-circle" size={16} color="#DC2626" />
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                )}
              </View>

              {/* Final Decision Controls (Locked once Approved or Cancelled) */}
              {canManageLeaves &&
                (isAdmin || activeTab === 'team') &&
                (viewingLeave?.status === 'pending' || viewingLeave?.status === 'in_discussion') && (
                  <View style={styles.modalActionStrip}>
                    <View style={styles.modalBtnRow}>
                      <TouchableOpacity
                        style={[styles.modalActionBtn, { backgroundColor: '#16A34A' }]}
                        onPress={() => handleApprove(viewingLeave)}
                      >
                        <Ionicons name="checkmark-sharp" size={16} color="#FFFFFF" style={{ marginRight: 5 }} />
                        <Text style={styles.modalActionBtnText}>Approve</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.modalActionBtn, { backgroundColor: '#DC2626' }]}
                        onPress={() => setShowRejectNote((v) => !v)}
                      >
                        <Ionicons name="close-sharp" size={16} color="#FFFFFF" style={{ marginRight: 5 }} />
                        <Text style={styles.modalActionBtnText}>Final Reject</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[
                          styles.modalActionBtn,
                          { backgroundColor: '#FFFBEB', borderWidth: 1, borderColor: '#FDE68A' },
                        ]}
                        onPress={() => handleCancel(viewingLeave)}
                      >
                        <Text style={[styles.modalActionBtnText, { color: '#D97706' }]}>Cancel</Text>
                      </TouchableOpacity>
                    </View>

                    {showRejectNote && (
                      <View style={{ marginTop: 10 }}>
                        <TextInput
                          style={styles.modalInput}
                          placeholder="Optional final rejection note after discussion..."
                          value={rejectNote}
                          onChangeText={setRejectNote}
                        />
                        <TouchableOpacity
                          style={[styles.modalActionBtn, { backgroundColor: '#B91C1C' }]}
                          onPress={() => handleReject(viewingLeave, rejectNote)}
                        >
                          <Text style={styles.modalActionBtnText}>Confirm Final Rejection</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                )}
            </ScrollView>
          </View>
        </KeyboardModalOverlay>
      </Modal>

      {/* =====================================================================
          2. APPLY LEAVE MODAL (Full / Half 1st or 2nd / Short Timed + Proof)
         ===================================================================== */}
      <Modal
        visible={showApplyModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowApplyModal(false)}
      >
        <KeyboardModalOverlay style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Apply For Leave</Text>
                <TouchableOpacity onPress={() => setShowApplyModal(false)}>
                  <Ionicons name="close" size={22} color="#64748B" />
                </TouchableOpacity>
              </View>

              <Text style={styles.inputLabel}>Leave Type</Text>
              {markedInToday && fromDate <= getLocalDateString() && getLocalDateString() <= toDate && (
                <Text style={{ fontSize: 11.5, color: '#D97706', fontWeight: '600', marginBottom: 6 }}>
                  Marked IN today — only Half Day or Short Leave is allowed for today.
                </Text>
              )}
              <View style={styles.typeSelector}>
                {['full', 'half', 'short']
                  .filter((t) => !(t === 'full' && markedInToday && fromDate <= getLocalDateString() && getLocalDateString() <= toDate))
                  .map((t) => (
                    <TouchableOpacity
                      key={t}
                      style={[styles.typeOption, leaveType === t && styles.typeOptionActive]}
                      onPress={() => setLeaveType(t)}
                    >
                      <Text
                        style={[
                          styles.typeOptionText,
                          leaveType === t && styles.typeOptionTextActive,
                        ]}
                      >
                        {t.toUpperCase()}
                      </Text>
                    </TouchableOpacity>
                  ))}
              </View>

              {leaveType === 'half' && (() => {
                const todayStr = getLocalDateString()
                const includesToday = Boolean(
                  fromDate && toDate && fromDate <= todayStr && toDate >= todayStr
                )
                let morningCheckedIn = false
                if (todayInTime && includesToday) {
                  const secStart = shiftSettings?.half_second_start_time || '14:00'
                  const [sh, sm] = secStart.split(':').map(Number)
                  const inDt = new Date(todayInTime)
                  const inM = inDt.getHours() * 60 + inDt.getMinutes()
                  if (!Number.isNaN(sh) && !Number.isNaN(inM) && inM < sh * 60 + (sm || 0)) {
                    morningCheckedIn = true
                  }
                }
                const effectiveSlot = morningCheckedIn && halfSlot === 'first_half' ? 'second_half' : halfSlot
                if (morningCheckedIn && halfSlot === 'first_half') {
                  setTimeout(() => setHalfSlot('second_half'), 0)
                }
                return (
                  <>
                    <Text style={styles.inputLabel}>Half Day Slot *</Text>
                    <View style={styles.typeSelector}>
                      <TouchableOpacity
                        style={[
                          styles.typeOption,
                          effectiveSlot === 'first_half' && styles.typeOptionActive,
                          morningCheckedIn && { opacity: 0.45 },
                        ]}
                        disabled={morningCheckedIn}
                        onPress={() => setHalfSlot('first_half')}
                      >
                        <Text
                          style={[
                            styles.typeOptionText,
                            effectiveSlot === 'first_half' && styles.typeOptionTextActive,
                          ]}
                        >
                          {`1st Half Off (${shiftSettings?.half_second_start_time || '14:00'}–${shiftSettings?.half_second_end_time || '18:30'})`}
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.typeOption, effectiveSlot === 'second_half' && styles.typeOptionActive]}
                        onPress={() => setHalfSlot('second_half')}
                      >
                        <Text
                          style={[
                            styles.typeOptionText,
                            effectiveSlot === 'second_half' && styles.typeOptionTextActive,
                          ]}
                        >
                          {`2nd Half Off (${shiftSettings?.half_first_start_time || '09:30'}–${shiftSettings?.half_first_end_time || '13:30'})`}
                        </Text>
                      </TouchableOpacity>
                    </View>
                    <Text style={{ fontSize: 11, color: '#64748B', marginTop: 4 }}>
                      {effectiveSlot === 'first_half'
                        ? `Work ${shiftSettings?.half_second_work_hours ?? 4}h • Breaks: ${shiftSettings?.half_second_allowed_breaks || 'None'}`
                        : `Work ${shiftSettings?.half_first_work_hours ?? 4}h • Breaks: ${shiftSettings?.half_first_allowed_breaks || 'None'}`}
                    </Text>
                    {morningCheckedIn && (
                      <Text style={{ fontSize: 11, color: '#D97706', marginTop: 4, fontWeight: '600' }}>
                        Checked in this morning — 1st Half Off is unavailable for today.
                      </Text>
                    )}
                  </>
                )
              })()}

              {leaveType === 'short' && (() => {
                const shiftIn = shiftSettings?.check_in_time || '09:30'
                const shiftOut = shiftSettings?.check_out_time || '18:30'
                const slMax = shiftSettings?.short_leave_max_hours ?? 2
                const slFirstH = shiftSettings?.short_leave_first_window_hours ?? 2
                const slLastH = shiftSettings?.short_leave_last_window_hours ?? 2
                const slAllowMid = Boolean(shiftSettings?.short_leave_allow_mid_shift)
                const slMonthly = shiftSettings?.short_leave_monthly_limit ?? 0
                const firstPresetEnd = addMinutesToHHMM(shiftIn, Math.min(slMax, slFirstH) * 60)
                const lastPresetStart = addMinutesToHHMM(shiftOut, -Math.min(slMax, slLastH) * 60)
                return (
                <>
                  <Text style={styles.inputLabel}>
                    Short Leave Timing ({shortHrs > 0 ? `${shortHrs} hrs` : 'Enter HH:MM'} • Max {slMax}h) *
                  </Text>
                  <View style={styles.typeSelector}>
                    {slFirstH > 0 && (
                      <TouchableOpacity
                        style={[
                          styles.typeOption,
                          shortStart === shiftIn && shortEnd === firstPresetEnd && styles.typeOptionActive,
                        ]}
                        onPress={() => {
                          setShortStart(shiftIn)
                          setShortEnd(firstPresetEnd)
                        }}
                      >
                        <Text
                          style={[
                            styles.typeOptionText,
                            shortStart === shiftIn && shortEnd === firstPresetEnd && styles.typeOptionTextActive,
                          ]}
                        >
                          {`First ${Math.min(slMax, slFirstH)}h (${shiftIn}–${firstPresetEnd})`}
                        </Text>
                      </TouchableOpacity>
                    )}
                    {slLastH > 0 && (
                      <TouchableOpacity
                        style={[
                          styles.typeOption,
                          shortStart === lastPresetStart && shortEnd === shiftOut && styles.typeOptionActive,
                        ]}
                        onPress={() => {
                          setShortStart(lastPresetStart)
                          setShortEnd(shiftOut)
                        }}
                      >
                        <Text
                          style={[
                            styles.typeOptionText,
                            shortStart === lastPresetStart && shortEnd === shiftOut && styles.typeOptionTextActive,
                          ]}
                        >
                          {`Last ${Math.min(slMax, slLastH)}h (${lastPresetStart}–${shiftOut})`}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                  <View style={styles.typeSelector}>
                    <TimePickerField
                      value={shortStart}
                      placeholder={`From (${lastPresetStart})`}
                      title="Short Leave Start (24-Hour)"
                      onChange={setShortStart}
                      style={{ flex: 1, marginBottom: 0 }}
                    />
                    <TimePickerField
                      value={shortEnd}
                      placeholder={`To (${shiftOut})`}
                      title="Short Leave End (24-Hour)"
                      onChange={setShortEnd}
                      style={{ flex: 1, marginBottom: 0 }}
                    />
                  </View>
                  <Text style={{ fontSize: 11, color: '#64748B', marginTop: 4 }}>
                    {slAllowMid
                      ? `Allowed anytime within shift (${shiftIn}–${shiftOut}, max ${slMax}h).`
                      : `Allowed only in first ${slFirstH}h or last ${slLastH}h of shift (max ${slMax}h).`}
                    {slMonthly > 0 ? ` Monthly cap: ${slMonthly}/month.` : ''} 1h break is covered.
                  </Text>
                </>
                )
              })()}

              <Text style={styles.inputLabel}>Pay Option</Text>
              <View style={styles.typeSelector}>
                <TouchableOpacity
                  style={[styles.typeOption, isPaid === 1 && styles.typeOptionActive]}
                  onPress={() => setIsPaid(1)}
                >
                  <Text style={[styles.typeOptionText, isPaid === 1 && styles.typeOptionTextActive]}>
                    Paid ({Number(leaveBalance).toFixed(1)}d)
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.typeOption, isPaid === 0 && styles.typeOptionActive]}
                  onPress={() => setIsPaid(0)}
                >
                  <Text style={[styles.typeOptionText, isPaid === 0 && styles.typeOptionTextActive]}>
                    Unpaid (LOP)
                  </Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.inputLabel}>From Date *</Text>
              <DatePickerField
                value={fromDate}
                placeholder="Select From Date"
                onPress={() => setDatePickerTarget('from')}
              />

              <Text style={styles.inputLabel}>To Date *</Text>
              <DatePickerField
                value={toDate}
                placeholder="Select To Date"
                onPress={() => setDatePickerTarget('to')}
              />

              {loadingPreview && fromDate && toDate ? (
                <View style={styles.splitSummaryBox}>
                  <Text style={styles.splitSummaryLine}>Checking working days & leave balance...</Text>
                </View>
              ) : applyPreview && !applyPreview.can_submit ? (
                <View style={styles.splitErrorBox}>
                  <Text style={styles.splitErrorTitle}>Cannot Apply Leave on Off Day</Text>
                  <Text style={styles.splitErrorText}>
                    {applyPreview.error || 'Selected date is a Week Off (Sat/Sun) or Company Holiday.'}
                  </Text>
                </View>
              ) : applyPreview && applyPreview.can_submit ? (
                <View style={styles.splitSummaryBox}>
                  <Text style={styles.splitSummaryTitle}>Leave Calculation Preview</Text>
                  <Text style={styles.splitSummaryLine}>
                    Working Days Counted: <Text style={styles.splitBold}>{applyPreview.working_days_count} day(s)</Text>
                    {applyPreview.excluded_off_dates?.length > 0
                      ? ` (out of ${applyPreview.total_calendar_days} calendar days)`
                      : ''}
                  </Text>
                  {applyPreview.excluded_off_dates?.length > 0 && (
                    <Text style={styles.splitSkippedNote}>
                      Skipped automatically: {applyPreview.excluded_off_dates.map((d) => `${d.date} (${d.reason})`).join(', ')}
                    </Text>
                  )}
                  {leaveType === 'full' && isPaid === 1 && (
                    <Text style={[styles.splitSummaryLine, { marginTop: 4 }]}>
                      Paid Leave Used: <Text style={[styles.splitBold, { color: '#059669' }]}>{applyPreview.paid_days_used}d</Text>
                      {applyPreview.unpaid_days_count > 0 ? (
                        <Text style={{ color: '#B45309', fontWeight: '800' }}>
                          {`  •  Auto Unpaid: ${applyPreview.unpaid_days_count}d`}
                        </Text>
                      ) : null}
                      {` (Bal after: ${applyPreview.remaining_balance_after}d)`}
                    </Text>
                  )}
                </View>
              ) : null}

              <Text style={styles.inputLabel}>Reason / Remarks</Text>
              <TextInput
                style={[styles.modalInput, { height: 76, textAlignVertical: 'top' }]}
                placeholder="State the reason for your leave request..."
                placeholderTextColor="#94A3B8"
                multiline
                value={reason}
                onChangeText={setReason}
              />

              <Text style={styles.inputLabel}>Proof Image / Document (Optional)</Text>
              <View style={styles.chatActionsRow}>
                <TouchableOpacity
                  style={styles.chatImgBtn}
                  onPress={() => pickImageFile(setApplyImage, false)}
                >
                  <Ionicons name="images-outline" size={16} color="#4F46E5" />
                  <Text style={styles.chatImgBtnText}>Gallery</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.chatImgBtn}
                  onPress={() => pickImageFile(setApplyImage, true)}
                >
                  <Ionicons name="camera-outline" size={16} color="#4F46E5" />
                  <Text style={styles.chatImgBtnText}>Camera</Text>
                </TouchableOpacity>
              </View>
              {applyImage && (
                <View style={styles.previewChip}>
                  <Text style={styles.previewChipText} numberOfLines={1}>
                    Selected: {applyImage.name}
                  </Text>
                  <TouchableOpacity onPress={() => setApplyImage(null)}>
                    <Ionicons name="close-circle" size={16} color="#DC2626" />
                  </TouchableOpacity>
                </View>
              )}

              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={styles.cancelBtn}
                  onPress={() => setShowApplyModal(false)}
                >
                  <Text style={styles.cancelBtnText}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.saveBtn,
                    (submitting || (applyPreview && !applyPreview.can_submit)) && { opacity: 0.5 },
                  ]}
                  onPress={handleApplyLeave}
                  disabled={submitting || Boolean(applyPreview && !applyPreview.can_submit)}
                >
                  {submitting ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.saveBtnText}>Submit Leave</Text>
                  )}
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardModalOverlay>
      </Modal>

      <ImagePreviewModal
        imageUrl={previewImage}
        title="Leave Proof Preview"
        onClose={() => setPreviewImage(null)}
      />

      <DatePickerModal
        visible={Boolean(datePickerTarget)}
        value={datePickerTarget === 'to' ? toDate || fromDate : fromDate}
        title={datePickerTarget === 'to' ? 'Select To Date' : 'Select From Date'}
        minDate={datePickerTarget === 'to' && fromDate ? fromDate : null}
        disabledWeekdays={offWeekdays}
        disabledDates={holidayDates}
        onSelect={(picked) => {
          if (datePickerTarget === 'from') {
            setFromDate(picked)
            if (leaveType !== 'full' || !toDate || picked > toDate) {
              setToDate(picked)
            }
          } else if (datePickerTarget === 'to') {
            setToDate(picked)
          }
        }}
        onClose={() => setDatePickerTarget(null)}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadingText: { marginTop: 12, fontSize: 14, color: '#64748B', fontWeight: '600' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 48,
    paddingBottom: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  backBtn: { padding: 6 },
  applyBtn: { padding: 4 },
  topTitle: { fontSize: 17, fontWeight: '800', color: '#0F172A' },
  balanceCard: {
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 6,
    padding: 14,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  balanceInfo: { flex: 1 },
  balanceLabel: { fontSize: 11, color: '#64748B', fontWeight: '700', textTransform: 'uppercase' },
  balanceValue: { fontSize: 22, fontWeight: '900', color: '#4F46E5', marginTop: 2 },
  balanceUnit: { fontSize: 13, fontWeight: '600', color: '#64748B' },
  balanceIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBar: { flexDirection: 'row', paddingHorizontal: 16, paddingVertical: 10, gap: 8 },
  tabItem: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabItemActive: { backgroundColor: '#4F46E5' },
  tabText: { fontSize: 13, fontWeight: '700', color: '#64748B' },
  tabTextActive: { color: '#FFFFFF' },
  searchSection: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 6 },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 40,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  searchInput: { flex: 1, marginLeft: 8, fontSize: 14, color: '#0F172A' },
  filterSection: { paddingVertical: 6 },
  filterScroll: { paddingHorizontal: 16, gap: 8 },
  filterPill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  filterPillActive: { backgroundColor: '#4F46E5', borderColor: '#4F46E5' },
  filterPillText: { fontSize: 12, fontWeight: '700', color: '#64748B' },
  filterPillTextActive: { color: '#FFFFFF' },
  listContent: { paddingHorizontal: 16, paddingTop: 6, paddingBottom: 40 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardTopRow: { flexDirection: 'row', alignItems: 'center' },
  idBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: '#F1F5F9',
    marginRight: 10,
  },
  idBadgeText: { fontSize: 12, fontWeight: '800', color: '#475569' },
  cardEmpWrap: { flex: 1 },
  empName: { fontSize: 15, fontWeight: '800', color: '#0F172A' },
  empIdSub: { fontSize: 11, color: '#64748B', marginTop: 1 },
  statusPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, borderWidth: 1 },
  statusPillText: { fontSize: 11, fontWeight: '800', textTransform: 'uppercase' },
  metaRow: { flexDirection: 'row', alignItems: 'center', marginTop: 10, gap: 12 },
  metaItem: { flexDirection: 'row', alignItems: 'center' },
  metaLabel: { fontSize: 12, color: '#64748B', fontWeight: '600' },
  metaVal: { fontSize: 12, color: '#0F172A', fontWeight: '700' },
  typeBadgeRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8, flexWrap: 'wrap' },
  typeBadge: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  paidBadge: { backgroundColor: '#ECFDF5' },
  unpaidBadge: { backgroundColor: '#FEF2F2' },
  typeBadgeText: { fontSize: 11, fontWeight: '800' },
  reasonBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    padding: 10,
    marginTop: 10,
    borderWidth: 1,
    borderColor: '#F1F5F9',
  },
  reasonLabel: { fontSize: 10, fontWeight: '800', color: '#94A3B8', marginBottom: 4, letterSpacing: 0.5 },
  reasonText: { fontSize: 13, color: '#334155', lineHeight: 18 },
  cardAttachLink: { flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 4 },
  cardAttachText: { fontSize: 12, color: '#4F46E5', fontWeight: '700' },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    gap: 8,
  },
  viewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#93C5FD',
    backgroundColor: '#EFF6FF',
  },
  viewBtnText: { fontSize: 12, fontWeight: '700', color: '#2563EB' },
  approveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: '#16A34A',
  },
  approveBtnText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },
  rejectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: '#DC2626',
  },
  rejectBtnText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },
  cancelActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#FDE68A',
    backgroundColor: '#FFFBEB',
  },
  cancelActionBtnText: { fontSize: 12, fontWeight: '700', color: '#D97706' },
  emptyContainer: { alignItems: 'center', justifyContent: 'center', paddingVertical: 48 },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: '#0F172A', marginTop: 12 },
  emptySub: { fontSize: 13, color: '#64748B', marginTop: 4, textAlign: 'center', paddingHorizontal: 20 },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalCard: { backgroundColor: '#FFFFFF', borderRadius: 16, width: '100%', maxHeight: '88%', padding: 18 },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 14,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  modalTitle: { fontSize: 17, fontWeight: '800', color: '#0F172A' },
  modalSub: { fontSize: 13, color: '#64748B', marginTop: 2 },
  viewModalScroll: { paddingBottom: 16 },
  viewBadgeRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  viewInfoSection: { marginBottom: 12 },
  viewInfoLabel: { fontSize: 11, fontWeight: '800', color: '#94A3B8', marginBottom: 6, letterSpacing: 0.5 },
  viewInfoBox: { backgroundColor: '#F8FAFC', borderRadius: 10, padding: 12, borderWidth: 1, borderColor: '#E2E8F0' },
  viewInfoRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 },
  viewRowTitle: { fontSize: 13, color: '#64748B', fontWeight: '600' },
  viewRowVal: { fontSize: 13, color: '#0F172A', fontWeight: '700' },
  viewReasonContent: { fontSize: 14, color: '#334155', lineHeight: 20 },
  modalProofImg: { width: '100%', height: 160, borderRadius: 10, backgroundColor: '#F1F5F9', marginBottom: 8 },
  openDocBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: '#EEF2FF',
    borderRadius: 8,
    alignSelf: 'flex-start',
  },
  openDocBtnText: { fontSize: 12, fontWeight: '700', color: '#4F46E5' },
  lockBanner: { padding: 10, borderRadius: 8, borderWidth: 1, marginBottom: 12 },
  chatContainer: {
    marginTop: 4,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  noMsgsText: { fontSize: 12.5, color: '#64748B', fontStyle: 'italic', marginBottom: 10 },
  chatBubble: { padding: 10, borderRadius: 10, marginBottom: 8, borderWidth: 1 },
  chatBubbleMine: { backgroundColor: '#EEF2FF', borderColor: '#C7D2FE', marginLeft: 18 },
  chatBubbleOther: { backgroundColor: '#FFFFFF', borderColor: '#E2E8F0', marginRight: 18 },
  chatMetaRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  chatSender: { fontSize: 11, fontWeight: '800', color: '#4338CA' },
  chatTime: { fontSize: 10, color: '#94A3B8' },
  chatMsgText: { fontSize: 13, color: '#0F172A', lineHeight: 18 },
  chatComposer: { marginTop: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#E2E8F0' },
  chatInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: '#0F172A',
    marginBottom: 8,
    minHeight: 44,
  },
  chatActionsRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  chatImgBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  chatImgBtnText: { fontSize: 12, fontWeight: '700', color: '#4F46E5' },
  chatSendBtn: {
    flex: 1,
    backgroundColor: '#4F46E5',
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chatSendBtnText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  previewChip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    marginTop: 8,
  },
  previewChipText: { flex: 1, fontSize: 12, fontWeight: '600', color: '#059669', marginRight: 6 },
  modalActionStrip: { marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#F1F5F9' },
  modalBtnRow: { flexDirection: 'row', gap: 8 },
  modalActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 8,
  },
  modalActionBtnText: { fontSize: 12.5, fontWeight: '700', color: '#FFFFFF' },
  inputLabel: { fontSize: 12, fontWeight: '700', color: '#475569', marginBottom: 6, marginTop: 10 },
  typeSelector: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  typeOption: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
  },
  typeOptionActive: { borderColor: '#4F46E5', backgroundColor: '#EEF2FF' },
  typeOptionText: { fontSize: 11.5, fontWeight: '700', color: '#64748B', textAlign: 'center' },
  typeOptionTextActive: { color: '#4F46E5' },
  modalInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
    color: '#0F172A',
    marginBottom: 10,
  },
  modalActions: { flexDirection: 'row', gap: 12, marginTop: 16 },
  cancelBtn: { flex: 1, paddingVertical: 12, borderRadius: 8, backgroundColor: '#F1F5F9', alignItems: 'center' },
  cancelBtnText: { fontSize: 14, fontWeight: '700', color: '#64748B' },
  saveBtn: { flex: 2, paddingVertical: 12, borderRadius: 8, backgroundColor: '#4F46E5', alignItems: 'center' },
  saveBtnText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
  splitSummaryBox: {
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
    borderRadius: 10,
    padding: 10,
    marginTop: 8,
    marginBottom: 4,
  },
  splitSummaryTitle: { fontSize: 11.5, fontWeight: '800', color: '#3730A3', marginBottom: 4 },
  splitSummaryLine: { fontSize: 12, color: '#334155', lineHeight: 17 },
  splitBold: { fontWeight: '800', color: '#0F172A' },
  splitSkippedNote: { fontSize: 11, color: '#475569', marginTop: 4 },
  splitErrorBox: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 10,
    padding: 10,
    marginTop: 8,
    marginBottom: 4,
  },
  splitErrorTitle: { fontSize: 12, fontWeight: '800', color: '#B91C1C', marginBottom: 2 },
  splitErrorText: { fontSize: 11.5, color: '#991B1B', lineHeight: 16 },
})
