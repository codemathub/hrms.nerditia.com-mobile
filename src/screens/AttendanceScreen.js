import React, { useState, useEffect } from 'react'
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  ActivityIndicator,
  TouchableOpacity,
  RefreshControl,
  Alert,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import api from '../api/client'
import { useAuth } from '../context/AuthContext'
import { useAutoRefresh } from '../context/SyncContext'
import { getLocalDateString, getLocalMonthString, formatHoursText } from '../utils/date'
import { getDayStatusDisplay } from '../utils/attendanceStatus'
import { ListSkeleton } from '../components/Skeleton'

export default function AttendanceScreen({ onBack }) {
  const { isAdmin, isHR, hasPermission } = useAuth()
  const canManageAttendance = hasPermission('view_other_attendance')

  const [activeTab, setActiveTab] = useState(isAdmin ? 'team' : 'my') // 'my' | 'team'
  const effectiveTab = isAdmin ? 'team' : activeTab
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [records, setRecords] = useState([])
  const [myReport, setMyReport] = useState(null)
  const [currentDate, setCurrentDate] = useState(() => new Date())
  const monthString = getLocalMonthString(currentDate)

  useEffect(() => {
    fetchAttendance()
  }, [effectiveTab, monthString])

  useAutoRefresh(['attendance', 'reports', 'leaves', 'missed_punch', 'holidays'], () => fetchAttendance(true))

  const changeMonth = (offset) => {
    setCurrentDate((prev) => {
      const d = new Date(prev)
      d.setMonth(d.getMonth() + offset)
      return d
    })
  }

  const fetchAttendance = async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      if (effectiveTab === 'team' && canManageAttendance) {
        const res = await api.get('/attendance/break-queue', {
          params: { scope: 'all' },
        })
        setRecords(res.data || [])
      } else {
        const res = await api.get('/reports/my-attendance', {
          params: { month: monthString },
        })
        setMyReport(res.data || null)
        setRecords(res.data?.days || [])
      }
    } catch (err) {
      console.warn('Failed to fetch attendance:', err.message)
    } finally {
      if (!silent) setLoading(false)
      setRefreshing(false)
    }
  }

  const formatTime = (iso) => {
    if (!iso) return '--:--'
    if (/^\d{2}:\d{2}/.test(iso)) return iso.slice(0, 5)
    try {
      const d = new Date(iso)
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
    } catch {
      return iso
    }
  }

  const fmtBreak = (sec, min) => {
    const totalSec = sec > 0 ? sec : Math.round((min || 0) * 60)
    if (totalSec <= 0) return '0m'
    const m = Math.floor(totalSec / 60)
    const s = totalSec % 60
    return m === 0 ? `${s}s` : s > 0 ? `${m}m ${s}s` : `${m}m`
  }

  const handleMarkAbsent = (item) => {
    const todayStr = getLocalDateString()
    Alert.alert(
      'Mark Absent',
      `Mark ${item.user_name || item.employee_id} as Absent for ${todayStr}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm Absent',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.put(`/admin/attendance/${todayStr}`, {
                employee_id: item.employee_id,
                in_time: null,
                out_time: null,
                is_absent: 1,
              })
              Alert.alert('Updated', 'Employee marked as Absent.')
              fetchAttendance()
            } catch (err) {
              Alert.alert('Error', err.response?.data?.detail || 'Failed to mark absent.')
            }
          },
        },
      ]
    )
  }

  const renderItem = ({ item }) => {
    const isTeam = effectiveTab === 'team'
    const isPresent = Boolean(item.in_time)
    const statusInfo = getDayStatusDisplay(item, isTeam)
    const workedVal = item.worked_hours !== undefined ? item.worked_hours : item.worked
    const dateLabel = item.att_date || (item.date ? `${item.date} (${item.day_name || ''})` : 'Today')

    return (
      <View style={styles.recordCard}>
        <View style={styles.cardHeader}>
          <View style={{ flex: 1 }}>
            {isTeam && (
              <View style={styles.empBadge}>
                <Text style={styles.empName}>{item.user_name || item.employee_id}</Text>
                {item.designation && (
                  <Text style={styles.empDesig}>{item.designation}</Text>
                )}
              </View>
            )}
            <View style={styles.dateBlock}>
              <Ionicons name="calendar-outline" size={14} color="#64748B" />
              <Text style={styles.dateText}>{dateLabel}</Text>
            </View>
            {statusInfo.reason ? (
              <Text style={{ fontSize: 11, color: '#64748B', fontWeight: '600', marginTop: 2 }}>
                {statusInfo.reason}
              </Text>
            ) : null}
          </View>

          <View style={{ alignItems: 'flex-end', gap: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              <View style={[styles.statusBadge, { backgroundColor: statusInfo.bg, borderWidth: 1, borderColor: statusInfo.border }]}>
                <Text style={[styles.statusBadgeText, { color: statusInfo.color }]}>
                  {statusInfo.label}
                </Text>
              </View>
              {statusInfo.payLabel && (
                <View style={{ backgroundColor: statusInfo.payBg, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6 }}>
                  <Text style={{ fontSize: 10, fontWeight: '800', color: statusInfo.payColor }}>
                    {statusInfo.payLabel}
                  </Text>
                </View>
              )}
            </View>
            {(item.missed_punch_warning_no > 0 || item.penalty_hours > 0) && (
              <View style={{ flexDirection: 'row', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                {item.missed_punch_warning_no > 0 && (
                  <View style={{ backgroundColor: '#FEF3C7', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, borderWidth: 1, borderColor: '#FDE68A' }}>
                    <Text style={{ fontSize: 10, fontWeight: '800', color: '#B45309' }}>
                      Warn {item.missed_punch_warning_no}
                    </Text>
                  </View>
                )}
                {item.penalty_hours > 0 && (
                  <View style={{ backgroundColor: '#FEE2E2', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, borderWidth: 1, borderColor: '#FECACA' }}>
                    <Text style={{ fontSize: 10, fontWeight: '800', color: '#DC2626' }}>
                      -{formatHoursText(item.penalty_hours)}
                    </Text>
                  </View>
                )}
              </View>
            )}
          </View>
        </View>

        <View style={styles.timeRow}>
          <View style={styles.timeCol}>
            <Text style={styles.timeLabel}>PUNCH IN</Text>
            <Text style={styles.timeVal}>{formatTime(item.in_time)}</Text>
          </View>
          <View style={styles.timeDivider} />
          <View style={styles.timeCol}>
            <Text style={styles.timeLabel}>PUNCH OUT</Text>
            <Text style={styles.timeVal}>{formatTime(item.out_time)}</Text>
          </View>
          <View style={styles.timeDivider} />
          <View style={styles.timeCol}>
            <Text style={styles.timeLabel}>{isTeam ? 'WORKED' : 'PAYABLE'}</Text>
            <Text style={styles.timeValHighlight}>
              {isTeam
                ? workedVal !== undefined ? formatHoursText(workedVal) : '--'
                : formatHoursText(item.payable_hours ?? workedVal ?? 0)}
            </Text>
          </View>
        </View>

        {!isTeam && (item.breaks_seconds > 0 || item.breaks_minutes > 0 || item.ot_hours > 0 || (item.break_deduction_hours || 0) > 0) && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginTop: 8 }}>
            <Text style={{ fontSize: 11, color: '#64748B', fontWeight: '600' }}>
              Worked: {formatHoursText(item.worked)} • Break: {fmtBreak(item.breaks_seconds, item.breaks_minutes)}
            </Text>
            {item.ot_hours > 0 && (
              <Text style={{ fontSize: 11, color: '#4F46E5', fontWeight: '700' }}>
                +{formatHoursText(item.ot_hours)} OT
              </Text>
            )}
            {(item.break_deduction_hours || 0) > 0 && (
              <TouchableOpacity
                onPress={() =>
                  Alert.alert(
                    'Productive Hours Deducted',
                    item.break_deduction_reason ||
                      `Break overage: -${formatHoursText(item.break_deduction_hours)} deducted from productive hours.`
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
                  paddingVertical: 2,
                  borderRadius: 6,
                }}
              >
                <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#DC2626' }}>
                  -{formatHoursText(item.break_deduction_hours)}
                </Text>
                <Ionicons name="information-circle-outline" size={13} color="#DC2626" />
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* Real captured punch location */}
        {item.in_location && (
          <View style={styles.locationFooter}>
            <Ionicons name="location-outline" size={14} color="#64748B" />
            <Text style={styles.locationFooterText} numberOfLines={1}>
              {item.in_location}
            </Text>
          </View>
        )}

        {/* Master Admin 1-tap Mark Absent for missing punches */}
        {isTeam && !isPresent && !item.is_absent && isAdmin && (
          <TouchableOpacity
            style={styles.markAbsentBtn}
            onPress={() => handleMarkAbsent(item)}
          >
            <Ionicons name="person-remove-outline" size={14} color="#EF4444" />
            <Text style={styles.markAbsentBtnText}>Mark Absent for Today</Text>
          </TouchableOpacity>
        )}
      </View>
    )
  }

  return (
    <View style={styles.container}>
      {/* Top Header */}
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={onBack}>
          <Ionicons name="chevron-back" size={24} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.topTitle}>Attendance Logs</Text>
        <View style={{ width: 40 }} />
      </View>

      {/* Tabs for HR only (Admin sees strictly Team Live Status) */}
      {isHR && (
        <View style={styles.tabBar}>
          <TouchableOpacity
            style={[styles.tabItem, activeTab === 'my' && styles.tabItemActive]}
            onPress={() => setActiveTab('my')}
          >
            <Text style={[styles.tabText, activeTab === 'my' && styles.tabTextActive]}>
              My Attendance
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabItem, activeTab === 'team' && styles.tabItemActive]}
            onPress={() => setActiveTab('team')}
          >
            <Text style={[styles.tabText, activeTab === 'team' && styles.tabTextActive]}>
              Team Live Status ({records.length})
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Monthly Salary & Attendance Summary when viewing personal monthly report */}
      {effectiveTab === 'my' && (
        <View style={{ backgroundColor: '#FFFFFF', paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#E2E8F0', gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <TouchableOpacity onPress={() => changeMonth(-1)} style={{ padding: 6, backgroundColor: '#F1F5F9', borderRadius: 8 }}>
              <Ionicons name="chevron-back" size={18} color="#334155" />
            </TouchableOpacity>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, justifyContent: 'center' }}>
              <Text style={{ fontSize: 14, fontWeight: '800', color: '#0F172A' }}>
                {currentDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
              </Text>
              <View
                style={{
                  backgroundColor: (myReport?.missed_punch_warnings_count || 0) > 0 ? '#FEF3C7' : '#F1F5F9',
                  borderColor: (myReport?.missed_punch_warnings_count || 0) > 0 ? '#FDE68A' : '#E2E8F0',
                  borderWidth: 1,
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                  borderRadius: 99,
                }}
              >
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: '800',
                    color: (myReport?.missed_punch_warnings_count || 0) > 0 ? '#B45309' : '#64748B',
                  }}
                >
                  {myReport?.missed_punch_warnings_count || 0} Warnings
                </Text>
              </View>
            </View>
            <TouchableOpacity onPress={() => changeMonth(1)} style={{ padding: 6, backgroundColor: '#F1F5F9', borderRadius: 8 }}>
              <Ionicons name="chevron-forward" size={18} color="#334155" />
            </TouchableOpacity>
          </View>
          {myReport && (
            <>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <View style={{ flex: 1, backgroundColor: '#F8FAFC', borderRadius: 8, padding: 8, alignItems: 'center', borderWidth: 1, borderColor: '#E2E8F0' }}>
                  <Text style={{ fontSize: 10, color: '#64748B', fontWeight: '700' }}>Worked</Text>
                  <Text style={{ fontSize: 13, color: '#0F172A', fontWeight: '800' }}>{formatHoursText(myReport.total_worked)}</Text>
                </View>
                <View style={{ flex: 1, backgroundColor: '#F8FAFC', borderRadius: 8, padding: 8, alignItems: 'center', borderWidth: 1, borderColor: '#E2E8F0' }}>
                  <Text style={{ fontSize: 10, color: '#64748B', fontWeight: '700' }}>Payable</Text>
                  <Text style={{ fontSize: 13, color: '#4F46E5', fontWeight: '800' }}>{formatHoursText(myReport.total_payable_hours)}</Text>
                </View>
                <View style={{ flex: 1, backgroundColor: '#F8FAFC', borderRadius: 8, padding: 8, alignItems: 'center', borderWidth: 1, borderColor: '#E2E8F0' }}>
                  <Text style={{ fontSize: 10, color: '#64748B', fontWeight: '700' }}>1 Day</Text>
                  <Text style={{ fontSize: 13, color: '#0F172A', fontWeight: '800' }}>₹{myReport.per_day_salary || 0}</Text>
                </View>
                <View style={{ flex: 1.2, backgroundColor: '#ECFDF5', borderRadius: 8, padding: 8, alignItems: 'center', borderWidth: 1, borderColor: '#A7F3D0' }}>
                  <Text style={{ fontSize: 10, color: '#059669', fontWeight: '700' }}>Est. Salary</Text>
                  <Text style={{ fontSize: 13, color: '#047857', fontWeight: '900' }}>₹{Number(myReport.total_salary || 0).toLocaleString('en-IN')}</Text>
                </View>
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                <View style={{ backgroundColor: '#ECFDF5', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 }}>
                  <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#059669' }}>Present: {myReport.present_days || 0}</Text>
                </View>
                <View style={{ backgroundColor: '#EEF2FF', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 }}>
                  <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#4338CA' }}>Week Off (Paid): {myReport.week_off_days || 0}</Text>
                </View>
                <View style={{ backgroundColor: '#FFFBEB', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 }}>
                  <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#D97706' }}>Holiday (Paid): {myReport.holiday_days || 0}</Text>
                </View>
                <View style={{ backgroundColor: '#EFF6FF', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 }}>
                  <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#2563EB' }}>Paid Leave: {myReport.paid_leave_days || 0}</Text>
                </View>
                <View style={{ backgroundColor: '#F1F5F9', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 }}>
                  <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#475569' }}>Unpaid Leave: {myReport.unpaid_leave_days || 0}</Text>
                </View>
                <View style={{ backgroundColor: '#FEF2F2', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 }}>
                  <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#DC2626' }}>Absent: {myReport.absent_days || 0}</Text>
                </View>
              </View>
            </>
          )}
        </View>
      )}

      {loading && !refreshing ? (
        <ListSkeleton count={5} />
      ) : (
        <FlatList
          data={records}
          keyExtractor={(item, idx) => String(item.id || idx)}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true)
                fetchAttendance()
              }}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Ionicons name="time-outline" size={48} color="#94A3B8" />
              <Text style={styles.emptyText}>No attendance records found.</Text>
            </View>
          }
        />
      )}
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
    paddingBottom: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  backBtn: {
    padding: 6,
  },
  topTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  tabBar: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 8,
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  tabItem: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  tabItemActive: {
    backgroundColor: '#EEF2FF',
    borderColor: '#C7D2FE',
  },
  tabText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#64748B',
  },
  tabTextActive: {
    color: '#4F46E5',
    fontWeight: '700',
  },
  listContent: {
    padding: 16,
    paddingBottom: 36,
  },
  recordCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  empBadge: {
    marginBottom: 2,
  },
  empName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  empDesig: {
    fontSize: 11,
    color: '#64748B',
  },
  dateBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dateText: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '600',
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgePresent: {
    backgroundColor: '#DCFCE7',
  },
  badgeBreak: {
    backgroundColor: '#FEF3C7',
  },
  badgeOut: {
    backgroundColor: '#E2E8F0',
  },
  badgeAbsent: {
    backgroundColor: '#FEE2E2',
  },
  statusBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  badgeTextPresent: {
    color: '#15803D',
  },
  badgeTextBreak: {
    color: '#B45309',
  },
  badgeTextOut: {
    color: '#475569',
  },
  badgeTextAbsent: {
    color: '#B91C1C',
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 10,
  },
  timeCol: {
    alignItems: 'center',
    flex: 1,
  },
  timeDivider: {
    width: 1,
    height: 24,
    backgroundColor: '#E2E8F0',
  },
  timeLabel: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#94A3B8',
    marginBottom: 3,
    letterSpacing: 0.5,
  },
  timeVal: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1E293B',
  },
  timeValHighlight: {
    fontSize: 13,
    fontWeight: '800',
    color: '#4F46E5',
  },
  locationFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  locationFooterText: {
    fontSize: 11.5,
    color: '#64748B',
    flex: 1,
  },
  markAbsentBtn: {
    marginTop: 10,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#FEE2E2',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  markAbsentBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#EF4444',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyContainer: {
    alignItems: 'center',
    paddingVertical: 48,
  },
  emptyText: {
    marginTop: 12,
    fontSize: 14,
    color: '#94A3B8',
    fontWeight: '500',
  },
})
