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
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import api from '../api/client'
import { KeyboardModalOverlay } from '../components/KeyboardModalOverlay'
import { useAutoRefresh } from '../context/SyncContext'
import { getDayStatusDisplay } from '../utils/attendanceStatus'
import { formatHoursText } from '../utils/date'

export default function SalaryReportScreen({ onBack }) {
  const [currentDate, setCurrentDate] = useState(new Date())
  const [reportData, setReportData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [search, setSearch] = useState('')
  const [selectedEmp, setSelectedEmp] = useState(null)

  const monthString = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, '0')}`

  useEffect(() => {
    fetchReport()
  }, [monthString])

  useAutoRefresh(['reports', 'attendance', 'leaves', 'missed_punch', 'holidays', 'settings', 'users'], () => fetchReport(true))

  const fetchReport = async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const res = await api.get('/reports/admin-report', {
        params: { month: monthString },
      })
      setReportData(res.data)
      if (selectedEmp) {
        const updated = (res.data?.employees || []).find((e) => e.employee_id === selectedEmp.employee_id)
        if (updated) setSelectedEmp(updated)
      }
    } catch (err) {
      console.warn('Salary report error:', err.message)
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

  const filteredEmployees = (reportData?.employees || []).filter((e) => {
    const q = search.toLowerCase()
    return (
      (e.user_name || '').toLowerCase().includes(q) ||
      (e.employee_id || '').toLowerCase().includes(q) ||
      (e.designation || '').toLowerCase().includes(q)
    )
  })

  const totalOTHours = (reportData?.employees || []).reduce(
    (sum, e) => sum + (e.total_ot || 0),
    0
  )

  const renderEmpCard = ({ item }) => {
    return (
      <View style={styles.empCard}>
        {/* Header: Employee Name, Designation, ID & Net Salary */}
        <View style={styles.empCardTop}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>
              {(item.user_name || 'U').substring(0, 2).toUpperCase()}
            </Text>
          </View>
          <View style={styles.empHeaderInfo}>
            <View style={styles.empNameRow}>
              <Text style={styles.empName} numberOfLines={1}>
                {item.user_name}
              </Text>
              <Text style={styles.empNetSalary}>
                ₹{Number(item.total_salary || 0).toLocaleString('en-IN')}
              </Text>
            </View>
            <Text style={styles.empSub}>
              {item.designation || 'Staff'} • ID: {item.employee_id}
            </Text>
          </View>
        </View>

        {/* Financial Rates Row (Base Salary & Per Hour) */}
        <View style={styles.ratesRow}>
          <View style={styles.rateCol}>
            <Text style={styles.rateLabel}>Base Salary</Text>
            <Text style={styles.rateVal}>
              ₹{Number(item.monthly_salary || 0).toLocaleString('en-IN')}
            </Text>
          </View>
          <View style={styles.rateDivider} />
          <View style={styles.rateCol}>
            <Text style={styles.rateLabel}>Per Hour</Text>
            <Text style={styles.rateVal}>₹{item.per_hour_salary || 0}</Text>
          </View>
          <View style={styles.rateDivider} />
          <View style={styles.rateCol}>
            <Text style={styles.rateLabel}>Net Salary</Text>
            <Text style={[styles.rateVal, { color: '#059669', fontWeight: '900' }]}>
              ₹{Number(item.total_salary || 0).toLocaleString('en-IN')}
            </Text>
          </View>
        </View>

        {/* Attendance Days Badges */}
        <View style={styles.pillsRow}>
          <View style={[styles.pill, { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' }]}>
            <Text style={[styles.pillText, { color: '#059669' }]}>
              {item.present_days || 0} Present
            </Text>
          </View>
          <View style={[styles.pill, { backgroundColor: '#EEF2FF', borderColor: '#C7D2FE' }]}>
            <Text style={[styles.pillText, { color: '#4338CA' }]}>
              {item.week_off_days || 0} Week Off (Paid)
            </Text>
          </View>
          <View style={[styles.pill, { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' }]}>
            <Text style={[styles.pillText, { color: '#2563EB' }]}>
              {item.paid_leave_days || 0} Paid Leave
            </Text>
          </View>
          {(item.unpaid_leave_days || 0) > 0 ? (
            <View style={[styles.pill, { backgroundColor: '#F1F5F9', borderColor: '#CBD5E1' }]}>
              <Text style={[styles.pillText, { color: '#475569' }]}>
                {item.unpaid_leave_days} Unpaid Leave
              </Text>
            </View>
          ) : null}
          <View style={[styles.pill, { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }]}>
            <Text style={[styles.pillText, { color: '#DC2626' }]}>
              {item.absent_days || 0} Absent
            </Text>
          </View>
          {item.holiday_days > 0 ? (
            <View style={[styles.pill, { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }]}>
              <Text style={[styles.pillText, { color: '#D97706' }]}>
                {item.holiday_days} Holiday (Paid)
              </Text>
            </View>
          ) : null}
        </View>

        {/* Hours Breakdown Strip (Worked, OT, Payable Hrs) + [View Days] Action Button */}
        <View style={styles.bottomActionStrip}>
          <View style={styles.hoursGroup}>
            <View style={styles.hourItem}>
              <Text style={styles.hourLabel}>Worked</Text>
              <Text style={styles.hourVal}>{formatHoursText(item.total_worked)}</Text>
            </View>
            <View style={styles.hourItem}>
              <Text style={styles.hourLabel}>OT</Text>
              <Text style={[styles.hourVal, { color: '#059669' }]}>+{formatHoursText(item.total_ot)}</Text>
            </View>
            <View style={styles.hourItem}>
              <Text style={styles.hourLabel}>Payable</Text>
              <Text style={[styles.hourVal, { color: '#4F46E5', fontWeight: '800' }]}>
                {formatHoursText(item.total_payable_hours)}
              </Text>
            </View>
          </View>

          {/* Explicit [View Days] Action Button (1:1 with Web 'btn-outline-primary') */}
          <TouchableOpacity
            style={styles.viewDaysBtn}
            onPress={() => setSelectedEmp(item)}
            activeOpacity={0.8}
          >
            <Ionicons name="calendar-outline" size={14} color="#2563EB" style={{ marginRight: 5 }} />
            <Text style={styles.viewDaysBtnText}>View Days</Text>
          </TouchableOpacity>
        </View>
      </View>
    )
  }

  return (
    <View style={styles.container}>
      {/* Top Header */}
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={onBack} activeOpacity={0.7}>
          <Ionicons name="arrow-back" size={24} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.topBarTitle}>Monthly Salary Report</Text>
        <View style={{ width: 34 }} />
      </View>

      {/* Month Navigator (1:1 with Web Month Selector) */}
      <View style={styles.monthNav}>
        <TouchableOpacity
          style={styles.monthArrow}
          onPress={() => changeMonth(-1)}
          activeOpacity={0.8}
        >
          <Ionicons name="chevron-back" size={20} color="#4F46E5" />
        </TouchableOpacity>
        <View style={styles.monthTitleWrap}>
          <Ionicons name="calendar" size={16} color="#4F46E5" style={{ marginRight: 6 }} />
          <Text style={styles.monthTitleText}>{formatMonthLabel()}</Text>
        </View>
        <TouchableOpacity
          style={styles.monthArrow}
          onPress={() => changeMonth(1)}
          activeOpacity={0.8}
        >
          <Ionicons name="chevron-forward" size={20} color="#4F46E5" />
        </TouchableOpacity>
      </View>

      {/* Summary KPI Cards (1:1 with Web: Active Employees, Total OT Hours, Total Payroll) */}
      {reportData?.target_productive_hours ? (
        <View style={{ marginHorizontal: 16, marginTop: 10, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: '#EEF2FF', borderRadius: 10, borderWidth: 1, borderColor: '#C7D2FE' }}>
          <Text style={{ fontSize: 11.5, fontWeight: '700', color: '#3730A3' }}>
            {reportData.shift_hours}h Shift ({reportData.target_productive_hours}h Productive + {reportData.company_break_hours}h Paid Break) • Rate/{reportData.target_productive_hours}h • OT after +{reportData.ot_buffer_hours}h Buffer
          </Text>
        </View>
      ) : null}
      <View style={styles.kpiRow}>
        <View style={[styles.kpiCard, { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' }]}>
          <Text style={styles.kpiLabel} numberOfLines={1}>Active Staff</Text>
          <Text style={[styles.kpiValue, { color: '#0F172A' }]} numberOfLines={1} adjustsFontSizeToFit>
            {reportData?.employee_count || 0}
          </Text>
        </View>
        <View style={[styles.kpiCard, { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' }]}>
          <Text style={styles.kpiLabel} numberOfLines={1}>Total OT</Text>
          <Text style={[styles.kpiValue, { color: '#0F172A' }]} numberOfLines={1} adjustsFontSizeToFit>
            {totalOTHours.toFixed(2)} hrs
          </Text>
        </View>
        <View style={[styles.kpiCard, { backgroundColor: '#EEF2FF', borderColor: '#C7D2FE' }]}>
          <Text style={[styles.kpiLabel, { color: '#4338CA' }]} numberOfLines={1}>
            Payroll ({reportData?.month || monthString})
          </Text>
          <Text style={[styles.kpiValue, { color: '#4338CA' }]} numberOfLines={1} adjustsFontSizeToFit>
            ₹{Number(reportData?.grand_total_salary || 0).toLocaleString('en-IN')}
          </Text>
        </View>
      </View>

      {/* Search Input (1:1 with Web: 'Search employee...') */}
      <View style={styles.searchSection}>
        <View style={styles.searchWrap}>
          <Ionicons name="search" size={18} color="#94A3B8" />
          <TextInput
            style={styles.searchInput}
            placeholder="Search employee..."
            value={search}
            onChangeText={setSearch}
            placeholderTextColor="#94A3B8"
          />
          {search ? (
            <TouchableOpacity onPress={() => setSearch('')}>
              <Ionicons name="close-circle" size={18} color="#94A3B8" />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#4F46E5" />
          <Text style={styles.loadingText}>Generating monthly payroll...</Text>
        </View>
      ) : (
        <FlatList
          data={filteredEmployees}
          keyExtractor={(item) => String(item.user_id || item.employee_id)}
          renderItem={renderEmpCard}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true)
                fetchReport()
              }}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyWrap}>
              <Ionicons name="cash-outline" size={48} color="#CBD5E1" />
              <Text style={styles.emptyTitle}>No Payroll Data</Text>
              <Text style={styles.emptySub}>
                {search
                  ? 'No employees match your search query.'
                  : 'No attendance records computed for this month.'}
              </Text>
            </View>
          }
        />
      )}

      {/* Employee Daily Attendance Breakdown Modal (1:1 with Web View Days Modal) */}
      <Modal visible={!!selectedEmp} animationType="slide" transparent>
        <KeyboardModalOverlay style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>
                  {selectedEmp?.user_name} ({selectedEmp?.employee_id})
                </Text>
                <Text style={styles.modalSub}>
                  {selectedEmp?.month} • {selectedEmp?.designation || 'Staff'}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setSelectedEmp(null)} style={{ padding: 4 }}>
                <Ionicons name="close" size={24} color="#64748B" />
              </TouchableOpacity>
            </View>

            {/* Quick Metrics Bar inside Modal */}
            <View style={styles.modalSummaryStrip}>
              <View style={styles.modalSummaryItem}>
                <Text style={styles.modalSummaryLabel}>Net Salary</Text>
                <Text style={[styles.modalSummaryValue, { color: '#059669' }]}>
                  ₹{Number(selectedEmp?.total_salary || 0).toLocaleString('en-IN')}
                </Text>
              </View>
              <View style={styles.modalSummaryItem}>
                <Text style={styles.modalSummaryLabel}>Payable Hrs</Text>
                <Text style={styles.modalSummaryValue}>{formatHoursText(selectedEmp?.total_payable_hours)}</Text>
              </View>
              <View style={styles.modalSummaryItem}>
                <Text style={styles.modalSummaryLabel}>Rate / Hr</Text>
                <Text style={styles.modalSummaryValue}>₹{selectedEmp?.per_hour_salary}</Text>
              </View>
            </View>

            <ScrollView contentContainerStyle={styles.modalScroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={styles.dailyLogsHeader}>Daily Attendance Log</Text>
              {(selectedEmp?.days || []).map((day, idx) => {
                const statusInfo = getDayStatusDisplay(day, false)
                return (
                  <View key={idx} style={styles.dayCard}>
                    {/* Date & Day Header */}
                    <View style={styles.dayHeaderRow}>
                      <View>
                        <View style={styles.dayDateBadge}>
                          <Text style={styles.dayDateText}>{day.date}</Text>
                          <Text style={styles.dayNameText}>({day.day_name})</Text>
                        </View>
                        {statusInfo.reason ? (
                          <Text style={{ fontSize: 11, color: '#64748B', fontWeight: '600', marginTop: 2 }}>
                            {statusInfo.reason}
                          </Text>
                        ) : null}
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <View style={{ flexDirection: 'row', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                          <View style={[styles.dayStatusPill, { backgroundColor: statusInfo.bg, borderColor: statusInfo.border }]}>
                            <Text style={[styles.dayStatusPillText, { color: statusInfo.color }]}>
                              {statusInfo.label}
                            </Text>
                          </View>
                          {statusInfo.payLabel && (
                            <View style={[styles.dayStatusPill, { backgroundColor: statusInfo.payBg, borderColor: 'transparent' }]}>
                              <Text style={[styles.dayStatusPillText, { color: statusInfo.payColor }]}>
                                {statusInfo.payLabel}
                              </Text>
                            </View>
                          )}
                        </View>
                        {day.missed_punch_warning_no > 0 && (
                          <View style={[styles.dayStatusPill, { backgroundColor: '#FEF3C7', borderColor: '#FDE68A', marginTop: 4 }]}>
                            <Text style={[styles.dayStatusPillText, { color: '#B45309' }]}>Warn {day.missed_punch_warning_no}</Text>
                          </View>
                        )}
                        {day.penalty_hours > 0 && (
                          <View style={[styles.dayStatusPill, { backgroundColor: '#FEE2E2', borderColor: '#FECACA', marginTop: 4 }]}>
                            <Text style={[styles.dayStatusPillText, { color: '#DC2626' }]}>-{formatHoursText(day.penalty_hours)}</Text>
                          </View>
                        )}
                      </View>
                    </View>

                    {/* Punch IN / OUT Timestamps & Locations */}
                    <View style={styles.punchesGrid}>
                      <View style={styles.punchBox}>
                        <Text style={styles.punchBoxLabel}>PUNCH IN</Text>
                        <Text style={styles.punchBoxTime}>{day.in_time || '-'}</Text>
                        {day.in_location ? (
                          <View style={styles.locBadge}>
                            <Ionicons name="location-sharp" size={11} color="#4F46E5" />
                            <Text style={styles.locBadgeText} numberOfLines={1}>
                              {day.in_location}
                            </Text>
                          </View>
                        ) : null}
                      </View>

                      <View style={styles.punchBox}>
                        <Text style={styles.punchBoxLabel}>PUNCH OUT</Text>
                        <Text style={styles.punchBoxTime}>{day.out_time || '-'}</Text>
                        {day.out_location ? (
                          <View style={styles.locBadge}>
                            <Ionicons name="location-sharp" size={11} color="#4F46E5" />
                            <Text style={styles.locBadgeText} numberOfLines={1}>
                              {day.out_location}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    </View>

                    {/* Hours Summary for the Day */}
                    <View style={styles.dayHoursRow}>
                      <Text style={styles.dayHourMetric}>
                        Breaks:{' '}
                        <Text style={styles.dayHourVal}>
                          {(() => {
                            const sec = day.breaks_seconds > 0 ? day.breaks_seconds : Math.round((day.breaks_minutes || 0) * 60)
                            if (sec <= 0) return '0m'
                            const m = Math.floor(sec / 60)
                            const s = sec % 60
                            if (m === 0) return `${s}s`
                            return s > 0 ? `${m}m ${s}s` : `${m}m`
                          })()}
                        </Text>
                      </Text>
                      <Text style={styles.dayHourMetric}>
                        Worked: <Text style={styles.dayHourVal}>{formatHoursText(day.worked)}</Text>
                      </Text>
                      <Text style={styles.dayHourMetric}>
                        OT: <Text style={[styles.dayHourVal, { color: '#059669' }]}>+{formatHoursText(day.ot_hours)}</Text>
                      </Text>
                      <Text style={styles.dayHourMetric}>
                        Payable: <Text style={[styles.dayHourVal, { color: '#4F46E5' }]}>{formatHoursText(day.payable_hours)}</Text>
                      </Text>
                    </View>
                  </View>
                )
              })}
            </ScrollView>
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
    paddingBottom: 14,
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
  monthNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  monthArrow: {
    width: 36,
    height: 36,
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
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  kpiRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 8,
  },
  kpiCard: {
    flex: 1,
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
  },
  kpiLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748B',
    textTransform: 'uppercase',
  },
  kpiValue: {
    fontSize: 15,
    fontWeight: '900',
    marginTop: 3,
  },
  searchSection: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
  },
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
  searchInput: {
    flex: 1,
    marginLeft: 8,
    fontSize: 14,
    color: '#0F172A',
  },
  list: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 40,
  },
  empCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  empCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#EEF2FF',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  avatarText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#4F46E5',
  },
  empHeaderInfo: {
    flex: 1,
  },
  empNameRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  empName: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
    flex: 1,
    marginRight: 8,
  },
  empNetSalary: {
    fontSize: 16,
    fontWeight: '900',
    color: '#059669',
  },
  empSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  ratesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    marginTop: 10,
    borderWidth: 1,
    borderColor: '#F1F5F9',
  },
  rateCol: {
    flex: 1,
    alignItems: 'center',
  },
  rateDivider: {
    width: 1,
    height: 22,
    backgroundColor: '#E2E8F0',
  },
  rateLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748B',
    textTransform: 'uppercase',
  },
  rateVal: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
    marginTop: 1,
  },
  pillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 10,
  },
  pill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  pillText: {
    fontSize: 11,
    fontWeight: '800',
  },
  bottomActionStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  hoursGroup: {
    flexDirection: 'row',
    gap: 12,
  },
  hourItem: {
    alignItems: 'flex-start',
  },
  hourLabel: {
    fontSize: 10,
    color: '#94A3B8',
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  hourVal: {
    fontSize: 12,
    color: '#334155',
    fontWeight: '700',
  },
  viewDaysBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#93C5FD',
    backgroundColor: '#EFF6FF',
  },
  viewDaysBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#2563EB',
  },
  emptyWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 12,
  },
  emptySub: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 4,
    textAlign: 'center',
    paddingHorizontal: 24,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '90%',
    padding: 16,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  modalSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  modalSummaryStrip: {
    flexDirection: 'row',
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 10,
    marginVertical: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  modalSummaryItem: {
    flex: 1,
    alignItems: 'center',
  },
  modalSummaryLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748B',
    textTransform: 'uppercase',
  },
  modalSummaryValue: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 2,
  },
  dailyLogsHeader: {
    fontSize: 13,
    fontWeight: '800',
    color: '#475569',
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  modalScroll: {
    paddingBottom: 24,
  },
  dayCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  dayHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  dayDateBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dayDateText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
  },
  dayNameText: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '600',
  },
  dayStatusPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  dayStatusPillText: {
    fontSize: 10,
    fontWeight: '800',
  },
  punchesGrid: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  punchBox: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderRadius: 6,
    padding: 8,
    borderWidth: 1,
    borderColor: '#F1F5F9',
  },
  punchBoxLabel: {
    fontSize: 9,
    fontWeight: '700',
    color: '#94A3B8',
    letterSpacing: 0.5,
  },
  punchBoxTime: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 2,
  },
  locBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    gap: 2,
  },
  locBadgeText: {
    fontSize: 10,
    color: '#4F46E5',
    fontWeight: '600',
    flex: 1,
  },
  dayHoursRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#F8FAFC',
  },
  dayHourMetric: {
    fontSize: 11,
    color: '#64748B',
  },
  dayHourVal: {
    fontWeight: '700',
    color: '#0F172A',
  },
})
