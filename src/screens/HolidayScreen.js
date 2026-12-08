import React, { useState, useEffect } from 'react'
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Modal,
  TextInput,
  Alert,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import api from '../api/client'
import { useAuth } from '../context/AuthContext'
import { useAutoRefresh } from '../context/SyncContext'
import DatePickerModal, { DatePickerField } from '../components/DatePickerModal'
import { KeyboardModalOverlay } from '../components/KeyboardModalOverlay'
import { getLocalDateString } from '../utils/date'

export default function HolidayScreen({ onBack }) {
  const { isAdmin, isHR } = useAuth()
  const [allList, setAllList] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [activeTab, setActiveTab] = useState('holidays') // 'holidays' | 'weekly_offs'

  // Add Holiday Modal state
  const [showAddModal, setShowAddModal] = useState(false)
  const [holidayTitle, setHolidayTitle] = useState('')
  const [holidayDate, setHolidayDate] = useState('')
  const [holidayType, setHolidayType] = useState('festival')
  const [showHolidayDatePicker, setShowHolidayDatePicker] = useState(false)
  const [saving, setSaving] = useState(false)
  const [importing, setImporting] = useState(false)

  // Issue Paid Leave Modal (Admin / HR)
  const [showIssueModal, setShowIssueModal] = useState(false)
  const [empList, setEmpList] = useState([])
  const [issueEmpId, setIssueEmpId] = useState('')
  const [issueDate, setIssueDate] = useState(() => getLocalDateString())
  const [issueDuration, setIssueDuration] = useState('full')
  const [issueReason, setIssueReason] = useState('')
  const [showIssueDatePicker, setShowIssueDatePicker] = useState(false)
  const [issuing, setIssuing] = useState(false)

  useEffect(() => {
    fetchHolidays()
  }, [])

  useAutoRefresh(['holidays'], () => fetchHolidays(true))

  const fetchHolidays = async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const res = await api.get('/holidays')
      setAllList(res.data || [])
    } catch (err) {
      console.warn('Holiday fetch error:', err.message)
    } finally {
      if (!silent) setLoading(false)
      setRefreshing(false)
    }
  }

  // Filter list based on selected tab:
  // "holidays" = ONLY actual official/festival holidays added by Admin (NOT weekly off Sundays)
  // "weekly_offs" = Weekly Offs (Sundays/Saturdays)
  const filteredList = allList.filter((item) => {
    const isWeekOff =
      item.type === 'weekly_off' ||
      item.title?.toLowerCase() === 'sunday' ||
      item.title?.toLowerCase() === 'saturday'
    return activeTab === 'holidays' ? !isWeekOff : isWeekOff
  })

  // Sort: Upcoming from top (nearest first), past at bottom
  const todayStr = getLocalDateString()
  const upcomingList = filteredList
    .filter((h) => (h.holiday_date || '') >= todayStr)
    .sort((a, b) => (a.holiday_date > b.holiday_date ? 1 : -1))

  const pastList = filteredList
    .filter((h) => (h.holiday_date || '') < todayStr)
    .sort((a, b) => (a.holiday_date < b.holiday_date ? 1 : -1))

  // Combine with a flag so we can render section badges
  const combinedHolidays = [
    ...upcomingList.map((h) => ({ ...h, isSectionUpcoming: true })),
    ...pastList.map((h) => ({ ...h, isSectionUpcoming: false })),
  ]

  const getDayName = (dateStr) => {
    try {
      const d = new Date(dateStr)
      return d.toLocaleDateString('en-US', { weekday: 'long' })
    } catch {
      return ''
    }
  }

  const getDiffDays = (dateStr) => {
    try {
      const today = new Date()
      today.setHours(0, 0, 0, 0)
      const target = new Date(dateStr)
      target.setHours(0, 0, 0, 0)
      const diffTime = target - today
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24))
      if (diffDays === 0) return 'Today'
      if (diffDays === 1) return 'Tomorrow'
      if (diffDays > 1) return `In ${diffDays} days`
      if (diffDays === -1) return 'Yesterday'
      return 'Past'
    } catch {
      return ''
    }
  }

  const handleAddHoliday = async () => {
    if (!holidayTitle.trim()) {
      Alert.alert('Required', 'Please enter a holiday title (e.g. Diwali, New Year).')
      return
    }
    if (!holidayDate.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(holidayDate.trim())) {
      Alert.alert('Invalid Date', 'Please enter date in YYYY-MM-DD format (e.g. 2026-12-25).')
      return
    }

    setSaving(true)
    try {
      await api.post('/holidays', {
        title: holidayTitle.trim(),
        holiday_date: holidayDate.trim(),
        type: holidayType,
      })
      Alert.alert('Success', `Holiday "${holidayTitle.trim()}" added successfully!`)
      setShowAddModal(false)
      setHolidayTitle('')
      setHolidayDate('')
      setHolidayType('festival')
      fetchHolidays()
    } catch (err) {
      Alert.alert('Error', err.response?.data?.detail || err.message || 'Failed to add holiday.')
    } finally {
      setSaving(false)
    }
  }

  const handleImportPublic = async () => {
    const year = new Date().getFullYear()
    setImporting(true)
    try {
      const res = await api.post(`/holidays/import-public?year=${year}&country_code=IN`)
      Alert.alert('Imported', `Added ${res.data?.added ?? 0} public holidays for ${year}.`)
      fetchHolidays()
    } catch (err) {
      Alert.alert('Import Failed', err.response?.data?.detail || 'Could not import public holidays.')
    } finally {
      setImporting(false)
    }
  }

  const openIssuePaidModal = async () => {
    setIssueDate(getLocalDateString())
    setIssueDuration('full')
    setIssueReason('')
    setShowIssueModal(true)
    if (empList.length === 0) {
      try {
        const res = await api.get('/users?status=1')
        const emps = (res.data || []).filter((u) => u.user_type !== 1)
        setEmpList(emps)
        if (emps.length > 0) setIssueEmpId(emps[0].employee_id)
      } catch {}
    }
  }

  const handleIssuePaidLeave = async () => {
    if (!issueEmpId || !issueDate) {
      Alert.alert('Required', 'Please select an employee and date.')
      return
    }
    setIssuing(true)
    try {
      await api.post('/leaves/issue-paid', {
        employee_id: issueEmpId,
        leave_date: issueDate,
        leave_duration: issueDuration,
        reason: issueReason.trim() || 'HR Issued Paid Leave',
      })
      Alert.alert('Issued', 'Paid leave issued successfully!')
      setShowIssueModal(false)
    } catch (err) {
      Alert.alert('Error', err.response?.data?.detail || 'Failed to issue paid leave.')
    } finally {
      setIssuing(false)
    }
  }

  const handleDeleteHoliday = (item) => {
    Alert.alert(
      'Delete Holiday',
      `Are you sure you want to delete "${item.title || item.holiday_name}" (${item.holiday_date})?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/holidays/${item.id}`)
              setAllList((prev) => prev.filter((h) => h.id !== item.id))
            } catch (err) {
              Alert.alert('Error', err.response?.data?.detail || 'Failed to delete.')
            }
          },
        },
      ]
    )
  }

  const renderHoliday = ({ item, index }) => {
    const title = item.title || item.holiday_name || 'Official Holiday'
    const countdown = getDiffDays(item.holiday_date)
    const isUpcoming = item.isSectionUpcoming

    // Show section title before first item of upcoming and first of past
    const isFirstUpcoming = isUpcoming && index === 0
    const isFirstPast = !isUpcoming && (index === 0 || combinedHolidays[index - 1]?.isSectionUpcoming)

    return (
      <View>
        {isFirstUpcoming && (
          <View style={styles.sectionHeader}>
            <Ionicons name="sparkles" size={15} color="#4F46E5" />
            <Text style={styles.sectionHeaderText}>Upcoming Holidays ({upcomingList.length})</Text>
          </View>
        )}

        {isFirstPast && (
          <View style={[styles.sectionHeader, { marginTop: 18 }]}>
            <Ionicons name="time-outline" size={15} color="#94A3B8" />
            <Text style={[styles.sectionHeaderText, { color: '#64748B' }]}>
              Past Holidays ({pastList.length})
            </Text>
          </View>
        )}

        <View style={[styles.card, isUpcoming && styles.cardUpcomingBorder]}>
          <View style={styles.cardLeft}>
            <View style={[styles.calIcon, isUpcoming ? styles.calUpcoming : styles.calPast]}>
              <Ionicons
                name={activeTab === 'holidays' ? 'ribbon' : 'calendar'}
                size={20}
                color={isUpcoming ? '#4F46E5' : '#94A3B8'}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.holidayName} numberOfLines={2}>
                {title}
              </Text>
              <Text style={styles.dayText}>{getDayName(item.holiday_date)}</Text>
            </View>
          </View>

          <View style={styles.cardRight}>
            <Text style={styles.dateText}>{item.holiday_date}</Text>
            <View
              style={[
                styles.badge,
                isUpcoming ? styles.badgeUpcoming : styles.badgePast,
              ]}
            >
              <Text
                style={[
                  styles.badgeText,
                  isUpcoming ? styles.badgeTextUpcoming : styles.badgeTextPast,
                ]}
              >
                {countdown}
              </Text>
            </View>

            {/* Admin delete icon */}
            {(isAdmin || isHR) && (
              <TouchableOpacity
                style={styles.deleteBtn}
                onPress={() => handleDeleteHoliday(item)}
              >
                <Ionicons name="trash-outline" size={16} color="#EF4444" />
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>
    )
  }

  const officialCount = allList.filter((h) => h.type !== 'weekly_off').length

  return (
    <View style={styles.container}>
      {/* Top Header */}
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={onBack}>
          <Ionicons name="chevron-back" size={24} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.topTitle}>Holidays</Text>
        {isAdmin || isHR ? (
          <TouchableOpacity
            style={styles.addBtn}
            onPress={() => {
              const todayStr = getLocalDateString()
              setHolidayDate(todayStr)
              setShowAddModal(true)
            }}
          >
            <Ionicons name="add-circle" size={26} color="#4F46E5" />
          </TouchableOpacity>
        ) : (
          <View style={{ width: 40 }} />
        )}
      </View>

      {/* Segmented Filter Bar */}
      <View style={styles.tabBar}>
        <TouchableOpacity
          style={[styles.tabItem, activeTab === 'holidays' && styles.tabItemActive]}
          onPress={() => setActiveTab('holidays')}
        >
          <Ionicons
            name="ribbon-outline"
            size={16}
            color={activeTab === 'holidays' ? '#4F46E5' : '#64748B'}
          />
          <Text
            style={[
              styles.tabText,
              activeTab === 'holidays' && styles.tabTextActive,
            ]}
          >
            Official Holidays ({officialCount})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tabItem, activeTab === 'weekly_offs' && styles.tabItemActive]}
          onPress={() => setActiveTab('weekly_offs')}
        >
          <Ionicons
            name="calendar-outline"
            size={16}
            color={activeTab === 'weekly_offs' ? '#4F46E5' : '#64748B'}
          />
          <Text
            style={[
              styles.tabText,
              activeTab === 'weekly_offs' && styles.tabTextActive,
            ]}
          >
            Weekly Offs
          </Text>
        </TouchableOpacity>
      </View>

      {(isAdmin || isHR) && (
        <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#F1F5F9' }}>
          <TouchableOpacity
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: '#EEF2FF', borderRadius: 10, paddingVertical: 8 }}
            onPress={handleImportPublic}
            disabled={importing}
          >
            <Ionicons name="cloud-download-outline" size={15} color="#4F46E5" />
            <Text style={{ fontSize: 12, fontWeight: '700', color: '#4F46E5' }}>
              {importing ? 'Importing...' : `Import ${new Date().getFullYear()} Offs`}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: '#ECFDF5', borderRadius: 10, paddingVertical: 8 }}
            onPress={openIssuePaidModal}
          >
            <Ionicons name="shield-checkmark-outline" size={15} color="#059669" />
            <Text style={{ fontSize: 12, fontWeight: '700', color: '#059669' }}>
              Issue Paid Leave
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Main List */}
      {loading && !refreshing ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#4F46E5" />
        </View>
      ) : (
        <FlatList
          data={combinedHolidays}
          keyExtractor={(item, idx) => String(item.id || idx)}
          renderItem={renderHoliday}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true)
                fetchHolidays()
              }}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Ionicons name="calendar-outline" size={48} color="#94A3B8" />
              <Text style={styles.emptyText}>
                {activeTab === 'holidays'
                  ? 'No official holidays scheduled.'
                  : 'No weekly offs scheduled.'}
              </Text>
            </View>
          }
        />
      )}

      {/* Add Holiday Modal */}
      <Modal
        visible={showAddModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowAddModal(false)}
      >
        <KeyboardModalOverlay style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add Official Holiday</Text>
              <TouchableOpacity onPress={() => setShowAddModal(false)}>
                <Ionicons name="close" size={22} color="#64748B" />
              </TouchableOpacity>
            </View>

            <Text style={styles.inputLabel}>Holiday Name / Festival</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="e.g. Diwali, Independence Day, Holi"
              placeholderTextColor="#94A3B8"
              value={holidayTitle}
              onChangeText={setHolidayTitle}
            />

            <Text style={styles.inputLabel}>Holiday Date *</Text>
            <DatePickerField
              value={holidayDate}
              placeholder="Tap to pick holiday date"
              onPress={() => setShowHolidayDatePicker(true)}
              style={{ marginBottom: 14 }}
            />

            <Text style={styles.inputLabel}>Holiday Type</Text>
            <View style={{ flexDirection: 'row', gap: 6, marginBottom: 14 }}>
              {[
                { id: 'festival', label: 'Festival' },
                { id: 'weekly_off', label: 'Weekly Off' },
                { id: 'emergency', label: 'Emergency' },
              ].map((t) => {
                const active = holidayType === t.id
                return (
                  <TouchableOpacity
                    key={t.id}
                    onPress={() => setHolidayType(t.id)}
                    style={{
                      flex: 1,
                      paddingVertical: 8,
                      borderRadius: 10,
                      alignItems: 'center',
                      backgroundColor: active ? '#EEF2FF' : '#F8FAFC',
                      borderWidth: 1,
                      borderColor: active ? '#4F46E5' : '#E2E8F0',
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '700', color: active ? '#4F46E5' : '#64748B' }}>
                      {t.label}
                    </Text>
                  </TouchableOpacity>
                )
              })}
            </View>

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setShowAddModal(false)}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.saveBtn}
                onPress={handleAddHoliday}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.saveBtnText}>Save Holiday</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardModalOverlay>
      </Modal>

      <DatePickerModal
        visible={showHolidayDatePicker}
        value={holidayDate}
        title="Select Holiday Date"
        onSelect={setHolidayDate}
        onClose={() => setShowHolidayDatePicker(false)}
      />

      {/* Issue Paid Leave Modal (Admin / HR) */}
      <Modal
        visible={showIssueModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowIssueModal(false)}
      >
        <KeyboardModalOverlay style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Issue Paid Leave</Text>
              <TouchableOpacity onPress={() => setShowIssueModal(false)}>
                <Ionicons name="close" size={22} color="#64748B" />
              </TouchableOpacity>
            </View>

            <Text style={styles.inputLabel}>Employee *</Text>
            <FlatList
              data={empList}
              horizontal
              showsHorizontalScrollIndicator={false}
              keyExtractor={(u) => u.employee_id}
              style={{ maxHeight: 42, marginBottom: 12 }}
              contentContainerStyle={{ gap: 6 }}
              renderItem={({ item: u }) => {
                const sel = issueEmpId === u.employee_id
                return (
                  <TouchableOpacity
                    onPress={() => setIssueEmpId(u.employee_id)}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 7,
                      borderRadius: 10,
                      backgroundColor: sel ? '#4F46E5' : '#F1F5F9',
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '700', color: sel ? '#FFFFFF' : '#334155' }}>
                      {u.user_name}
                    </Text>
                  </TouchableOpacity>
                )
              }}
            />

            <Text style={styles.inputLabel}>Leave Date *</Text>
            <DatePickerField
              value={issueDate}
              placeholder="Pick leave date"
              onPress={() => setShowIssueDatePicker(true)}
              style={{ marginBottom: 12 }}
            />

            <Text style={styles.inputLabel}>Duration</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
              {[
                { id: 'full', label: 'Full Day' },
                { id: 'half', label: 'Half Day' },
              ].map((d) => {
                const active = issueDuration === d.id
                return (
                  <TouchableOpacity
                    key={d.id}
                    onPress={() => setIssueDuration(d.id)}
                    style={{
                      flex: 1,
                      paddingVertical: 8,
                      borderRadius: 10,
                      alignItems: 'center',
                      backgroundColor: active ? '#ECFDF5' : '#F8FAFC',
                      borderWidth: 1,
                      borderColor: active ? '#059669' : '#E2E8F0',
                    }}
                  >
                    <Text style={{ fontSize: 12.5, fontWeight: '700', color: active ? '#059669' : '#64748B' }}>
                      {d.label}
                    </Text>
                  </TouchableOpacity>
                )
              })}
            </View>

            <Text style={styles.inputLabel}>Reason</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="Optional reason..."
              placeholderTextColor="#94A3B8"
              value={issueReason}
              onChangeText={setIssueReason}
            />

            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowIssueModal(false)}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.saveBtn, { backgroundColor: '#059669' }]}
                onPress={handleIssuePaidLeave}
                disabled={issuing}
              >
                {issuing ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.saveBtnText}>Issue Leave</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardModalOverlay>
      </Modal>

      <DatePickerModal
        visible={showIssueDatePicker}
        value={issueDate}
        title="Select Leave Date"
        onSelect={setIssueDate}
        onClose={() => setShowIssueDatePicker(false)}
      />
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
  addBtn: {
    padding: 4,
  },
  topTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  tabBar: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    gap: 8,
  },
  tabItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 6,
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
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  sectionHeaderText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#4F46E5',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  cardUpcomingBorder: {
    borderLeftWidth: 4,
    borderLeftColor: '#4F46E5',
  },
  cardLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    marginRight: 8,
  },
  calIcon: {
    width: 42,
    height: 42,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calUpcoming: {
    backgroundColor: '#EEF2FF',
  },
  calPast: {
    backgroundColor: '#F1F5F9',
  },
  holidayName: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  dayText: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  cardRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  dateText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#1E293B',
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  badgeUpcoming: {
    backgroundColor: '#DCFCE7',
  },
  badgePast: {
    backgroundColor: '#F1F5F9',
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  badgeTextUpcoming: {
    color: '#15803D',
  },
  badgeTextPast: {
    color: '#94A3B8',
  },
  deleteBtn: {
    padding: 4,
    marginTop: 2,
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
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 6,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  inputLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#475569',
    marginBottom: 6,
    marginTop: 10,
  },
  modalInput: {
    height: 48,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 14,
    color: '#0F172A',
    backgroundColor: '#F8FAFC',
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 20,
  },
  cancelBtn: {
    flex: 1,
    height: 46,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8FAFC',
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#64748B',
  },
  saveBtn: {
    flex: 1,
    height: 46,
    borderRadius: 10,
    backgroundColor: '#4F46E5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
})
