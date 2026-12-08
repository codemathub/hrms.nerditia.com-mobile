import React, { useState, useEffect } from 'react'
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  TextInput,
  RefreshControl,
  Modal,
  ScrollView,
  Alert,
  Switch,
  Image,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import api, { getBaseUrl } from '../api/client'
import { resolveUploadUrl } from '../components/ImagePreviewModal'
import { useAuth } from '../context/AuthContext'
import { useAutoRefresh } from '../context/SyncContext'
import { getDayStatusDisplay } from '../utils/attendanceStatus'
import { formatHoursText } from '../utils/date'
import { KeyboardModalOverlay } from '../components/KeyboardModalOverlay'
import DailyAttendanceSummaryCard from '../components/DailyAttendanceSummaryCard'
import { TimePickerField } from '../components/TimePickerModal'

export default function AdminAttendanceScreen({ onBack }) {
  const { isAdmin, hasPermission } = useAuth()
  const canViewAttendance = hasPermission('view_other_attendance')
  const canEditAttendance = hasPermission('edit_other_attendance')
  const [employees, setEmployees] = useState([])
  const [selectedEmpId, setSelectedEmpId] = useState('')
  const [currentDate, setCurrentDate] = useState(new Date())
  const [gridDays, setGridDays] = useState([])
  const [shiftSettings, setShiftSettings] = useState(null)
  const [statusFilter, setStatusFilter] = useState('all') // 'all' | 'present' | 'leave' | 'absent'
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  // Employee Picker Modal
  const [showEmpPicker, setShowEmpPicker] = useState(false)
  const [empSearch, setEmpSearch] = useState('')

  // Edit Day Modal
  const [showEditModal, setShowEditModal] = useState(false)
  const [editingDay, setEditingDay] = useState(null)
  const [savingDay, setSavingDay] = useState(false)
  const [showTodayReport, setShowTodayReport] = useState(false)

  const monthString = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, '0')}`

  useEffect(() => {
    if (!canViewAttendance) {
      Alert.alert(
        'Access Denied',
        'You do not have permission to view other employees\' attendance records.',
        [{ text: 'Go Back', onPress: onBack }]
      )
      return
    }
    fetchEmployees()
    api.get('/admin/settings/current').then((res) => {
      if (res.data) setShiftSettings(res.data)
    }).catch(() => {})
  }, [canViewAttendance])

  useEffect(() => {
    if (selectedEmpId) {
      fetchAttendanceGrid()
    }
  }, [selectedEmpId, monthString])

  useAutoRefresh(
    ['attendance', 'leaves', 'missed_punch'],
    () => fetchAttendanceGrid(true),
    Boolean(selectedEmpId && !showEditModal)
  )

  const fetchEmployees = async () => {
    try {
      const res = await api.get('/users?status=1')
      const emps = (res.data || []).filter((u) => u.user_type !== 1)
      setEmployees(emps)
      if (emps.length > 0 && !selectedEmpId) {
        setSelectedEmpId(emps[0].employee_id)
      }
    } catch (err) {
      console.warn('Employees fetch error:', err.message)
    }
  }

  const fetchAttendanceGrid = async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const res = await api.get('/admin/attendance', {
        params: { employee_id: selectedEmpId, month: monthString },
      })
      setGridDays(res.data?.days || [])
    } catch (err) {
      console.warn('Attendance grid error:', err.message)
    } finally {
      if (!silent) setLoading(false)
      setRefreshing(false)
    }
  }

  const changeMonth = (offset) => {
    setCurrentDate((prev) => {
      const d = new Date(prev)
      d.setMonth(d.getMonth() + offset)
      return d
    })
  }

  const formatMonthLabel = () => {
    return currentDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
  }

  const selectedEmployeeObj = employees.find((e) => e.employee_id === selectedEmpId)

  const openEditModal = (dayItem) => {
    if (!canEditAttendance) {
      Alert.alert('Read-Only Access', 'Master Admin has disabled editing other employees\' attendance.')
      return
    }
    const a = dayItem.attendance || {}
    const defIn = shiftSettings?.check_in_time || '09:30'
    const defOut = shiftSettings?.check_out_time || '18:30'
    setEditingDay({
      date: dayItem.date,
      in_time: a.in_time ? a.in_time.slice(11, 16) : defIn,
      out_time: a.out_time ? a.out_time.slice(11, 16) : defOut,
      lunch_minutes: String(a.lunch_minutes || 0),
      power1_minutes: String(a.power1_minutes || 0),
      power2_minutes: String(a.power2_minutes || 0),
      is_paid_leave: Boolean(a.is_paid_leave),
      leave_duration: a.leave_duration || 'full',
      half_slot: a.half_slot || 'first_half',
      short_start_time: a.short_start_time || '',
      short_end_time: a.short_end_time || '',
      short_leave_hours: a.short_leave_hours || 0,
      leave_status: a.leave_status || '',
      is_absent: Boolean(a.is_absent),
    })
    setShowEditModal(true)
  }

  const handleSaveDay = async () => {
    if (!canEditAttendance) {
      Alert.alert('Permission Denied', 'You do not have permission to edit employee attendance records.')
      return
    }
    if (!editingDay) return
    setSavingDay(true)
    try {
      const isFullAbsentOrFullPaid =
        editingDay.is_absent ||
        (editingDay.is_paid_leave && (editingDay.leave_duration || 'full') === 'full')
      const inDateTime = isFullAbsentOrFullPaid ? null : `${editingDay.date}T${editingDay.in_time}:00`
      const outDateTime = isFullAbsentOrFullPaid ? null : `${editingDay.date}T${editingDay.out_time}:00`

      await api.put(`/admin/attendance/${editingDay.date}`, {
        employee_id: selectedEmpId,
        in_time: inDateTime,
        out_time: outDateTime,
        lunch_minutes: parseInt(editingDay.lunch_minutes, 10) || 0,
        power1_minutes: parseInt(editingDay.power1_minutes, 10) || 0,
        power2_minutes: parseInt(editingDay.power2_minutes, 10) || 0,
        is_paid_leave: editingDay.is_paid_leave ? 1 : 0,
        leave_duration: editingDay.leave_duration,
        half_slot: editingDay.leave_duration === 'half' ? editingDay.half_slot : null,
        short_start_time: editingDay.leave_duration === 'short' ? editingDay.short_start_time || null : null,
        short_end_time: editingDay.leave_duration === 'short' ? editingDay.short_end_time || null : null,
        short_leave_hours: editingDay.leave_duration === 'short' ? Number(editingDay.short_leave_hours || 0) : 0,
        leave_status: editingDay.is_paid_leave ? 'approved' : editingDay.leave_status || null,
        is_absent: editingDay.is_absent ? 1 : 0,
      })

      Alert.alert('Saved', `Attendance for ${editingDay.date} updated.`)
      setShowEditModal(false)
      fetchAttendanceGrid()
    } catch (err) {
      Alert.alert('Save Failed', err.response?.data?.detail || 'Failed to update attendance.')
    } finally {
      setSavingDay(false)
    }
  }

  const renderDayItem = ({ item }) => {
    const a = item.attendance
    const isPresent = a && a.in_time && !a.is_absent
    const statusInfo = getDayStatusDisplay({ ...(a || {}), ...item }, false)

    return (
      <TouchableOpacity
        style={styles.dayCard}
        onPress={() => openEditModal(item)}
        activeOpacity={0.8}
      >
        <View style={styles.dayCardDateCol}>
          <Text style={styles.dayDateNumber}>{item.date.slice(8, 10)}</Text>
          <Text style={styles.dayName}>{item.day_name}</Text>
        </View>

        <View style={styles.dayCardDetails}>
          <View style={styles.dayStatusRow}>
            <View style={[styles.statusBadge, { backgroundColor: statusInfo.bg }]}>
              <Text style={[styles.statusBadgeText, { color: statusInfo.color }]}>
                {statusInfo.label}
              </Text>
            </View>
            {statusInfo.payLabel && (
              <View style={[styles.statusBadge, { backgroundColor: statusInfo.payBg }]}>
                <Text style={[styles.statusBadgeText, { color: statusInfo.payColor }]}>
                  {statusInfo.payLabel}
                </Text>
              </View>
            )}
            {statusInfo.reason ? (
              <Text style={{ fontSize: 11, color: '#64748B', fontWeight: '600' }}>
                {statusInfo.reason}
              </Text>
            ) : null}

            {a?.total_ot_hours > 0 && (
              <Text style={styles.otBadgeText}>OT: +{formatHoursText(a.total_ot_hours)}</Text>
            )}
          </View>

          {isPresent ? (
            <>
              <Text style={styles.timesText}>
                IN: {a.in_time ? a.in_time.slice(11, 16) : '--'} • OUT:{' '}
                {a.out_time ? a.out_time.slice(11, 16) : 'In Shift'}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                <Text style={styles.hoursSub}>
                  Worked: {formatHoursText(a.worked_hours)} • Productive: {formatHoursText(a.productive_hours)}
                </Text>
                {(item.break_deduction_hours || a.break_deduction_hours || 0) > 0 && (
                  <TouchableOpacity
                    onPress={() =>
                      Alert.alert(
                        'Productive Hours Deducted',
                        item.break_deduction_reason ||
                          a.break_deduction_reason ||
                          `Break overage: -${formatHoursText(item.break_deduction_hours || a.break_deduction_hours)} deducted from productive hours.`
                      )
                    }
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 3,
                      backgroundColor: '#FEF2F2',
                      borderWidth: 1,
                      borderColor: '#FECACA',
                      paddingHorizontal: 6,
                      paddingVertical: 1,
                      borderRadius: 6,
                    }}
                  >
                    <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#DC2626' }}>
                      -{formatHoursText(item.break_deduction_hours || a.break_deduction_hours)}
                    </Text>
                    <Ionicons name="information-circle-outline" size={12} color="#DC2626" />
                  </TouchableOpacity>
                )}
              </View>
              {a.in_location ? (
                <Text style={styles.locationSub} numberOfLines={1}>
                  📍 {a.in_location}
                </Text>
              ) : null}
            </>
          ) : (
            <Text style={styles.noPunchSub}>Tap to manual punch / record day</Text>
          )}
        </View>

        <View style={styles.editIconWrap}>
          <Ionicons name="pencil" size={16} color="#4F46E5" />
        </View>
      </TouchableOpacity>
    )
  }

  return (
    <View style={styles.container}>
      {/* Top Header */}
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={onBack} activeOpacity={0.7}>
          <Ionicons name="arrow-back" size={24} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.topBarTitle}>Manage Attendance</Text>
        <TouchableOpacity
          style={{ backgroundColor: '#EEF2FF', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 }}
          onPress={() => setShowTodayReport(true)}
        >
          <Text style={{ fontSize: 12, fontWeight: '700', color: '#4F46E5' }}>Today Report</Text>
        </TouchableOpacity>
      </View>

      <Modal
        visible={showTodayReport}
        animationType="slide"
        transparent
        onRequestClose={() => setShowTodayReport(false)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.5)', justifyContent: 'flex-end' }}>
          <View style={{ backgroundColor: '#F8FAFC', borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '88%', padding: 14 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <Text style={{ fontSize: 16, fontWeight: '800', color: '#0F172A' }}>Today Report</Text>
              <TouchableOpacity onPress={() => setShowTodayReport(false)}>
                <Ionicons name="close" size={24} color="#64748B" />
              </TouchableOpacity>
            </View>
            <ScrollView>
              <DailyAttendanceSummaryCard showEmployees={true} />
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Employee Selector Bar */}
      <TouchableOpacity
        style={styles.empSelectorBar}
        onPress={() => setShowEmpPicker(true)}
        activeOpacity={0.8}
      >
        <View style={styles.empSelectorLeft}>
          {selectedEmployeeObj?.profile_image ? (
            <Image
              source={{ uri: resolveUploadUrl(selectedEmployeeObj.profile_image, getBaseUrl()) }}
              style={[styles.empAvatar, { borderWidth: 1, borderColor: '#C7D2FE' }]}
            />
          ) : (
            <View style={styles.empAvatar}>
              <Text style={styles.empAvatarText}>
                {(selectedEmployeeObj?.user_name || 'U').substring(0, 2).toUpperCase()}
              </Text>
            </View>
          )}
          <View style={{ marginLeft: 10 }}>
            <Text style={styles.empSelectorName}>
              {selectedEmployeeObj?.user_name || 'Select Employee'}
            </Text>
            <Text style={styles.empSelectorSub}>
              {selectedEmployeeObj?.designation} • ID: {selectedEmpId}
            </Text>
          </View>
        </View>
        <Ionicons name="chevron-down" size={20} color="#4F46E5" />
      </TouchableOpacity>

      {/* Month Navigator */}
      <View style={styles.monthNav}>
        <TouchableOpacity style={styles.monthArrow} onPress={() => changeMonth(-1)}>
          <Ionicons name="chevron-back" size={20} color="#4F46E5" />
        </TouchableOpacity>
        <View style={styles.monthTitleWrap}>
          <Ionicons name="calendar-outline" size={16} color="#4F46E5" style={{ marginRight: 6 }} />
          <Text style={styles.monthTitleText}>{formatMonthLabel()}</Text>
        </View>
        <TouchableOpacity style={styles.monthArrow} onPress={() => changeMonth(1)}>
          <Ionicons name="chevron-forward" size={20} color="#4F46E5" />
        </TouchableOpacity>
      </View>

      {/* Day Status Filter Chips */}
      <View style={{ backgroundColor: '#FFFFFF', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#E2E8F0' }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}>
          {[
            { id: 'all', label: 'All Days' },
            { id: 'present', label: 'Present' },
            { id: 'leave', label: 'Leave' },
            { id: 'week_off', label: 'Week Off' },
            { id: 'holiday', label: 'Holiday' },
            { id: 'absent', label: 'Absent' },
          ].map((f) => {
            const sel = statusFilter === f.id
            return (
              <TouchableOpacity
                key={f.id}
                onPress={() => setStatusFilter(f.id)}
                style={{ paddingHorizontal: 12, paddingVertical: 5, borderRadius: 16, backgroundColor: sel ? '#4F46E5' : '#F1F5F9', borderWidth: 1, borderColor: sel ? '#4F46E5' : '#E2E8F0' }}
              >
                <Text style={{ fontSize: 12, fontWeight: '700', color: sel ? '#FFFFFF' : '#64748B' }}>{f.label}</Text>
              </TouchableOpacity>
            )
          })}
        </ScrollView>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#4F46E5" />
          <Text style={styles.loadingText}>Loading attendance days...</Text>
        </View>
      ) : (
        <FlatList
          data={gridDays.filter((item) => {
            if (statusFilter === 'all') return true
            const code = item.status_code
            if (statusFilter === 'absent') return code === 'absent' || Boolean(item.is_absent)
            if (statusFilter === 'leave') return code === 'leave' || code === 'half_leave' || code === 'short_leave'
            if (statusFilter === 'week_off') return code === 'week_off'
            if (statusFilter === 'holiday') return code === 'holiday'
            if (statusFilter === 'present') return code === 'present'
            return true
          })}
          keyExtractor={(item) => item.date}
          renderItem={renderDayItem}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true)
                fetchAttendanceGrid()
              }}
            />
          }
        />
      )}

      {/* Modal 1: Employee Picker */}
      <Modal visible={showEmpPicker} animationType="slide" transparent>
        <KeyboardModalOverlay style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Select Staff Member</Text>
              <TouchableOpacity onPress={() => setShowEmpPicker(false)}>
                <Ionicons name="close" size={24} color="#64748B" />
              </TouchableOpacity>
            </View>

            <TextInput
              style={styles.pickerSearchInput}
              placeholder="Filter by name or employee ID..."
              value={empSearch}
              onChangeText={setEmpSearch}
              placeholderTextColor="#94A3B8"
            />

            <ScrollView style={{ maxHeight: 380 }} keyboardShouldPersistTaps="handled">
              {employees
                .filter(
                  (e) =>
                    e.user_name?.toLowerCase().includes(empSearch.toLowerCase()) ||
                    e.employee_id?.toLowerCase().includes(empSearch.toLowerCase())
                )
                .map((emp) => {
                  const isSel = emp.employee_id === selectedEmpId
                  return (
                    <TouchableOpacity
                      key={emp.employee_id}
                      style={[styles.empPickerItem, isSel && styles.empPickerItemActive]}
                      onPress={() => {
                        setSelectedEmpId(emp.employee_id)
                        setShowEmpPicker(false)
                      }}
                    >
                      {emp.profile_image ? (
                        <Image
                          source={{ uri: resolveUploadUrl(emp.profile_image, getBaseUrl()) }}
                          style={[styles.empAvatar, { borderWidth: 1, borderColor: '#C7D2FE' }]}
                        />
                      ) : (
                        <View style={styles.empAvatar}>
                          <Text style={styles.empAvatarText}>
                            {(emp.user_name || 'U').substring(0, 2).toUpperCase()}
                          </Text>
                        </View>
                      )}
                      <View style={{ flex: 1, marginLeft: 10 }}>
                        <Text style={styles.empPickerName}>{emp.user_name}</Text>
                        <Text style={styles.empPickerSub}>
                          {emp.designation} • ID: {emp.employee_id}
                        </Text>
                      </View>
                      {isSel && <Ionicons name="checkmark-circle" size={20} color="#4F46E5" />}
                    </TouchableOpacity>
                  )
                })}
            </ScrollView>
          </View>
        </KeyboardModalOverlay>
      </Modal>

      {/* Modal 2: Edit Day Attendance */}
      <Modal visible={showEditModal} animationType="slide" transparent>
        <KeyboardModalOverlay style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>Edit Attendance</Text>
                <Text style={styles.modalSub}>{editingDay?.date}</Text>
              </View>
              <TouchableOpacity onPress={() => setShowEditModal(false)}>
                <Ionicons name="close" size={24} color="#64748B" />
              </TouchableOpacity>
            </View>

            {editingDay && (
              <ScrollView contentContainerStyle={styles.modalScroll} keyboardShouldPersistTaps="handled">
                {/* Absent Switch */}
                <View style={styles.switchRow}>
                  <Text style={styles.switchLabel}>Mark as Absent / LOP</Text>
                  <Switch
                    value={editingDay.is_absent}
                    onValueChange={(val) =>
                      setEditingDay((p) => ({
                        ...p,
                        is_absent: val,
                        is_paid_leave: val ? false : p.is_paid_leave,
                      }))
                    }
                  />
                </View>

                {/* Paid Leave Switch */}
                <View style={styles.switchRow}>
                  <Text style={styles.switchLabel}>Mark as Paid Leave</Text>
                  <Switch
                    value={editingDay.is_paid_leave}
                    onValueChange={(val) =>
                      setEditingDay((p) => ({
                        ...p,
                        is_paid_leave: val,
                        is_absent: val ? false : p.is_absent,
                      }))
                    }
                  />
                </View>

                {editingDay.is_paid_leave && (
                  <View style={{ marginBottom: 12 }}>
                    <Text style={styles.modalInputLabel}>Leave Duration Type</Text>
                    <View style={{ flexDirection: 'row', gap: 6, marginBottom: 8 }}>
                      {['full', 'half', 'short'].map((dur) => {
                        const sel = (editingDay.leave_duration || 'full') === dur
                        return (
                          <TouchableOpacity
                            key={dur}
                            onPress={() => setEditingDay((p) => ({ ...p, leave_duration: dur }))}
                            style={{
                              flex: 1,
                              paddingVertical: 7,
                              borderRadius: 8,
                              borderWidth: 1,
                              borderColor: sel ? '#4F46E5' : '#E2E8F0',
                              backgroundColor: sel ? '#EEF2FF' : '#F8FAFC',
                              alignItems: 'center',
                            }}
                          >
                            <Text style={{ fontSize: 12, fontWeight: '700', color: sel ? '#4F46E5' : '#64748B', textTransform: 'uppercase' }}>
                              {dur}
                            </Text>
                          </TouchableOpacity>
                        )
                      })}
                    </View>

                    {editingDay.leave_duration === 'half' && (
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        {[
                          { k: 'first_half', lbl: '1st Half' },
                          { k: 'second_half', lbl: '2nd Half' },
                        ].map((s) => {
                          const sel = (editingDay.half_slot || 'first_half') === s.k
                          return (
                            <TouchableOpacity
                              key={s.k}
                              onPress={() => setEditingDay((p) => ({ ...p, half_slot: s.k }))}
                              style={{
                                flex: 1,
                                paddingVertical: 7,
                                borderRadius: 8,
                                borderWidth: 1,
                                borderColor: sel ? '#4F46E5' : '#E2E8F0',
                                backgroundColor: sel ? '#EEF2FF' : '#F8FAFC',
                                alignItems: 'center',
                              }}
                            >
                              <Text style={{ fontSize: 12, fontWeight: '700', color: sel ? '#4F46E5' : '#64748B' }}>{s.lbl}</Text>
                            </TouchableOpacity>
                          )
                        })}
                      </View>
                    )}

                    {editingDay.leave_duration === 'short' && (
                      <View style={styles.rowTwo}>
                        <View style={{ flex: 1, marginRight: 8 }}>
                          <Text style={styles.modalInputLabel}>Short From (24h)</Text>
                          <TimePickerField
                            value={editingDay.short_start_time}
                            placeholder="14:00"
                            title="Short Leave Start (24h)"
                            onChange={(t) => setEditingDay((p) => ({ ...p, short_start_time: t }))}
                          />
                        </View>
                        <View style={{ flex: 1, marginLeft: 8 }}>
                          <Text style={styles.modalInputLabel}>Short To (24h)</Text>
                          <TimePickerField
                            value={editingDay.short_end_time}
                            placeholder="16:00"
                            title="Short Leave End (24h)"
                            onChange={(t) => setEditingDay((p) => ({ ...p, short_end_time: t }))}
                          />
                        </View>
                      </View>
                    )}
                  </View>
                )}

                {(!editingDay.is_absent && !(editingDay.is_paid_leave && editingDay.leave_duration === 'full')) && (
                  <>
                    <View style={styles.rowTwo}>
                      <View style={{ flex: 1, marginRight: 8 }}>
                        <Text style={styles.modalInputLabel}>IN Time (24h)</Text>
                        <TimePickerField
                          value={editingDay.in_time}
                          placeholder="09:30"
                          title="Punch IN Time (24h)"
                          onChange={(t) => setEditingDay((p) => ({ ...p, in_time: t }))}
                        />
                      </View>
                      <View style={{ flex: 1, marginLeft: 8 }}>
                        <Text style={styles.modalInputLabel}>OUT Time (24h)</Text>
                        <TimePickerField
                          value={editingDay.out_time}
                          placeholder="18:30"
                          title="Punch OUT Time (24h)"
                          onChange={(t) => setEditingDay((p) => ({ ...p, out_time: t }))}
                        />
                      </View>
                    </View>

                    <Text style={styles.modalInputLabel}>Lunch Break (Mins)</Text>
                    <TextInput
                      style={styles.modalInput}
                      value={editingDay.lunch_minutes}
                      onChangeText={(t) => setEditingDay((p) => ({ ...p, lunch_minutes: t }))}
                      keyboardType="numeric"
                    />

                    <View style={styles.rowTwo}>
                      <View style={{ flex: 1, marginRight: 8 }}>
                        <Text style={styles.modalInputLabel}>Power 1 (Mins)</Text>
                        <TextInput
                          style={styles.modalInput}
                          value={editingDay.power1_minutes}
                          onChangeText={(t) => setEditingDay((p) => ({ ...p, power1_minutes: t }))}
                          keyboardType="numeric"
                        />
                      </View>
                      <View style={{ flex: 1, marginLeft: 8 }}>
                        <Text style={styles.modalInputLabel}>Power 2 (Mins)</Text>
                        <TextInput
                          style={styles.modalInput}
                          value={editingDay.power2_minutes}
                          onChangeText={(t) => setEditingDay((p) => ({ ...p, power2_minutes: t }))}
                          keyboardType="numeric"
                        />
                      </View>
                    </View>
                  </>
                )}

                <TouchableOpacity
                  style={styles.modalSubmitBtn}
                  onPress={handleSaveDay}
                  disabled={savingDay}
                  activeOpacity={0.85}
                >
                  {savingDay ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.modalSubmitBtnText}>Save Attendance Day</Text>
                  )}
                </TouchableOpacity>
              </ScrollView>
            )}
          </View>
        </KeyboardModalOverlay>
      </Modal>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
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
    fontWeight: '600',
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
  backBtn: {
    padding: 6,
  },
  topBarTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
  },
  empSelectorBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  empSelectorLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  empAvatar: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#EEF2FF',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  empAvatarText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#4F46E5',
  },
  empSelectorName: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  empSelectorSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 1,
  },
  monthNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#F8FAFC',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  monthArrow: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: '#EEF2FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  monthTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  monthTitleText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  list: {
    padding: 16,
    paddingBottom: 40,
  },
  dayCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  dayCardDateCol: {
    width: 44,
    alignItems: 'center',
    borderRightWidth: 1,
    borderRightColor: '#F1F5F9',
    paddingRight: 8,
  },
  dayDateNumber: {
    fontSize: 16,
    fontWeight: '900',
    color: '#0F172A',
  },
  dayName: {
    fontSize: 11,
    fontWeight: '600',
    color: '#94A3B8',
  },
  dayCardDetails: {
    flex: 1,
    marginLeft: 10,
  },
  dayStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  statusBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  otBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#059669',
    marginLeft: 8,
  },
  timesText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1E293B',
  },
  hoursSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  locationSub: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 2,
  },
  noPunchSub: {
    fontSize: 12,
    color: '#94A3B8',
    fontStyle: 'italic',
  },
  editIconWrap: {
    padding: 6,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '85%',
    padding: 20,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
  },
  modalSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  pickerSearchInput: {
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    marginBottom: 10,
    color: '#0F172A',
  },
  empPickerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  empPickerItemActive: {
    backgroundColor: '#EEF2FF',
    borderRadius: 8,
    paddingHorizontal: 8,
  },
  empPickerName: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  empPickerSub: {
    fontSize: 12,
    color: '#64748B',
  },
  modalScroll: {
    paddingBottom: 24,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  switchLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1E293B',
  },
  rowTwo: {
    flexDirection: 'row',
  },
  modalInputLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 6,
    marginTop: 10,
  },
  modalInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0F172A',
  },
  modalSubmitBtn: {
    backgroundColor: '#4F46E5',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 20,
  },
  modalSubmitBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 15,
  },
})
