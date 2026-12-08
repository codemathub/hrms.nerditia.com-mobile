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
import { ListSkeleton } from '../components/Skeleton'
import ImagePreviewModal, {
  isImageFile,
  openAttachment,
  resolveUploadUrl,
} from '../components/ImagePreviewModal'
import DatePickerModal from '../components/DatePickerModal'
import { getLocalDateString } from '../utils/date'
import { useToast } from '../context/ToastContext'

export default function EODScreen({ onBack, initialParams }) {
  const { user, isAdmin, isHR, hasPermission } = useAuth()
  const toast = useToast()
  const canViewTeamEOD = hasPermission('view_eod_reports', true)

  const [activeTab, setActiveTab] = useState(() => {
    if (initialParams?.type === 'eod_submitted' && canViewTeamEOD) return 'team'
    return canViewTeamEOD ? 'team' : 'my'
  }) // 'my' | 'team'
  const [reports, setReports] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  // Filters matching Web EODList.jsx (Search + Date + Clear Date)
  const [search, setSearch] = useState('')
  const [filterDate, setFilterDate] = useState('') // '' = All Dates, or 'YYYY-MM-DD'
  const [showDateInput, setShowDateInput] = useState(false)

  // Submit / Edit Modal
  const [showSubmitModal, setShowSubmitModal] = useState(false)
  const [editingEod, setEditingEod] = useState(null)
  const [previewImage, setPreviewImage] = useState(null)
  const [workedHours, setWorkedHours] = useState('')
  const [taskSummary, setTaskSummary] = useState('')
  const [blockers, setBlockers] = useState('')
  const [attachedFile, setAttachedFile] = useState(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    fetchEODs()
    api.get('/attendance/today').then((res) => {
      const att = res.data?.attendance
      if (att?.worked_hours > 0) {
        setWorkedHours(String(att.worked_hours))
      } else if (att?.in_time && !att?.out_time) {
        const hrs = Math.max(0, (Date.now() - new Date(att.in_time).getTime()) / 3600000 - (att.break_total_seconds || 0) / 3600)
        setWorkedHours(hrs.toFixed(2))
      } else if (res.data?.settings?.total_productive_hours) {
        setWorkedHours(String(res.data.settings.total_productive_hours))
      }
    }).catch(() => {})
  }, [activeTab, filterDate])

  useAutoRefresh(['eod'], () => fetchEODs(true))

  const fetchEODs = async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      if ((isAdmin || activeTab === 'team') && canViewTeamEOD) {
        const params = {}
        if (filterDate) params.report_date = filterDate
        const res = await api.get('/eod/all', { params })
        setReports(res.data || [])
      } else {
        const res = await api.get('/eod/my')
        let rows = res.data || []
        if (filterDate) {
          rows = rows.filter((r) => r.report_date === filterDate)
        }
        setReports(rows)
      }
    } catch (err) {
      console.warn('EOD fetch error:', err.message)
    } finally {
      if (!silent) setLoading(false)
      setRefreshing(false)
    }
  }

  const stepDate = (offset) => {
    const base = filterDate ? new Date(`${filterDate}T00:00:00`) : new Date()
    base.setDate(base.getDate() + offset)
    setFilterDate(getLocalDateString(base))
  }

  const handlePickAttachment = async (useCamera = false) => {
    try {
      let result
      if (useCamera) {
        const { status } = await ImagePicker.requestCameraPermissionsAsync()
        if (status !== 'granted') {
          toast.warning('Camera permission required to capture document.', 'Permission Denied')
          return
        }
        result = await ImagePicker.launchCameraAsync({ quality: 0.8 })
      } else {
        result = await ImagePicker.launchImageLibraryAsync({ quality: 0.8 })
      }

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0]
        const filename = asset.uri.split('/').pop() || 'document.jpg'
        const match = /\.(\w+)$/.exec(filename)
        const type = match ? `image/${match[1]}` : 'image/jpeg'
        setAttachedFile({ uri: asset.uri, name: filename, type })
      }
    } catch (e) {
      console.warn('Pick attachment error:', e)
    }
  }

  const openEditEod = (item) => {
    setEditingEod(item)
    setTaskSummary(item.work_done || item.task_details || '')
    setBlockers('')
    setAttachedFile(null)
    setShowSubmitModal(true)
  }

  const handleSubmitEOD = async () => {
    if (!taskSummary.trim()) {
      toast.warning('Please enter your completed work details.', 'Required')
      return
    }

    setSubmitting(true)
    try {
      let attachment_url = editingEod ? (editingEod.attachment_url ?? null) : null

      if (attachedFile) {
        const formData = new FormData()
        formData.append('file', {
          uri: attachedFile.uri,
          name: attachedFile.name,
          type: attachedFile.type,
        })
        const uploadRes = await api.post('/eod/upload-attachment', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        })
        attachment_url = uploadRes.data?.url || attachment_url
      }

      if (editingEod) {
        await api.put(`/eod/${editingEod.id}`, {
          work_done: taskSummary.trim(),
          attachment_url,
        })
        toast.success('EOD report updated successfully!', 'Updated')
      } else {
        await api.post('/eod', {
          report_date: getLocalDateString(),
          work_done: taskSummary.trim(),
          task_details: taskSummary.trim(),
          challenges: blockers.trim() || null,
          worked_hours: parseFloat(workedHours) || 8.0,
          attachment_url,
        })
        toast.success("Today's EOD report submitted successfully!", 'Submitted')
      }

      setShowSubmitModal(false)
      setEditingEod(null)
      setTaskSummary('')
      setBlockers('')
      setAttachedFile(null)
      fetchEODs()
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Could not submit EOD.', 'Submission Error')
    } finally {
      setSubmitting(false)
    }
  }

  const filteredReports = reports.filter((r) => {
    const q = search.toLowerCase()
    if (!q) return true
    return (
      (r.user_name || '').toLowerCase().includes(q) ||
      (r.employee_id || '').toLowerCase().includes(q) ||
      (r.designation || '').toLowerCase().includes(q) ||
      (r.work_done || r.task_details || '').toLowerCase().includes(q)
    )
  })

  const renderReport = ({ item }) => {
    const isTeam = isAdmin || activeTab === 'team'
    const content = item.work_done || item.task_details || 'No details provided.'
    const fullUrl = item.attachment_url ? resolveUploadUrl(item.attachment_url, getBaseUrl()) : ''
    const isImg = isImageFile(item.attachment_url)

    return (
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={styles.headerLeft}>
            {isTeam && (
              <View style={styles.empBadge}>
                <Text style={styles.empName}>{item.user_name || item.employee_id}</Text>
                {item.designation && (
                  <Text style={styles.empDesig}>
                    {item.designation} • ID: {item.employee_id}
                  </Text>
                )}
              </View>
            )}
            <View style={styles.dateBlock}>
              <Ionicons name="calendar-outline" size={14} color="#64748B" />
              <Text style={styles.dateText}>{item.report_date}</Text>
            </View>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {item.employee_id === user?.employee_id && item.report_date === getLocalDateString() && (
              <TouchableOpacity
                onPress={() => openEditEod(item)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 3,
                  backgroundColor: '#EEF2FF',
                  paddingHorizontal: 8,
                  paddingVertical: 4,
                  borderRadius: 8,
                }}
              >
                <Ionicons name="create-outline" size={13} color="#4F46E5" />
                <Text style={{ fontSize: 11, fontWeight: '700', color: '#4F46E5' }}>Edit</Text>
              </TouchableOpacity>
            )}
            <View style={styles.hoursBadge}>
              <Text style={styles.hoursText}>EOD</Text>
            </View>
          </View>
        </View>

        <Text style={styles.label}>WORK ACCOMPLISHMENTS</Text>
        <Text style={styles.content}>{content}</Text>

        {item.attachment_url && (
          <View style={{ marginTop: 8 }}>
            {isImg && (
              <TouchableOpacity
                onPress={() => openAttachment(item.attachment_url, getBaseUrl(), setPreviewImage)}
                activeOpacity={0.85}
              >
                <Image
                  source={{ uri: fullUrl }}
                  style={{ width: '100%', height: 140, borderRadius: 10, marginBottom: 6, backgroundColor: '#F1F5F9' }}
                />
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={styles.attachmentChip}
              onPress={() => openAttachment(item.attachment_url, getBaseUrl(), setPreviewImage)}
            >
              <Ionicons name={isImg ? 'image-outline' : 'document-attach'} size={16} color="#4F46E5" />
              <Text style={styles.attachmentChipText}>
                {isImg ? 'Preview Image In-App' : 'Open PDF / Document'}
              </Text>
              <Ionicons name={isImg ? 'expand-outline' : 'open-outline'} size={14} color="#4F46E5" />
            </TouchableOpacity>
          </View>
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
        <Text style={styles.topTitle}>{isAdmin ? 'All Employee EOD Reports' : 'Daily EOD Reports'}</Text>
        {!isAdmin ? (
          <TouchableOpacity
            style={styles.addBtn}
            onPress={() => setShowSubmitModal(true)}
          >
            <Ionicons name="add-circle" size={26} color="#4F46E5" />
          </TouchableOpacity>
        ) : (
          <View style={{ width: 34 }} />
        )}
      </View>

      {/* Tabs ONLY for HR/Manager (Master Admin sees strictly All Employee EOD Reports) */}
      {!isAdmin && canViewTeamEOD && (
        <View style={styles.tabBar}>
          <TouchableOpacity
            style={[styles.tabItem, activeTab === 'my' && styles.tabItemActive]}
            onPress={() => setActiveTab('my')}
          >
            <Text style={[styles.tabText, activeTab === 'my' && styles.tabTextActive]}>
              My EOD Reports
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabItem, activeTab === 'team' && styles.tabItemActive]}
            onPress={() => setActiveTab('team')}
          >
            <Text style={[styles.tabText, activeTab === 'team' && styles.tabTextActive]}>
              Team EODs ({reports.length})
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Search & Date Filter Strip (1:1 with Web Screenshot: 'Search employee or work...', Date, 'Clear Date') */}
      <View style={styles.filterSection}>
        <View style={styles.searchWrap}>
          <Ionicons name="search" size={17} color="#94A3B8" />
          <TextInput
            style={styles.searchInput}
            placeholder="Search employee or work..."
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

        <View style={styles.dateFilterRow}>
          <TouchableOpacity style={styles.dateArrowBtn} onPress={() => stepDate(-1)}>
            <Ionicons name="chevron-back" size={16} color="#4F46E5" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.datePillBtn}
            onPress={() => setShowDateInput(true)}
          >
            <Ionicons name="calendar-outline" size={15} color="#4F46E5" style={{ marginRight: 6 }} />
            <Text style={styles.datePillText}>
              {filterDate ? filterDate : 'All Dates (Tap to Pick)'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.dateArrowBtn} onPress={() => stepDate(1)}>
            <Ionicons name="chevron-forward" size={16} color="#4F46E5" />
          </TouchableOpacity>

          {filterDate ? (
            <TouchableOpacity
              style={styles.clearDateBtn}
              onPress={() => setFilterDate('')}
              activeOpacity={0.8}
            >
              <Text style={styles.clearDateText}>Clear Date</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.todayQuickBtn}
              onPress={() => setFilterDate(getLocalDateString())}
              activeOpacity={0.8}
            >
              <Text style={styles.todayQuickText}>Today</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {loading && !refreshing ? (
        <ListSkeleton count={5} />
      ) : (
        <FlatList
          data={filteredReports}
          keyExtractor={(item, idx) => String(item.id || idx)}
          renderItem={renderReport}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true)
                fetchEODs()
              }}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Ionicons name="document-text-outline" size={48} color="#94A3B8" />
              <Text style={styles.emptyText}>
                {filterDate || search
                  ? 'No EOD reports match your filter.'
                  : isAdmin || activeTab === 'team'
                  ? 'No team EOD reports submitted yet.'
                  : 'No EOD reports submitted yet. Tap + to submit today.'}
              </Text>
            </View>
          }
        />
      )}

      {/* Calendar Date Picker for EOD Filter */}
      <DatePickerModal
        visible={showDateInput}
        value={filterDate}
        title="Filter EOD by Date"
        allowClear
        onSelect={setFilterDate}
        onClear={() => setFilterDate('')}
        onClose={() => setShowDateInput(false)}
      />

      {/* Submit Modal */}
      <Modal
        visible={showSubmitModal}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setShowSubmitModal(false)
          setEditingEod(null)
        }}
      >
        <KeyboardModalOverlay style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>
                  {editingEod ? `Edit EOD (${editingEod.report_date})` : "Submit Today's EOD"}
                </Text>
                <TouchableOpacity
                  onPress={() => {
                    setShowSubmitModal(false)
                    setEditingEod(null)
                  }}
                >
                  <Ionicons name="close" size={22} color="#64748B" />
                </TouchableOpacity>
              </View>

              {!editingEod && (
                <>
                  <Text style={styles.inputLabel}>Worked Hours</Text>
                  <TextInput
                    style={styles.modalInput}
                    keyboardType="numeric"
                    value={workedHours}
                    onChangeText={setWorkedHours}
                    placeholder="8.0"
                  />
                </>
              )}

              <Text style={styles.inputLabel}>Completed Tasks &amp; Achievements</Text>
              <TextInput
                style={[styles.modalInput, { height: 100, textAlignVertical: 'top' }]}
                placeholder="1. What did you accomplish today?&#10;2. Key features delivered...&#10;3. Meetings / reviews..."
                placeholderTextColor="#94A3B8"
                multiline
                value={taskSummary}
                onChangeText={setTaskSummary}
              />

              <Text style={styles.inputLabel}>Blockers / Challenges (Optional)</Text>
              <TextInput
                style={[styles.modalInput, { height: 50, textAlignVertical: 'top' }]}
                placeholder="Any pending dependency or blocker..."
                placeholderTextColor="#94A3B8"
                multiline
                value={blockers}
                onChangeText={setBlockers}
              />

              <Text style={styles.inputLabel}>Attach Document / Image (Optional)</Text>
              <View style={styles.uploadBtnRow}>
                <TouchableOpacity
                  style={styles.uploadOptionBtn}
                  onPress={() => handlePickAttachment(false)}
                >
                  <Ionicons name="document-attach-outline" size={18} color="#4F46E5" />
                  <Text style={styles.uploadOptionBtnText}>Upload File / Image</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.uploadOptionBtn}
                  onPress={() => handlePickAttachment(true)}
                >
                  <Ionicons name="camera-outline" size={18} color="#4F46E5" />
                  <Text style={styles.uploadOptionBtnText}>Take Photo</Text>
                </TouchableOpacity>
              </View>

              {attachedFile && (
                <View style={styles.fileSelectedChip}>
                  <Ionicons name="document-text" size={18} color="#16A34A" />
                  <Text style={styles.fileNameText} numberOfLines={1}>
                    {attachedFile.name}
                  </Text>
                  <TouchableOpacity onPress={() => setAttachedFile(null)}>
                    <Ionicons name="close-circle" size={18} color="#EF4444" />
                  </TouchableOpacity>
                </View>
              )}

              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={styles.cancelBtn}
                  onPress={() => setShowSubmitModal(false)}
                >
                  <Text style={styles.cancelBtnText}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.saveBtn}
                  onPress={handleSubmitEOD}
                  disabled={submitting}
                >
                  {submitting ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.saveBtnText}>Submit EOD</Text>
                  )}
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardModalOverlay>
      </Modal>

      <ImagePreviewModal
        imageUrl={previewImage}
        title="EOD Proof Preview"
        onClose={() => setPreviewImage(null)}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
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
  addBtn: { padding: 4 },
  topTitle: { fontSize: 16.5, fontWeight: '800', color: '#0F172A' },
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
  tabItemActive: { backgroundColor: '#EEF2FF', borderColor: '#C7D2FE' },
  tabText: { fontSize: 12.5, fontWeight: '600', color: '#64748B' },
  tabTextActive: { color: '#4F46E5', fontWeight: '700' },
  filterSection: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    gap: 8,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 38,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  searchInput: { flex: 1, marginLeft: 8, fontSize: 13.5, color: '#0F172A' },
  dateFilterRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dateArrowBtn: {
    width: 32,
    height: 34,
    borderRadius: 8,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  datePillBtn: {
    flex: 1,
    height: 34,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 10,
  },
  datePillText: { fontSize: 12.5, fontWeight: '700', color: '#0F172A' },
  clearDateBtn: {
    height: 34,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
  },
  clearDateText: { fontSize: 12, fontWeight: '700', color: '#475569' },
  todayQuickBtn: {
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: '#EEF2FF',
    justifyContent: 'center',
  },
  todayQuickText: { fontSize: 12, fontWeight: '700', color: '#4F46E5' },
  listContent: { padding: 16, paddingBottom: 36 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 8 },
  headerLeft: { flex: 1 },
  empBadge: { marginBottom: 4 },
  empName: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  empDesig: { fontSize: 11, color: '#64748B', marginTop: 1 },
  dateBlock: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dateText: { fontSize: 12, color: '#64748B', fontWeight: '600' },
  hoursBadge: { backgroundColor: '#EEF2FF', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  hoursText: { fontSize: 11, fontWeight: '700', color: '#4F46E5' },
  label: { fontSize: 10, fontWeight: '700', color: '#94A3B8', marginTop: 6, marginBottom: 2, letterSpacing: 0.5 },
  content: { fontSize: 13, color: '#334155', lineHeight: 18 },
  attachmentChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    alignSelf: 'flex-start',
  },
  attachmentChipText: { fontSize: 12, fontWeight: '600', color: '#4F46E5' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  emptyContainer: { alignItems: 'center', paddingVertical: 48 },
  emptyText: { marginTop: 12, fontSize: 14, color: '#94A3B8', fontWeight: '500', textAlign: 'center', paddingHorizontal: 20 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.5)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  modalCard: { width: '100%', maxHeight: '90%', backgroundColor: '#FFFFFF', borderRadius: 18, padding: 20 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  modalTitle: { fontSize: 17, fontWeight: '700', color: '#0F172A' },
  inputLabel: { fontSize: 12.5, fontWeight: '600', color: '#475569', marginTop: 10, marginBottom: 6 },
  modalInput: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
    color: '#0F172A',
    backgroundColor: '#F8FAFC',
  },
  uploadBtnRow: { flexDirection: 'row', gap: 10 },
  uploadOptionBtn: {
    flex: 1,
    height: 42,
    borderRadius: 10,
    backgroundColor: '#EEF2FF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  uploadOptionBtnText: { fontSize: 12, fontWeight: '600', color: '#4F46E5' },
  fileSelectedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    marginTop: 8,
    gap: 6,
  },
  fileNameText: { flex: 1, fontSize: 12, color: '#15803D', fontWeight: '600' },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 20 },
  cancelBtn: {
    flex: 1,
    height: 46,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: { fontSize: 14, fontWeight: '600', color: '#64748B' },
  saveBtn: { flex: 1, height: 46, borderRadius: 10, backgroundColor: '#4F46E5', alignItems: 'center', justifyContent: 'center' },
  saveBtnText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
})
